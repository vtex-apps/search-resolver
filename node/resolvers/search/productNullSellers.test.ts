import { resolvers } from './product'
import { resolvers as skuResolvers } from './sku'

// The legacy Portal Search omits `sellers` on SKUs with no seller in the
// requested sales channel (e.g. a trade policy the SKU is not sold in).
const available = (itemId: string) =>
  ({
    itemId,
    sellers: [
      { sellerId: '1', commertialOffer: { Price: 10, AvailableQuantity: 5 } },
    ],
  } as any)

const withoutSellers = (itemId: string, sellers: null | undefined = null) =>
  ({ itemId, sellers } as any)

describe('items with null or missing sellers', () => {
  describe('SKU.sellers', () => {
    it('returns [] when sellers is null', () => {
      expect(skuResolvers.SKU.sellers(withoutSellers('1'))).toEqual([])
    })

    it('returns [] when sellers is missing', () => {
      expect(skuResolvers.SKU.sellers(withoutSellers('1', undefined))).toEqual(
        []
      )
    })

    it('returns the sellers as-is when present', () => {
      const item = available('1')

      expect(skuResolvers.SKU.sellers(item)).toBe(item.sellers)
    })
  })

  describe('Product.priceRange', () => {
    it('does not throw and returns no offers when every item lacks sellers', () => {
      const product = { items: [withoutSellers('1'), withoutSellers('2')] }

      expect(resolvers.Product.priceRange(product as any)).toEqual({
        offers: [],
      })
    })

    it('ignores items without sellers and keeps the other offers', () => {
      const product = { items: [withoutSellers('1'), available('2')] }

      expect(resolvers.Product.priceRange(product as any)).toEqual({
        offers: [{ Price: 10, AvailableQuantity: 5 }],
      })
    })
  })

  describe('Product.items', () => {
    it('FIRST_AVAILABLE skips an item without sellers', () => {
      const product = { items: [withoutSellers('1'), available('2')] }

      const items = resolvers.Product.items(product as any, {
        filter: 'FIRST_AVAILABLE',
      })

      expect(items.map((i: any) => i.itemId)).toEqual(['2'])
    })

    it('FIRST_AVAILABLE falls back to the first item when none has sellers', () => {
      const product = { items: [withoutSellers('1'), withoutSellers('2')] }

      const items = resolvers.Product.items(product as any, {
        filter: 'FIRST_AVAILABLE',
      })

      expect(items.map((i: any) => i.itemId)).toEqual(['1'])
    })

    it('ALL_AVAILABLE falls back to the first item when none has sellers', () => {
      const product = { items: [withoutSellers('1'), withoutSellers('2')] }

      const items = resolvers.Product.items(product as any, {
        filter: 'ALL_AVAILABLE',
      })

      expect(items.map((i: any) => i.itemId)).toEqual(['1'])
    })

    it('ALL_AVAILABLE does not throw on items without sellers', () => {
      const product = { items: [withoutSellers('1'), available('2')] }

      const items = resolvers.Product.items(product as any, {
        filter: 'ALL_AVAILABLE',
      })

      expect(items.map((i: any) => i.itemId)).toEqual(['2'])
    })
  })
})
