import { sanitizeHref } from './sanitizeHref'

describe('sanitizeHref', () => {
  it.each([
    ['//example.com?map=ft', '/example.com?map=ft'],
    ['///example.com?map=ft', '/example.com?map=ft'],
    ['/\\example.com?map=ft', '/example.com?map=ft'],
    ['\\\\example.com', '/example.com'],
    ['\\/example.com', '/example.com'],
    ['/%2fexample.com?map=ft', '/example.com?map=ft'],
    ['/%2Fexample.com?map=ft', '/example.com?map=ft'],
    ['/%5cexample.com?map=ft', '/example.com?map=ft'],
    ['/%5C%2F%2fexample.com', '/example.com'],
    ['/%252fexample.com', '/example.com'],
    ['%2f%2fexample.com', '/example.com'],
    ['/\t/example.com', '/example.com'],
    ['/\n/example.com', '/example.com'],
    [' //example.com', '/example.com'],
    ['\u0000//example.com', '/example.com'],
    ['/ /example.com', '/example.com'],
    ['//examplecom?map=ft', '/examplecom?map=ft'],
  ])('collapses the leading separators of %j', (input, expected) => {
    expect(sanitizeHref(input)).toBe(expected)
  })

  it.each([
    'https://example.com',
    'HTTP://example.com',
    'ht\ttps://example.com',
    ' https://example.com',
    'mailto:someone@example.com',
    'data:text/plain,hello',
  ])('replaces the value with a URL scheme %j with "/"', (input) => {
    expect(sanitizeHref(input)).toBe('/')
  })

  it('keeps a scheme-like segment after the separators as a path', () => {
    expect(sanitizeHref('//foo:bar')).toBe('/foo:bar')
  })

  it.each(['/./shoes', '/apparel/../shoes', '/apparel/.%2E?map=c'])(
    'returns "/" for the pathname with dot segments %j',
    (input) => {
      expect(sanitizeHref(input)).toBe('/')
    }
  )

  it.each([
    ['/shoes', '/shoes'],
    ['/shoes?map=ft', '/shoes?map=ft'],
    [
      '/apparel---accessories/clothing?map=c,c',
      '/apparel---accessories/clothing?map=c,c',
    ],
    [
      '/apparel/shoes/nike?map=c,c,b&order=OrderByPriceDESC',
      '/apparel/shoes/nike?map=c,c,b&order=OrderByPriceDESC',
    ],
    ['/search/a%2Fb?map=ft', '/search/a%2Fb?map=ft'],
    ['/shoes.v2?value=../sale#./details', '/shoes.v2?value=../sale#./details'],
    ['/caf%C3%A9?map=ft', '/caf%C3%A9?map=ft'],
    ['shoes?map=ft', '/shoes?map=ft'],
    ['/', '/'],
  ])('preserves the path %j', (input, expected) => {
    expect(sanitizeHref(input)).toBe(expected)
  })

  it.each(['', '   ', '\t\n'])(
    'returns "/" for the empty value %j',
    (input) => {
      expect(sanitizeHref(input)).toBe('/')
    }
  )

  it('always resolves to a path on the current store', () => {
    const inputs = [
      '//example.com',
      '/\\example.com',
      '/%2f%2Fexample.com',
      '/%5c%5Cexample.com',
      '/%25252fexample.com',
      '\t\\\\example.com',
      'https:example.com',
    ]

    for (const input of inputs) {
      const result = sanitizeHref(input)

      expect(result.startsWith('/')).toBe(true)
      expect(result).not.toMatch(/^\/[/\\]/)
      expect(new URL(result, 'https://store.example.com').origin).toBe(
        'https://store.example.com'
      )
    }
  })
})
