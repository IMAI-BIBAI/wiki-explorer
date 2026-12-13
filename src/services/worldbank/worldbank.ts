import { z } from 'zod'
import { SOURCE_ENDPOINTS } from '../../config/sources'
import { ApiError, fetchJson } from '../http/httpClient'

// 世界銀行 Indicators API v2（キー不要・CORS 対応・データは CC BY 4.0）。
// https://datahelpdesk.worldbank.org/knowledgebase/articles/889392
// 初めての組み合わせの問い合わせは応答に 15〜20 秒かかることがある（2回目以降は提供元のキャッシュで速い）。
// キャッシュが効くように、国ごとに同じ形の URL（全指標をまとめて 1 回）で問い合わせる。

export const isIso3 = (v: string): boolean => /^[A-Z]{3}$/.test(v)
export const isIndicatorId = (v: string): boolean => /^[A-Z0-9]+(\.[A-Z0-9]+)+$/.test(v)

/** 世界銀行への問い合わせのタイムアウト（初回の応答が遅いため長めにする） */
export const WORLD_BANK_TIMEOUT_MS = 45_000

const observationSchema = z.object({
  indicator: z.object({ id: z.string() }),
  countryiso3code: z.string(),
  date: z.string(),
  value: z.number().nullable(),
})
const pageSchema = z.object({ page: z.coerce.number(), pages: z.coerce.number(), lastupdated: z.string().nullable().optional() })
/** 正常時は [ページ情報, 観測値の配列 | null]、エラー時は [{ message: [...] }] */
const responseSchema = z.union([
  z.tuple([pageSchema, z.array(observationSchema).nullable()]),
  z.tuple([z.object({ message: z.array(z.object({ id: z.string().optional(), value: z.string().optional() })) })]),
])

export interface Observation { year: number; value: number }

export interface CountryIndicators {
  iso3: string
  /** 指標 ID → 値のある年の観測値（古い順）。値が null の年は含めない（0 にしない） */
  byIndicator: Map<string, Observation[]>
  lastUpdated?: string
}

/** 1 か国の複数の指標をまとめて取得する。世界銀行にない国コードは空の結果になる */
export async function fetchCountryIndicators(iso3: string, indicators: string[], signal?: AbortSignal): Promise<CountryIndicators> {
  const ids = [...new Set(indicators.filter(isIndicatorId))]
  if (!isIso3(iso3) || !ids.length) return { iso3, byIndicator: new Map() }
  const url = `${SOURCE_ENDPOINTS.worldBank}/country/${iso3}/indicator/${ids.join(';')}?source=2&format=json&per_page=1000`
  const parsed = responseSchema.safeParse(await fetchJson(url, { signal, timeoutMs: WORLD_BANK_TIMEOUT_MS }))
  if (!parsed.success) throw new ApiError('invalid-response', '世界銀行のデータの形式が正しくありません')
  const data = parsed.data
  if (data.length === 1) {
    // 世界銀行にない国コード（例：台湾）は「値がない」として扱う
    if (data[0].message.some((m) => m.id === '120')) return { iso3, byIndicator: new Map() }
    throw new ApiError('http', `世界銀行のデータを取得できませんでした（${data[0].message[0]?.value ?? '不明なエラー'}）`)
  }
  const byIndicator = new Map<string, Observation[]>()
  for (const o of data[1] ?? []) {
    const year = Number(o.date)
    if (o.value === null || !Number.isInteger(year) || o.countryiso3code !== iso3 || !ids.includes(o.indicator.id)) continue
    const list = byIndicator.get(o.indicator.id) ?? []
    list.push({ year, value: o.value })
    byIndicator.set(o.indicator.id, list)
  }
  for (const list of byIndicator.values()) list.sort((a, b) => a.year - b.year)
  return { iso3, byIndicator, lastUpdated: data[0].lastupdated ?? undefined }
}

export const worldBankCountryUrl = (iso3: string) => `https://data.worldbank.org/country/${encodeURIComponent(iso3)}?locale=ja`
export const worldBankIndicatorUrl = (indicator: string) => `https://data.worldbank.org/indicator/${encodeURIComponent(indicator)}?locale=ja`
