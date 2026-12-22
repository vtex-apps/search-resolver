const FALLBACK_HREF = '/'

const URL_IGNORED_CHARS = /[\t\n\r]/g
// eslint-disable-next-line no-control-regex
const LEADING_CONTROL_OR_SPACE = /^[\u0000-\u0020]+/
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i
/* eslint-disable no-control-regex */
const LEADING_SEPARATORS =
  /^(?:[/\\\u0000-\u0020]|%(?:25)*(?:2f|5c|09|0a|0d|20))+/i
/* eslint-enable no-control-regex */
// URL parsers resolve raw and percent-encoded dot segments in the pathname.
const DOT_SEGMENT = /(?:^|[/\\])(?:\.|%2e){1,2}(?=[/\\]|$)/i

/**
 * Normalizes an href into a root-relative path on the current store.
 * Falls back to `/` for URL schemes and dot segments in the pathname.
 */
export const sanitizeHref = (href: string): string => {
  const cleaned = href
    .replace(URL_IGNORED_CHARS, '')
    .replace(LEADING_CONTROL_OR_SPACE, '')

  if (!cleaned || HAS_SCHEME.test(cleaned)) {
    return FALLBACK_HREF
  }

  const path = cleaned.replace(LEADING_SEPARATORS, '')
  const [pathname] = path.split(/[?#]/, 1)

  return DOT_SEGMENT.test(pathname) ? FALLBACK_HREF : `/${path}`
}
