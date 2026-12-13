import type { LicenseKind } from '../../types/models'

/** Commons の extmetadata のうち判定に使う項目（値はテキスト化済み） */
export interface LicenseMetadata {
  /** 例: "CC BY-SA 4.0", "Public domain" */
  licenseShortName?: string
  /** 機械可読コード。例: "cc-by-sa-4.0", "pd", "cc0" */
  license?: string
  licenseUrl?: string
  usageTerms?: string
  /** "true" なら非自由（フェアユース等） */
  nonFree?: string
  attributionRequired?: string
}

export type LicenseDecision =
  | { allowed: true; kind: LicenseKind; name: string }
  | { allowed: false; reason: string }

const norm = (s?: string) => (s ?? '').trim().toLowerCase()

/**
 * 画像のライセンスを判定する（要件 7.3）。
 * 許可: パブリックドメイン / CC0 / CC BY / CC BY-SA
 * 拒否: NC・ND を含むもの / 非自由（フェアユース） / ライセンス不明 / 上記以外
 * ライセンス名だけで判断せず、非自由フラグ・機械可読コード・URL を合わせて確認する。
 */
export function decideLicense(m: LicenseMetadata): LicenseDecision {
  const short = norm(m.licenseShortName)
  const code = norm(m.license)
  const url = norm(m.licenseUrl)
  const terms = norm(m.usageTerms)
  const all = `${short} ${code} ${url} ${terms}`

  if (norm(m.nonFree) === 'true' || norm(m.nonFree) === '1') return { allowed: false, reason: '非自由ライセンス' }
  if (!short && !code) return { allowed: false, reason: 'ライセンス不明' }
  if (/fair[\s-]?use|non[\s-]?free/.test(all)) return { allowed: false, reason: 'フェアユース' }
  if (/(^|[\s/-])nc([\s/-]|$)|noncommercial|non-commercial/.test(all)) return { allowed: false, reason: '非営利限定（NC）' }
  if (/(^|[\s/-])nd([\s/-]|$)|noderiv|no-deriv/.test(all)) return { allowed: false, reason: '改変禁止（ND）' }

  const name = m.licenseShortName?.trim() || m.license!.trim()

  if (code === 'cc0' || /^cc0\b/.test(short) || url.includes('publicdomain/zero')) {
    return { allowed: true, kind: 'cc0', name }
  }
  if (code.startsWith('pd') || /^public domain\b|^pd\b|^pd-/.test(short) || url.includes('publicdomain/mark')) {
    return { allowed: true, kind: 'public-domain', name }
  }
  // CC BY-SA は CC BY より先に判定する
  if (/^cc-by-sa(-\d|$)/.test(code) || /^cc[\s-]by-sa\b/.test(short)) {
    return { allowed: true, kind: 'cc-by-sa', name }
  }
  if (/^cc-by(-\d|$)/.test(code) || /^cc[\s-]by\b/.test(short)) {
    return { allowed: true, kind: 'cc-by', name }
  }
  return { allowed: false, reason: `許可リスト外のライセンス（${name}）` }
}
