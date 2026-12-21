const FALLBACK_HREF = '/'

const URL_IGNORED_CHARS = /[\t\n\r]/g
// eslint-disable-next-line no-control-regex
const LEADING_CONTROL_OR_SPACE = /^[\u0000-\u0020]+/
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i
/* eslint-disable no-control-regex */
const LEADING_SEPARATORS =
  /^(?:[/\\\u0000-\u0020]|%(?:25)*(?:2f|5c|09|0a|0d|20))+/i
/* eslint-enable no-control-regex */

/**
 * Normalizes an href into a relative path on the current store.
 *
 * Collapses any leading run of separators into a single `/` and replaces
 * values that start with a URL scheme with `/`. Paths and query strings are
 * kept as they are.
 */
export const sanitizeHref = (href: string): string => {
  const cleaned = href
    .replace(URL_IGNORED_CHARS, '')
    .replace(LEADING_CONTROL_OR_SPACE, '')

  if (!cleaned || HAS_SCHEME.test(cleaned)) {
    return FALLBACK_HREF
  }

  return `/${cleaned.replace(LEADING_SEPARATORS, '')}`
}
