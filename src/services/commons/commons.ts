import { z } from 'zod'
import { API_CONFIG, ENDPOINTS } from '../../config/apiConfig'
import type { ImageAsset } from '../../types/models'
import { safeExternalUrl, stripHtml } from '../../utils/sanitize'
import { fetchJson, mediaWikiUrl } from '../http/httpClient'
import { chunk, parseMediaWiki } from '../mediawiki'
import { decideLicense } from './licensePolicy'

const metaValue = z.object({ value: z.unknown() }).optional()

const imageInfoSchema = z.object({
  url: z.string(),
  descriptionurl: z.string().optional(),
  thumburl: z.string().optional(),
  thumbwidth: z.number().optional(),
  thumbheight: z.number().optional(),
  extmetadata: z.record(z.string(), metaValue).optional(),
})

const responseSchema = z.object({
  query: z
    .object({
      normalized: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
      pages: z
        .array(
          z.object({
            title: z.string(),
            missing: z.boolean().optional(),
            invalid: z.boolean().optional(),
            imagerepository: z.string().optional(),
            imageinfo: z.array(imageInfoSchema).optional(),
          }),
        )
        .optional(),
    })
    .optional(),
})

const META_FIELDS = 'LicenseShortName|License|LicenseUrl|UsageTerms|NonFree|AttributionRequired|Artist|Credit'

export type ImageCheck = { ok: true; asset: ImageAsset } | { ok: false; reason: string }

/** "File:" 接頭辞を除き、アンダースコアを空白にそろえる */
export const normalizeFileName = (name: string) => name.replace(/^(File|ファイル|画像):/i, '').replace(/_/g, ' ').trim()

/**
 * Commons のファイル情報を取得し、ライセンスを判定する（要件 7.2〜7.4）。
 * Commons に存在しないファイル（各言語版ウィキペディアのローカルファイル）は不採用。
 */
export async function checkCommonsImages(fileNames: string[], signal?: AbortSignal): Promise<Map<string, ImageCheck>> {
  const names = [...new Set(fileNames.map(normalizeFileName).filter(Boolean))]
  const out = new Map<string, ImageCheck>()
  const fetchedAt = new Date().toISOString()

  for (const group of chunk(names, 50)) {
    const url = mediaWikiUrl(ENDPOINTS.commons, {
      action: 'query',
      titles: group.map((n) => `File:${n}`).join('|'),
      prop: 'imageinfo',
      iiprop: 'url|extmetadata',
      iiurlwidth: API_CONFIG.thumbWidth,
      iiextmetadatafilter: META_FIELDS,
    })
    const data = parseMediaWiki(responseSchema, await fetchJson(url, { signal }))
    for (const page of data.query?.pages ?? []) {
      const fileName = normalizeFileName(page.title)
      const info = page.imageinfo?.[0]
      if (page.missing || page.invalid || !info) {
        out.set(fileName, { ok: false, reason: 'Commons に存在しないファイル' })
        continue
      }
      const meta = (k: string): string | undefined => {
        const v = info.extmetadata?.[k]?.value
        return typeof v === 'string' ? v : undefined
      }
      const decision = decideLicense({
        licenseShortName: stripHtml(meta('LicenseShortName')),
        license: meta('License'),
        licenseUrl: meta('LicenseUrl'),
        usageTerms: stripHtml(meta('UsageTerms')),
        nonFree: meta('NonFree'),
        attributionRequired: meta('AttributionRequired'),
      })
      if (!decision.allowed) {
        out.set(fileName, { ok: false, reason: decision.reason })
        continue
      }
      const thumb = safeExternalUrl(info.thumburl) ?? safeExternalUrl(info.url)
      const full = safeExternalUrl(info.url)
      if (!thumb || !full) {
        out.set(fileName, { ok: false, reason: '画像 URL が不正' })
        continue
      }
      out.set(fileName, {
        ok: true,
        asset: {
          fileName,
          url: full,
          thumbUrl: thumb,
          thumbWidth: info.thumbwidth,
          thumbHeight: info.thumbheight,
          artist: stripHtml(meta('Artist')),
          credit: stripHtml(meta('Credit')),
          licenseKind: decision.kind,
          licenseName: decision.name,
          licenseUrl: safeExternalUrl(meta('LicenseUrl')),
          sourceUrl: safeExternalUrl(info.descriptionurl) ?? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fileName.replace(/ /g, '_'))}`,
          modified: false,
          attributionRequired: meta('AttributionRequired') !== 'false',
          fetchedAt,
        },
      })
    }
    // タイトルの正規化（先頭の大文字化など）で名前が変わった場合は元の名前でも引けるようにする
    for (const n of data.query?.normalized ?? []) {
      const to = out.get(normalizeFileName(n.to))
      if (to) out.set(normalizeFileName(n.from), to)
    }
  }
  // Commons から情報が返らなかったファイルは利用条件を確認できないため不採用
  for (const n of names) {
    if (!out.has(n)) out.set(n, { ok: false, reason: 'Commons でファイル情報を確認できない' })
  }
  return out
}
