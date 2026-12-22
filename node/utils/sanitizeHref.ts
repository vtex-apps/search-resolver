const FALLBACK_HREF = '/'

// Browsers drop tab, CR and LF anywhere inside a URL before parsing it.
const URL_IGNORED_CHARS = /[\t\n\r]/g
// Browsers also trim leading C0 control characters and spaces.
// eslint-disable-next-line no-control-regex
const LEADING_CONTROL_OR_SPACE = /^[\u0000-\u0020]+/
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i
// Leading slashes and backslashes, raw or percent-encoded (any case, repeated
// or double-encoded such as %252f), mixed with control characters/spaces.
/* eslint-disable no-control-regex */
const LEADING_SLASHES =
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

  const path = cleaned.replace(LEADING_SLASHES, '')
  const [pathname] = path.split(/[?#]/, 1)

  return DOT_SEGMENT.test(pathname) ? FALLBACK_HREF : `/${path}`
}
