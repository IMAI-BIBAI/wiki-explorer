import type { RawEntity, RawStatement } from '../services/wikidata/schemas'
import type { ExternalIds } from '../types/models'

// ウィキデータに登録された外部の識別子を取り出す。形式を検証し、合わない値は使わない。
// 名前で他の情報源と対応づけることはしない（同名の別の対象を取り違えるため）。

export const isOpenLibraryId = (v: string): boolean => /^OL[1-9]\d*[AWM]$/.test(v)
const ISO3 = /^[A-Z]{3}$/

/** 推奨ランクがあればそれだけ、なければ通常ランク（非推奨は使わない）の文字列の値 */
function stringValues(sts: RawStatement[] | undefined): string[] {
  const usable = (sts ?? []).filter((s) => s.rank !== 'deprecated')
  const preferred = usable.filter((s) => s.rank === 'preferred')
  return (preferred.length ? preferred : usable).flatMap((s) => {
    const dv = s.mainsnak.snaktype === 'value' ? s.mainsnak.datavalue : undefined
    return dv?.type === 'string' && typeof dv.value === 'string' ? [dv.value.trim()] : []
  })
}

export function extractExternalIds(entity: RawEntity): ExternalIds {
  const iso3 = stringValues(entity.claims?.P298).find((v) => ISO3.test(v))
  const openLibrary = [...new Set(stringValues(entity.claims?.P648).filter(isOpenLibraryId))]
  return { iso3, openLibrary }
}

/** Open Library ID の種類 */
export const openLibraryKind = (id: string): 'author' | 'work' | 'edition' =>
  id.endsWith('A') ? 'author' : id.endsWith('W') ? 'work' : 'edition'
