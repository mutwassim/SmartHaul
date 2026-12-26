import { ApiError } from '../services/api';

/**
 * Removes requirement references such as "(FR-AD-5)" or "(BR-3, SEC-14)" from text
 * the server sends, so people never see internal IDs. Display only.
 */
export function cleanMessage(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\s*\((?:(?:FR|BR|UI|UC|SEC|NFR|OE|USE|PERF|REL|SR)-[A-Z0-9-]+(?:,\s*)?)+\)/g, '')
    .replace(/\s+([.,])/g, '$1')
    .trim();
}

const ACRONYMS = new Set(['cnic', 'mgv', 'pod']);

// Codes that do not read well word for word
const SPOKEN: Record<string, string> = {
  LOADING_UNLOADING_DELAY: 'Loading or unloading delay',
  TRACKING_OR_APPLICATION_FAULT: 'Tracking or app fault',
  HEAVY_TEN_TWELVE_WHEELER: 'Heavy ten or twelve wheeler',
};

/** "HEAVY_SIX_WHEELER" -> "Heavy six wheeler". Display only; the code itself is never changed. */
export function humanise(code: string | null | undefined): string {
  if (!code) return '';
  if (SPOKEN[code]) return SPOKEN[code];
  const words = code.toLowerCase().split('_').map((w) => (ACRONYMS.has(w) ? w.toUpperCase() : w));
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// The matching engine stores its reasons as English sentences; the numbers in them move into {0}, {1}…
const MATCH_REASONS: [RegExp, string][] = [
  [/^Rated capacity \(([\d.]+)t\) satisfies cargo weight \(([\d.]+)t\)$/, 'Carries up to {0} t; this load is {1} t'],
  [/^Exact vehicle type match$/, 'Exactly the vehicle type requested'],
  [/^Service area covers shipment corridor$/, 'Works in the area of this shipment'],
  [/^Shared load: ([\d.]+)t spare, route similarity ([\d.]+), detour ([\d.]+)km$/, 'Shared load: {0} t spare, route similarity {1}, detour {2} km'],
  [/^Return-load match: completing previous delivery within ([\d.]+)km$/, 'Return load: its last delivery ends within {0} km'],
  [/^Proximity: about ([\d.]+)km from its current position to pickup$/, 'About {0} km from its current position to the pickup'],
  [/^Proximity: about ([\d.]+)km from its next free point to pickup$/, 'About {0} km from where it is next free to the pickup'],
];

/** One stored matching reason in the current language (FR-RM-10). An unknown sentence is shown as it is. */
export function matchReason(reason: string, t: (key: string, values?: string[]) => string): string {
  for (const [pattern, text] of MATCH_REASONS) {
    const found = pattern.exec(reason);
    if (found) return t(text, found.slice(1));
  }
  return reason;
}

const GENERIC = new Set(['', 'HTTP_ERROR', 'Unauthorized', 'Forbidden', 'Not Found', 'Internal Server Error', 'Bad Request', 'An unexpected error occurred']);

/**
 * Turns any thrown error into one clear, calm sentence for the screen.
 * Specific messages from the server are kept (minus internal IDs); vague ones are replaced
 * with a plain explanation of what happened and what to do next.
 */
export function friendlyError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  // fetch() throws a TypeError when the server cannot be reached at all
  if (err instanceof TypeError) {
    return 'We couldn’t reach SmartHaul. Check your internet connection and try again.';
  }

  if (err instanceof ApiError) {
    const message = cleanMessage(err.message);
    const isSpecific = !GENERIC.has(message) && err.statusCode < 500;
    if (isSpecific) return message;

    switch (err.statusCode) {
      case 401:
        return 'Your session has ended. Please sign in again.';
      case 403:
        return 'You don’t have permission to do this.';
      case 404:
        return 'We couldn’t find this. It may have been removed or moved.';
      case 409:
        return 'This was changed by someone else a moment ago. Refresh the page and try again.';
      case 413:
        return 'This file is too large. Please choose a smaller file.';
      case 429:
        return 'Too many attempts. Please wait a few minutes and try again.';
      default:
        if (err.statusCode >= 500) return 'Something went wrong on our side. Please try again in a moment.';
        return message || fallback;
    }
  }

  if (err instanceof Error && err.message) return cleanMessage(err.message);
  return fallback;
}
