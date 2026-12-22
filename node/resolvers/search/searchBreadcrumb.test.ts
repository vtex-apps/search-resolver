import { readFileSync } from 'fs'

import { buildSchema, graphql } from 'graphql'
import { addResolveFunctionsToSchema } from 'graphql-tools'

import { createContext } from '../../mocks/contextFactory'
import { resolvers as appResolvers } from '..'
import { resolvers } from './searchBreadcrumb'

const buildContext = (settings: Record<string, unknown>) =>
  ({
    clients: {
      apps: {
        getAppSettings: jest.fn().mockResolvedValue(settings),
      },
    },
  } as unknown as Context)

const resolveHref = (
  href: string | null | undefined,
  settings: Record<string, unknown> = {}
) => resolvers.SearchBreadcrumb.href({ href }, {}, buildContext(settings))

describe('SearchBreadcrumb.href', () => {
  it('collapses leading separators into a single "/"', async () => {
    await expect(resolveHref('//example.com?map=ft')).resolves.toBe(
      '/example.com?map=ft'
    )
  })

  it('collapses leading separators when slugifyLinks is on', async () => {
    await expect(
      resolveHref('//example.com?map=ft', { slugifyLinks: true })
    ).resolves.toBe('/examplecom?map=ft')
  })

  it('collapses backslashes and percent-encoded separators', async () => {
    await expect(resolveHref('/\\example.com')).resolves.toBe('/example.com')
    await expect(resolveHref('/%2Fexample.com?map=ft')).resolves.toBe(
      '/example.com?map=ft'
    )
  })

  it('returns "/" for values with a URL scheme', async () => {
    await expect(resolveHref('https://example.com')).resolves.toBe('/')
  })

  it('returns "/" for an absolute URL even when slugifyLinks is on', async () => {
    await expect(
      resolveHref('https://store.example.com/shoes', { slugifyLinks: true })
    ).resolves.toBe('/')
  })

  it('normalizes the final slug when a segment consists only of punctuation', async () => {
    await expect(resolveHref('/!/', { slugifyLinks: true })).resolves.toBe('/')
  })

  it('keeps regular paths unchanged', async () => {
    await expect(resolveHref('/shoes?map=ft')).resolves.toBe('/shoes?map=ft')
    await expect(
      resolveHref('/apparel---accessories/clothing?map=c,c')
    ).resolves.toBe('/apparel---accessories/clothing?map=c,c')
  })

  it('keeps the slugified href for regular paths when slugifyLinks is on', async () => {
    await expect(
      resolveHref('/Apparel & Accessories?map=c', { slugifyLinks: true })
    ).resolves.toBe('/apparel-and-accessories?map=c')
  })

  it('returns missing hrefs as they are', async () => {
    await expect(resolveHref(undefined)).resolves.toBeUndefined()
    await expect(resolveHref(null)).resolves.toBeNull()
  })
})

describe('facets.breadcrumb over GraphQL', () => {
  const schema = addResolveFunctionsToSchema({
    schema: buildSchema(
      readFileSync(
        require.resolve('vtex.search-graphql/schema.graphql'),
        'utf8'
      ),
      // Platform directives are provided by VTEX IO, outside this test.
      { assumeValidSDL: true }
    ),
    resolvers: {
      Query: { facets: appResolvers.Query.facets },
      SearchBreadcrumb: { href: appResolvers.SearchBreadcrumb.href },
    },
  })

  it.each([
    [false, ['/shoes?map=ft', '/shoes/Running?map=c,c', '/']],
    [true, ['/shoes?map=ft', '/shoes/running?map=c,c', '/']],
  ] as const)(
    'normalizes hrefs with slugifyLinks=%s',
    async (slugifyLinks, hrefs) => {
      const ctx = createContext({
        appSettings: { slugifyLinks },
        intschSettings: {
          facets: {
            facets: [],
            breadcrumb: [
              { href: '/%2Fshoes?map=ft' },
              { href: '/shoes/Running?map=c,c' },
              { href: '/shoes/./running' },
            ],
          },
        },
      })

      const result = await graphql({
        schema,
        source: '{ facets(fullText: "shoes") { breadcrumb { href } } }',
        contextValue: ctx,
      })

      expect(result.errors).toBeUndefined()
      expect(result.data).toEqual({
        facets: { breadcrumb: hrefs.map((href) => ({ href })) },
      })
      expect(ctx.clients.intsch.facets).toHaveBeenCalledTimes(1)
    }
  )
})
