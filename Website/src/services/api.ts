const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

export class ApiError extends Error {
  code: string;
  statusCode: number;
  details?: any;

  constructor(code: string, message: string, statusCode: number, details?: any) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('smarthaul_token') : null;

  // A multipart body sets its own Content-Type (with the boundary)
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errorData = data.error || {};
    // A validation error carries the reason per field; show it instead of the generic sentence
    const fieldReasons = Array.isArray(errorData.details)
      ? errorData.details.map((d: any) => d && d.message).filter(Boolean).join(' ')
      : '';
    throw new ApiError(
      errorData.code || 'HTTP_ERROR',
      fieldReasons || errorData.message || response.statusText || 'An unexpected error occurred',
      response.status,
      errorData.details
    );
  }

  return data.data !== undefined ? data.data : data;
}

/** Absolute address of a backend path such as a signed file link (/api/v1/storage/file?...). */
export function assetUrl(path: string): string {
  return new URL(path, API_BASE_URL).toString();
}

/** Downloads a file from a protected endpoint with the session token and saves it (FR-AR-5). */
async function download(endpoint: string, filename: string): Promise<void> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('smarthaul_token') : null;
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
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
  post: <T>(endpoint: string, body: any) =>
    request<T>(endpoint, { method: 'POST', body: JSON.stringify(body) }),
  put: <T>(endpoint: string, body?: any) =>
    request<T>(endpoint, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  delete: <T>(endpoint: string) => request<T>(endpoint, { method: 'DELETE' }),
  upload: <T>(endpoint: string, body: FormData) => request<T>(endpoint, { method: 'POST', body }),
  download,
};
