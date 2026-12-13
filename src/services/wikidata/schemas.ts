import { z } from 'zod'

const langValue = z.object({ language: z.string(), value: z.string() })

export const snakSchema = z.object({
  snaktype: z.string(),
  property: z.string(),
  datatype: z.string().optional(),
  datavalue: z.object({ type: z.string(), value: z.unknown() }).optional(),
})

export const referenceSchema = z.object({
  snaks: z.record(z.string(), z.array(snakSchema)).optional(),
})

export const statementSchema = z.object({
  id: z.string().optional(),
  mainsnak: snakSchema,
  rank: z.enum(['preferred', 'normal', 'deprecated']),
  qualifiers: z.record(z.string(), z.array(snakSchema)).optional(),
  references: z.array(referenceSchema).optional(),
})

export type RawReference = z.infer<typeof referenceSchema>

export type RawSnak = z.infer<typeof snakSchema>
export type RawStatement = z.infer<typeof statementSchema>

export const entitySchema = z.object({
  id: z.string(),
  missing: z.string().optional(),
  labels: z.record(z.string(), langValue).optional(),
  descriptions: z.record(z.string(), langValue).optional(),
  claims: z.record(z.string(), z.array(statementSchema)).optional(),
  sitelinks: z.record(z.string(), z.object({ site: z.string(), title: z.string() })).optional(),
  datatype: z.string().optional(),
})

export type RawEntity = z.infer<typeof entitySchema>

export const entitiesResponseSchema = z.object({
  entities: z.record(z.string(), entitySchema),
})

export const searchEntitiesSchema = z.object({
  search: z.array(z.object({
    id: z.string(),
    label: z.string().optional(),
    description: z.string().optional(),
    display: z.object({
      label: langValue.optional(),
      description: langValue.optional(),
    }).optional(),
  })),
})

export const sparqlResponseSchema = z.object({
  results: z.object({
    bindings: z.array(z.record(z.string(), z.object({ type: z.string(), value: z.string() }))),
  }),
})
