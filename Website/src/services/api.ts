const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

export class ApiError extends Error {
  code: string;
  statusCode: number;
  details?: unknown;

  constructor(code: string, message: string, statusCode: number, details?: unknown) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

// The directory tables and the ledger search every page in the browser, so these lists are read whole:
// 100 rows a request (the server's maximum), and never more than MAX_LIST_PAGES requests.
const WHOLE_LISTS = ['/admin/users', '/admin/shipments', '/admin/audit-logs', '/admin/auth-logs', '/admin/verification-queue', '/payments'];
const MAX_LIST_PAGES = 50;

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const readWhole = WHOLE_LISTS.includes(path.split('?')[0]) && !/[?&]page=/.test(path);
  const endpoint = readWhole && !/[?&]limit=/.test(path) ? `${path}${path.includes('?') ? '&' : '?'}limit=100` : path;

  // A multipart body sets its own Content-Type (with the boundary)
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string>),
  };

  headers['X-Requested-With'] = 'SmartHaul';

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorData = data.error || {};
    // A validation error carries the reason per field; show it instead of the generic sentence
    const fieldReasons = Array.isArray(errorData.details)
      ? errorData.details.map((d: { message?: string }) => d && d.message).filter(Boolean).join(' ')
      : '';
    throw new ApiError(
      errorData.code || 'HTTP_ERROR',
      fieldReasons || errorData.message || response.statusText || 'An unexpected error occurred',
      response.status,
      errorData.details
    );
  }

  if (readWhole && Array.isArray(data.data) && data.pagination?.hasNextPage) {
    const rows = [...data.data];
    const lastPage = Math.min(data.pagination.totalPages, MAX_LIST_PAGES);
    for (let page = 2; page <= lastPage; page++) {
      const part = await request<unknown[]>(`${endpoint}&page=${page}`, options);
      rows.push(...part);
    }
    return rows as T;
  }
  return data.data !== undefined ? data.data : data;
}

/** Absolute address of a backend path such as a signed file link (/api/v1/storage/file?...). */
export function assetUrl(path: string): string {
  return new URL(path, API_BASE_URL).toString();
}

/** Downloads a file from a protected endpoint with the session token and saves it (FR-AR-5). */
async function download(endpoint: string, filename: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    credentials: 'include', headers: { 'X-Requested-With': 'SmartHaul' },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const errorData = data.error || {};
    throw new ApiError(errorData.code || 'HTTP_ERROR', errorData.message || 'Download failed', response.status);
  }
  const blob = await response.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

export const api = {
  get: <T>(endpoint: string) => request<T>(endpoint, { method: 'GET' }),
  post: <T>(endpoint: string, body: unknown) =>
    request<T>(endpoint, { method: 'POST', body: JSON.stringify(body) }),
  put: <T>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  delete: <T>(endpoint: string) => request<T>(endpoint, { method: 'DELETE' }),
  upload: <T>(endpoint: string, body: FormData) => request<T>(endpoint, { method: 'POST', body }),
  download,
};
