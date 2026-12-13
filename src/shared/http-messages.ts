// Plain sentences for failed requests, shared by the web app and its tests.
// The server's own explanation is kept; technical placeholders ("Bad Gateway", an HTML error page, "Failed to fetch") are replaced.

/** Shown when the phone or computer cannot reach the server at all (offline, Wi-Fi drop, server restarting). */
export const OFFLINE_MESSAGE = 'Can’t reach SWK OS right now. Check your internet connection and try again.'

/** A plain sentence for an error the server did not explain, so nobody sees "Bad Gateway" or an HTML error page. */
export function friendlyStatusMessage(status: number): string {
  if (status === 400) return 'Some details are missing or not valid. Check the form and try again.'
  if (status === 401) return 'Your session has ended. Please sign in again.'
  if (status === 403) return 'You don’t have access to this. Ask your Admin if you need it.'
  if (status === 404) return 'This item no longer exists or was moved. Refresh the page and try again.'
  if (status === 409) return 'This was just changed by someone else. Refresh the page and try again.'
  if (status === 413) return 'This file is too large to upload. Try a smaller file.'
  if (status === 429) return 'Too many tries in a short time. Wait a minute, then try again.'
  if (status === 408 || status === 504) return 'SWK OS took too long to answer. Please try again.'
  if (status === 502 || status === 503) return 'SWK OS is updating or briefly unavailable. Try again in a minute.'
  if (status >= 500) return 'Something went wrong on our side. Please try again in a moment.'
  return 'Something went wrong. Please try again.'
}

// Server texts that are technical placeholders rather than an explanation: replaced by friendlyStatusMessage.
const GENERIC_SERVER_TEXT = /^(unexpected server error|internal server error|not found|bad request|bad gateway|service unavailable|gateway timeout|request failed|forbidden|unauthorized|rate limit exceeded.*)$/i

/** The message to show for a failed request: the server's own sentence when it gave one, otherwise a plain one. */
export function errorMessageFor(status: number, data: unknown): string {
  const raw = data && typeof data === 'object' && typeof (data as any).error === 'string' ? (data as any).error.trim() : ''
  if (raw && !GENERIC_SERVER_TEXT.test(raw)) return raw
  return friendlyStatusMessage(status)
}
