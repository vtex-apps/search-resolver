import { APP_NAME } from './constants'
import { Slugify } from '../../utils/slug'
import { sanitizeHref } from '../../utils/sanitizeHref'

export const resolvers = {
  SearchBreadcrumb: {
    href: async (
      { href }: { href?: string | null },
      _: unknown,
      ctx: Context
    ) => {
      if (typeof href !== 'string') {
        return href
      }

      const settings: AppSettings = await ctx.clients.apps.getAppSettings(
        APP_NAME
      )

      const path = sanitizeHref(href)

      // Slugify can both hide URL syntax and create new leading separators.
      return settings.slugifyLinks ? sanitizeHref(Slugify(path)) : path
    },
  },
}
