/**
 * Input sanitization helpers — XSS prevention for user-supplied tracking IDs
 */

/** Strip everything except alphanumerics, dashes and underscores */
export function sanitizePixelId(value: string | null | undefined): string {
  if (!value) return ''
  return value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
}

/** Very strict GA Measurement ID — G-XXXXXXXXXX or UA-XXXXXXX-X */
export function sanitizeGaId(value: string | null | undefined): string {
  if (!value) return ''
  const trimmed = value.trim()
  // G-XXXXXX or UA-XXXXX-X
  if (/^(G-[A-Z0-9]{4,20}|UA-\d{4,12}-\d{1,4})$/.test(trimmed)) return trimmed
  return ''
}

/** Sanitize Meta Pixel ID — numeric only, max 20 digits */
export function sanitizeMetaPixelId(value: string | null | undefined): string {
  if (!value) return ''
  const trimmed = value.trim()
  if (/^\d{1,20}$/.test(trimmed)) return trimmed
  return ''
}

/** Basic URL sanitization */
export function sanitizeUrl(value: string): string {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    return url.toString()
  } catch {
    return ''
  }
}

/** Strip HTML tags from text fields */
export function sanitizeText(value: string | null | undefined, maxLen = 500): string {
  if (!value) return ''
  return value.replace(/<[^>]*>/g, '').slice(0, maxLen)
}

/** Sanitize username — lowercase alphanumeric + underscore + dash */
export function sanitizeUsername(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 30)
}
