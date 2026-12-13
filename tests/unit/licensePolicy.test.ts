import { describe, expect, it } from 'vitest'
import { decideLicense } from '../../src/services/commons/licensePolicy'

describe('decideLicense（画像ライセンス判定）', () => {
  it.each([
    [{ licenseShortName: 'Public domain', license: 'pd' }, 'public-domain'],
    [{ licenseShortName: 'PD-old-70', license: 'pd' }, 'public-domain'],
    [{ licenseShortName: 'CC0', license: 'cc0', licenseUrl: 'http://creativecommons.org/publicdomain/zero/1.0/deed.en' }, 'cc0'],
    [{ licenseShortName: 'CC BY 4.0', license: 'cc-by-4.0' }, 'cc-by'],
    [{ licenseShortName: 'CC BY 2.0', license: 'cc-by-2.0' }, 'cc-by'],
    [{ licenseShortName: 'CC BY-SA 3.0', license: 'cc-by-sa-3.0' }, 'cc-by-sa'],
    [{ licenseShortName: 'CC BY-SA 4.0', license: 'cc-by-sa-4.0' }, 'cc-by-sa'],
  ])('許可: %o', (meta, kind) => {
    const d = decideLicense(meta)
    expect(d.allowed).toBe(true)
    if (d.allowed) expect(d.kind).toBe(kind)
  })

  it.each([
    [{ licenseShortName: 'CC BY-NC 2.0', license: 'cc-by-nc-2.0' }, 'NC'],
    [{ licenseShortName: 'CC BY-NC-SA 4.0', license: 'cc-by-nc-sa-4.0' }, 'NC'],
    [{ licenseShortName: 'CC BY-ND 4.0', license: 'cc-by-nd-4.0' }, 'ND'],
    [{ licenseShortName: 'Fair use', license: '' }, 'フェアユース'],
    [{ licenseShortName: 'CC BY-SA 4.0', license: 'cc-by-sa-4.0', nonFree: 'true' }, '非自由'],
    [{ licenseShortName: '', license: '' }, '不明'],
    [{}, '不明'],
    [{ licenseShortName: 'GFDL', license: 'gfdl' }, '許可リスト外'],
    [{ licenseShortName: 'Copyrighted free use', license: '' }, '許可リスト外'],
  ])('拒否: %o', (meta, reasonPart) => {
    const d = decideLicense(meta)
    expect(d.allowed).toBe(false)
    if (!d.allowed) expect(d.reason).toContain(reasonPart)
  })

  it('ライセンス名だけで判断しない（名称が CC BY でも URL に NC があれば拒否）', () => {
    const d = decideLicense({ licenseShortName: 'CC BY 2.0', license: 'cc-by-2.0', licenseUrl: 'https://creativecommons.org/licenses/by-nc/2.0/' })
    expect(d.allowed).toBe(false)
  })
})
