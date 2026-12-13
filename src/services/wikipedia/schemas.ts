import { z } from 'zod'

// formatversion=2 のレスポンス。必要な項目だけを検証し、それ以外は無視する。

export const searchListSchema = z.object({
  query: z
    .object({
      searchinfo: z.object({ totalhits: z.number().optional(), suggestion: z.string().optional() }).optional(),
      search: z.array(z.object({ title: z.string(), pageid: z.number().optional() })),
    })
    .optional(),
  continue: z.object({ sroffset: z.number().optional() }).optional(),
})

export const pageSchema = z.object({
  title: z.string(),
  pageid: z.number().optional(),
  missing: z.boolean().optional(),
  invalid: z.boolean().optional(),
  index: z.number().optional(),
  description: z.string().optional(),
  extract: z.string().optional(),
  pageimage: z.string().optional(),
  fullurl: z.string().optional(),
  pageprops: z
    .object({
      wikibase_item: z.string().optional(),
      disambiguation: z.string().optional(),
    })
    .optional(),
  langlinks: z.array(z.object({ lang: z.string(), title: z.string() })).optional(),
  categories: z.array(z.object({ title: z.string() })).optional(),
  links: z.array(z.object({ title: z.string(), ns: z.number().optional() })).optional(),
})

export type RawPage = z.infer<typeof pageSchema>

export const pagesQuerySchema = z.object({
  query: z
    .object({
      pages: z.array(pageSchema).optional(),
      redirects: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
      normalized: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
    })
    .optional(),
})
