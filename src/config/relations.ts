import { z } from 'zod'
import raw from './relations.json'

const groupSchema = z.object({ id: z.string(), label: z.string(), color: z.string().regex(/^#[0-9a-f]{6}$/i) })
const propSchema = z.object({
  pid: z.string().regex(/^P[1-9]\d*$/),
  label: z.string(),
  inverse: z.string(),
  group: z.string(),
  graph: z.boolean().optional(),
})
const fileSchema = z.object({
  schemaVersion: z.literal(1),
  groups: z.array(groupSchema),
  properties: z.array(propSchema),
}).refine((f) => f.properties.every((p) => f.groups.some((g) => g.id === p.group)), '未定義のグループがあります')

const parsed = fileSchema.parse(raw)

export type RelationGroup = z.infer<typeof groupSchema>
export type RelationProp = z.infer<typeof propSchema>

export const RELATION_GROUPS: RelationGroup[] = parsed.groups
export const RELATION_PROPS: ReadonlyMap<string, RelationProp> = new Map(parsed.properties.map((p) => [p.pid, p]))
/** 相関図に使う PID（定義順＝優先順） */
export const GRAPH_RELATION_PIDS: string[] = parsed.properties.filter((p) => p.graph !== false).map((p) => p.pid)
export const ALL_RELATION_PIDS: string[] = parsed.properties.map((p) => p.pid)

export const relationGroup = (id: string): RelationGroup =>
  RELATION_GROUPS.find((g) => g.id === id) ?? { id, label: id, color: '#475569' }
