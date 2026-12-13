import { z } from 'zod'
import raw from './query-templates.json'

const qidSchema = z.string().regex(/^Q[1-9]\d*$/)

const paramSchema = z.discriminatedUnion('type', [
  z.object({
    id: z.string().regex(/^[a-zA-Z]+$/), label: z.string(), type: z.literal('entity'), required: z.boolean(),
    default: z.object({ qid: qidSchema, label: z.string() }).optional(), placeholder: z.string().optional(),
  }),
  z.object({
    id: z.string().regex(/^[a-zA-Z]+$/), label: z.string(), type: z.literal('year'), required: z.boolean(),
    default: z.number().int().optional(),
  }),
  z.object({
    id: z.string().regex(/^[a-zA-Z]+$/), label: z.string(), type: z.literal('select'), required: z.boolean(),
    default: qidSchema.optional(), options: z.array(z.object({ qid: qidSchema, label: z.string() })).min(1),
  }),
])

const columnSchema = z.object({
  var: z.string().regex(/^[a-zA-Z]+$/),
  label: z.string(),
  type: z.enum(['date', 'entity', 'relation', 'text']),
  /** inner（並べ替え・絞り込み対象の SELECT）で取得する値。件数の判定に使う */
  inner: z.boolean().optional(),
})

const templateSchema = z.object({
  id: z.string().regex(/^[a-z-]+$/),
  title: z.string(),
  description: z.string(),
  icon: z.string(),
  params: z.array(paramSchema),
  atLeastOne: z.array(z.string()).optional(),
  inner: z.string(),
  optional: z.record(z.string(), z.string()).optional(),
  having: z.record(z.string(), z.string()).optional(),
  order: z.string().regex(/^(ASC|DESC)\(\?[a-zA-Z]+\)$/),
  outer: z.string().optional(),
  columns: z.array(columnSchema),
  /** 同じ項目でも inner の行ごとに 1 件として表示する（歴代就任者の各任期など） */
  rowPerResult: z.boolean().optional(),
  notes: z.string().optional(),
})

const fileSchema = z.object({ schemaVersion: z.literal(1), templates: z.array(templateSchema) })

export type QueryParam = z.infer<typeof paramSchema>
export type QueryColumn = z.infer<typeof columnSchema>
export type QueryTemplate = z.infer<typeof templateSchema>

export const QUERY_TEMPLATES: QueryTemplate[] = fileSchema.parse(raw).templates

export const getQueryTemplate = (id: string | null | undefined) => QUERY_TEMPLATES.find((t) => t.id === id)
