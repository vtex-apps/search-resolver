import { compose, flatten, last, omit, pathOr, split } from 'ramda'

import type { DataplaneCategory } from '../../clients/catalog-dataplane'
import {
  addContextToTranslatableString,
  formatTranslatableProp,
  shouldTranslateToBinding,
  shouldTranslateToUserLocale,
} from '../../utils/i18n'
import { getBenefits } from '../benefits'
import { buildCategoryMap, logDegradedSearchError } from './utils'

type DynamicKey<T> = Record<string, T>

const urlToSlug = (slug: string | undefined) => {
  if (!slug) {
    return slug
  }

  const erasedSlash = slug.replace(/^\//g, '') // removing starting / char
  const finalSlug = erasedSlash.replace(/(\/p)$/g, '') // remove ending /p chars

  return finalSlug
}

const objToNameValue = (
  keyName: string,
  valueName: string,
  record: Record<string, any> | null | undefined
) => {
  if (!record) {
    return []
  }

  return Object.keys(record).reduce((acc, key: any) => {
    const value = record[key]

    if (typeof value === 'string') {
      acc.push({ [keyName]: key, [valueName]: value })
    }

    return acc
  }, [] as Array<Record<string, string>>)
}

type SearchProductWithCache = SearchProduct & { cacheId?: string }
type ItemsFilter = 'ALL' | 'FIRST_AVAILABLE' | 'ALL_AVAILABLE'
type ItemArg = {
  filter?: ItemsFilter
}

const isSellerAvailable = (seller: Seller) =>
  pathOr(0, ['commertialOffer', 'AvailableQuantity'], seller) > 0

const isAvailable = (item: SearchItem): boolean => {
  return (item.sellers ?? []).find(isSellerAvailable) !== undefined
}

const knownNotPG = [
  'allSpecifications',
  'brand',
  'categoriesIds',
  'categoryId',
  'clusterHighlights',
  'productClusters',
  'items',
  'productId',
  'link',
  'linkText',
  'productReference',
]

const removeTrailingSlashes = (str: string) =>
  str.endsWith('/') ? str.slice(0, str.length - 1) : str

const removeStartingSlashes = (str: string) =>
  str.startsWith('/') ? str.slice(1) : str

const getProductFilterIdMap = async (product: SearchProduct, ctx: Context) => {
  const filters = await ctx.clients.search.filtersInCategoryFromId(
    product.categoryId
  )

  const filterMapFromName = filters.reduce((acc, curr) => {
    acc[curr.Name] = curr.FieldId.toString()

    return acc
  }, {} as Record<string, string>)

  return filterMapFromName
}

const getLastCategory = compose<string, string, string[], string>(
  last,
  split('/'),
  removeTrailingSlashes
)

const treeStringToArray = compose(
  split('/'),
  removeTrailingSlashes,
  removeStartingSlashes
)

const findMainTree = (categoriesIds: string[], prodCategoryId: string) => {
  const mainTree = categoriesIds.find(
    (treeIdString) => getLastCategory(treeIdString) === prodCategoryId
  )

  if (mainTree) {
    return treeStringToArray(mainTree)
  }

  // If we are here, did not find the specified main category ID in given strings. It is probably a bug.
  // We will return the biggest tree we find

  const trees = categoriesIds.map(treeStringToArray)

  return trees.reduce(
    (acc, currTree) => (currTree.length > acc.length ? currTree : acc),
    []
  )
}

type MappedCategory = {
  id: number
  name: string
  url: string
  Title: string
  MetaTagDescription: string
  children: null
}

const mapDataplaneCategories = (
  dataplaneCategories: DataplaneCategory[],
  mainTreeIds: string[]
): MappedCategory[] => {
  const categoryMap = dataplaneCategories.reduce((map, category) => {
    map[category.id] = {
      id: category.id,
      name: category.name,
      url: `/${category.fullPathUriName}`,
      Title: category.title ?? '', // legacy endpoint returns "" when unset, dataplane returns null
      MetaTagDescription: category.text ?? '', // same as above
      children: null,
    }

    return map
  }, {} as Record<string, MappedCategory>)

  return mainTreeIds.map((id) => categoryMap[id]).filter(Boolean)
}

const productCategoriesToCategoryTree = async (
  {
    categories,
    categoriesIds,
    categoryId: prodCategoryId,
    productId,
  }: SearchProduct,
  _: any,
  {
    clients: { search, catalogDataplane },
    vtex: { platform, logger, locale },
  }: Context
) => {
  if (!categories || !categoriesIds) {
    return []
  }

  const mainTreeIds = findMainTree(categoriesIds, prodCategoryId)

  if (platform === 'vtex') {
    try {
      const response = await catalogDataplane.productById(productId, locale)
      const dataplaneCategories = response?.categories ?? []

      return mapDataplaneCategories(dataplaneCategories, mainTreeIds)
    } catch (e) {
      logDegradedSearchError(logger, {
        service: 'CatalogDataplane productById',
        error: `CatalogDataplane productById query returned an error for product ${productId}. categoryTree may be empty.`,
        errorStack: e,
      })

      return []
    }
  }

  logger.info({
    message: 'productCategoriesToCategoryTree: not vtex platform',
    platform,
  })
  const categoriesTree = await search.categories(mainTreeIds.length)
  const categoryMap = buildCategoryMap(categoriesTree)
  const mappedCategories = mainTreeIds
    .map((id) => categoryMap[id])
    .filter(Boolean)

  return mappedCategories.length ? mappedCategories : null
}

const addTranslationParamsToSpecification =
  (filterIdFromNameMap: Record<string, string>, ctx: Context) =>
  (specification: { name: string; values: string[] }) => {
    const { name, values } = specification
    const filterId = filterIdFromNameMap[name]

    return {
      originalName: name,
      name: addContextToTranslatableString(
        { content: name, context: filterId },
        ctx
      ),
      values: values.map((value) =>
        addContextToTranslatableString(
          { content: value, context: filterId },
          ctx
        )
      ),
    }
  }

export const resolvers = {
  Product: {
    brand: formatTranslatableProp<SearchProduct, 'brand', 'brandId'>(
      'brand',
      'brandId'
    ),

    benefits: async (
      { items, productId }: SearchProduct,
      _: any,
      ctx: Context
    ) => {
      const promises = items?.map((item) => getBenefits(item.itemId, ctx))
      const promisesResult = flatten(
        await Promise.all(promises.map((p) => p.catch((error) => error)))
      )

      const benefitsWithoutError = promisesResult.filter(
        (result) => !(result instanceof Error)
      )

      if (benefitsWithoutError.length !== promisesResult.length) {
        logDegradedSearchError(ctx.vtex.logger, {
          service: 'Checkout simulation',
          error: `Checkout simulation API returned an error for product ${productId}.
            Simulation will be skipped for one or more items and the benefits list may be incomplete.`,
        })
      }

      return benefitsWithoutError
    },

    categoryTree: productCategoriesToCategoryTree,

    cacheId: ({ linkText, cacheId }: SearchProductWithCache) =>
      cacheId ?? linkText,

    clusterHighlights: ({ origin, clusterHighlights }: SearchProduct) => {
      if (origin === 'intsch' || origin === 'intelligent-search') {
        return clusterHighlights
      }

      return objToNameValue('id', 'name', clusterHighlights)
    },

    jsonSpecifications: (product: SearchProduct) => {
      const { Specifications = [] } = product
      const specificationsMap = Specifications.reduce(
        (acc: Record<string, string>, key: string) => {
          acc[key] = (product as any)[key]

          return acc
        },
        {}
      )

      return JSON.stringify(specificationsMap)
    },

    productClusters: ({ origin, productClusters }: SearchProduct) => {
      if (origin === 'intsch' || origin === 'intelligent-search') {
        return productClusters
      }

      return objToNameValue('id', 'name', productClusters)
    },

    properties: async (product: SearchProduct, _: unknown, ctx: Context) => {
      let valuesUntranslated = []

      if (
        product.origin === 'intsch' ||
        product.origin === 'intelligent-search'
      ) {
        valuesUntranslated = product.properties ?? []
      } else {
        valuesUntranslated = (product.allSpecifications ?? []).map(
          (name: string) => {
            const value = (product as unknown as DynamicKey<string[]>)[name]

            return { name, originalName: name, values: value }
          }
        )
      }

      if (!shouldTranslateToUserLocale(ctx)) {
        return valuesUntranslated
      }

      const filterIdFromNameMap = await getProductFilterIdMap(product, ctx)
      const valuesWithTranslations = valuesUntranslated.map(
        addTranslationParamsToSpecification(filterIdFromNameMap, ctx)
      )

      return valuesWithTranslations
    },

    propertyGroups: (product: SearchProduct) => {
      const { allSpecifications = [] } = product
      const notPG = knownNotPG.concat(allSpecifications)

      return objToNameValue('name', 'values', omit(notPG, product))
    },

    recommendations: (product: SearchProduct, args: any) => {
      const { groupBy } = args

      return { product, groupBy }
    },

    description: formatTranslatableProp<
      SearchProduct,
      'description',
      'productId'
    >('description', 'productId'),

    metaTagDescription: formatTranslatableProp<
      SearchProduct,
      'metaTagDescription',
      'productId'
    >('metaTagDescription', 'productId'),

    titleTag: (
      { productId, productTitle, productName }: SearchProduct,
      _: unknown,
      ctx: Context
    ) =>
      addContextToTranslatableString(
        {
          content: productTitle ?? productName ?? '',
          context: productId,
        },
        ctx
      ),

    productName: formatTranslatableProp<
      SearchProduct,
      'productName',
      'productId'
    >('productName', 'productId'),

    linkText: async (
      { productId, linkText, origin }: SearchProduct,
      _: unknown,
      ctx: Context
    ) => {
      const {
        clients: { rewriter },
        vtex: { binding },
      } = ctx

      if (origin === 'intelligent-search') {
        return linkText
      }

      const ignoreIndexedTranslation = origin === 'intsch'

      if (!shouldTranslateToBinding(ctx, ignoreIndexedTranslation)) {
        return linkText
      }

      try {
        const route = await rewriter.getRoute(
          productId,
          'product',
          binding!.id!
        )

        return urlToSlug(route) ?? linkText
      } catch (e) {
        logDegradedSearchError(ctx.vtex.logger, {
          service: 'Rewriter getRoute',
          error: `Rewriter getRoute query returned an error for productId ${productId}. Linktext may be incorrect.`,
          errorStack: e,
        })
      }

      return linkText
    },

    specificationGroups: async (
      product: SearchProduct,
      _: unknown,
      ctx: Context
    ) => {
      if (
        product.origin === 'intsch' ||
        product.origin === 'intelligent-search'
      ) {
        return product.specificationGroups
      }

      const allSpecificationsGroups = (
        product.allSpecificationsGroups ?? []
      ).concat(['allSpecifications'])

      const visibleSpecifications = product.completeSpecifications
        ? product.completeSpecifications.reduce<Record<string, boolean>>(
            (acc, specification) => {
              acc[specification.Name] = specification.IsOnProductDetails

              return acc
            },
            {}
          )
        : null

      let noTranslationSpecificationGroups = allSpecificationsGroups.map(
        (groupName: string) => {
          let groupSpecifications =
            (product as unknown as DynamicKey<string[]>)?.[groupName] ?? []

          groupSpecifications = groupSpecifications.filter(
            (specificationName) => {
              if (visibleSpecifications?.[specificationName] != null)
                return visibleSpecifications[specificationName]

              return true
            }
          )

          return {
            originalName: groupName,
            name: groupName,
            specifications: groupSpecifications.map((name) => {
              const values =
                (product as unknown as DynamicKey<string[]>)[name] || []

              return {
                originalName: name,
                name,
                values,
              }
            }),
          }
        }
      )

      noTranslationSpecificationGroups =
        noTranslationSpecificationGroups.filter(
          (group) => group.specifications.length > 0
        )

      if (!shouldTranslateToUserLocale(ctx)) {
        return noTranslationSpecificationGroups
      }

      const filterIdFromNameMap = await getProductFilterIdMap(product, ctx)
      const translatedGroups = noTranslationSpecificationGroups.map((group) => {
        return {
          originalName: group.name,
          name: addContextToTranslatableString(
            { content: group.name, context: product.productId },
            ctx
          ),
          specifications: group.specifications.map(
            addTranslationParamsToSpecification(filterIdFromNameMap, ctx)
          ),
        }
      })

      return translatedGroups
    },
    items: (
      { items: searchItems, skuSpecifications = [] }: SearchProduct,
      { filter }: ItemArg
    ) => {
      const searchItemsWithVariations = searchItems.map((item) => ({
        ...item,
        skuSpecifications,
      }))

      if (filter === 'ALL') {
        return searchItemsWithVariations
      }

      if (filter === 'FIRST_AVAILABLE') {
        const firstAvailable = searchItemsWithVariations.find(isAvailable)

        return firstAvailable
          ? [firstAvailable]
          : [searchItemsWithVariations[0]]
      }

      if (filter === 'ALL_AVAILABLE') {
        const onlyAvailable = searchItemsWithVariations.filter(isAvailable)

        return onlyAvailable.length > 0
          ? onlyAvailable
          : [searchItemsWithVariations[0]]
      }

      return searchItemsWithVariations
    },
    priceRange: ({ items: searchItems }: SearchProduct) => {
      const offers = searchItems.reduce<CommertialOffer[]>(
        (acc, currentItem) => {
          for (const seller of currentItem.sellers ?? []) {
            if (isSellerAvailable(seller)) {
              acc.push(seller.commertialOffer)
            }
          }

          return acc
        },
        []
      )

      return { offers }
    },

    itemMetadata: ({
      items,
      origin,
      itemMetadata,
      brand,
      categoryId,
      productId,
    }: SearchProduct) => {
      // Since the IS doesn't return the itemMetadata, we need to build it from the items.attachments
      if (origin === 'intsch' || origin === 'intelligent-search') {
        // Build itemMetadata from items.attachments
        const metadataItems = items.map((item) => {
          // Build assemblyOptions from attachments
          const assemblyOptions = (item.attachments || []).map((attachment) => {
            // Build inputValues from attachment fields
            const inputValues: Record<
              string,
              { maximumNumberOfCharacters: number; domain: string[] }
            > = {}

            if (attachment.fields) {
              attachment.fields.forEach((field) => {
                const domain = field.domainValues
                  ? field.domainValues
                      .split(',')
                      .map((v) => v.trim())
                      .filter(Boolean)
                  : []

                inputValues[field.fieldName] = {
                  maximumNumberOfCharacters:
                    parseInt(field.maxCharacters, 10) || 0,
                  domain,
                }
              })
            }

            return {
              id: attachment.name,
              name: attachment.name,
              required: attachment.required || attachment.isRequired || false,
              inputValues,
              composition: null,
            }
          })

          // Get the first available seller or default to '1'
          const firstSeller =
            item.sellers && item.sellers[0] ? item.sellers[0].sellerId : '1'

          // Get the main image URL
          const mainImage =
            item.images && item.images[0] ? item.images[0].imageUrl : ''

          return {
            Name: item.name,
            NameComplete: item.nameComplete,
            MainImage: mainImage,
            BrandName: brand,
            CategoryId: parseInt(categoryId, 10),
            ProductId: parseInt(productId, 10),
            id: item.itemId,
            seller: firstSeller,
            assemblyOptions,
          }
        })

        return {
          items: metadataItems,
        }
      }

      return itemMetadata
    },
  },
  OnlyProduct: {
    categoryTree: productCategoriesToCategoryTree,
    productClusters: ({ productClusters }: any) =>
      ([] as any[]).concat(productClusters ?? []),
    clusterHighlights: ({ clusterHighlights }: any) =>
      ([] as any[]).concat(clusterHighlights ?? []),
  },
}
