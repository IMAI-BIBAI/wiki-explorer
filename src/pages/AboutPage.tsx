import { useDocumentTitle } from '../hooks/useUi'

const ext = { target: '_blank', rel: 'noopener noreferrer', className: 'link' } as const

export function AboutPage() {
  useDocumentTitle('サイト情報・利用条件')
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-3 py-6 sm:px-5">
      <h1 className="text-2xl font-bold">サイト情報・利用条件</h1>

      <section className="panel space-y-2 p-5 text-[15px]">
        <h2 className="text-lg font-bold">Wiki Explorer について</h2>
        <p>
          Wiki Explorer は、ウィキペディア・ウィキデータ・ウィキメディア・コモンズを中心に、世界銀行・Open Library・OpenAlex の公開データも使い、世界の知識を視覚的に探索するための静的Webサイトです。
          ログインや利用者登録は不要で、サイト内にAI機能はありません。
        </p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          本サイトはウィキメディア財団および各プロジェクトの公式サイトではありません。表示内容の正確性は保証されません。
        </p>
      </section>

      <section className="panel space-y-3 p-5 text-[15px]">
        <h2 className="text-lg font-bold">データの出典とライセンス</h2>
        <dl className="space-y-3">
          <div>
            <dt className="font-bold">ウィキペディア（日本語版・英語版）</dt>
            <dd className="text-sm">記事の概要・関連記事・記事カテゴリー。本文は <a {...ext} href="https://creativecommons.org/licenses/by-sa/4.0/deed.ja">CC BY-SA 4.0</a> で提供されています。表示箇所ごとに元記事へのリンクを掲載しています。</dd>
          </div>
          <div>
            <dt className="font-bold">ウィキデータ</dt>
            <dd className="text-sm">分類・生年月日などの構造化データ。<a {...ext} href="https://creativecommons.org/publicdomain/zero/1.0/deed.ja">CC0 1.0</a> で提供されています。</dd>
          </div>
          <div>
            <dt className="font-bold">ウィキメディア・コモンズ（画像）</dt>
            <dd className="text-sm">
              画像ごとにライセンスを確認し、<strong>パブリックドメイン・CC0・CC BY・CC BY-SA</strong> の画像だけを表示します。
              非営利限定（NC）・改変禁止（ND）・フェアユース・ライセンス不明の画像は表示しません。
              画像の作者・ライセンス・出典は詳細画面に表示しています。画像は縮小表示のみで、改変していません。
            </dd>
          </div>
          <div>
            <dt className="font-bold">OpenStreetMap（地図）</dt>
            <dd className="text-sm">
              地図の画像（タイル）は © <a {...ext} href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> です。
              地図データは <a {...ext} href="https://opendatacommons.org/licenses/odbl/">ODbL</a> で提供されています。
              <a {...ext} href="https://operations.osmfoundation.org/policies/tiles/">タイル利用規約</a> に従い、地図の画像の先読みや一括保存は行いません。
              地点の位置はウィキデータの座標（P625）で、座標が登録されていない場所は地図に表示しません。
            </dd>
          </div>
          <div>
            <dt className="font-bold">世界銀行（国の統計）</dt>
            <dd className="text-sm">
              人口・名目GDP・面積などの国別の統計は、世界銀行の <a {...ext} href="https://datatopics.worldbank.org/world-development-indicators/">World Development Indicators</a> を
              <a {...ext} href="https://datahelpdesk.worldbank.org/knowledgebase/articles/889392">Indicators API</a> から取得しています。
              データは <a {...ext} href="https://creativecommons.org/licenses/by/4.0/deed.ja">CC BY 4.0</a> で提供されています（<a {...ext} href="https://datacatalog.worldbank.org/public-licenses">世界銀行のライセンス</a>）。
              本サイトでは単位の表記をそろえ、日本語の項目名を付けて表示しています。国との対応は、ウィキデータに登録された国コード（P298）で行います。
            </dd>
          </div>
          <div>
            <dt className="font-bold">Open Library（書籍）</dt>
            <dd className="text-sm">
              書籍の情報は、インターネット・アーカイブの <a {...ext} href="https://openlibrary.org/developers/api">Open Library API</a> から取得しています。
              インターネット・アーカイブは Open Library のデータに新たな権利を主張していません（<a {...ext} href="https://openlibrary.org/developers/licensing">ライセンス</a>）。
              利用条件に従い、通信は1秒に1回までとし、大量の取得は行いません。表紙画像はライセンスが明示されていないため表示しません。
            </dd>
          </div>
          <div>
            <dt className="font-bold">OpenAlex（学術論文）</dt>
            <dd className="text-sm">
              論文の情報は <a {...ext} href="https://openalex.org/">OpenAlex</a> から取得しています（<a {...ext} href="https://creativecommons.org/publicdomain/zero/1.0/deed.ja">CC0</a>）。
              APIキーは使わないため、利用枠は同じ回線（IPアドレス）の利用者で共有されます。横断検索で「論文」を開いたときだけ検索します。
            </dd>
          </div>
          <div>
            <dt className="font-bold">国立国会図書館サーチ（リンクのみ）</dt>
            <dd className="text-sm">
              横断検索に <a {...ext} href="https://ndlsearch.ndl.go.jp/">国立国会図書館サーチ</a> の検索結果ページへのリンクを置いています。本サイトから同サービスの API は利用していません。
            </dd>
          </div>
          <div>
            <dt className="font-bold">採用しなかった情報源</dt>
            <dd className="text-sm">e-Stat（政府統計の総合窓口）は API の利用に登録制のアプリケーションIDが必要で、公開サイトに埋め込めないため採用していません。</dd>
          </div>
        </dl>
      </section>

      <section className="panel space-y-2 p-5 text-[15px]">
        <h2 className="text-lg font-bold">プライバシー</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>本サイトは独自のサーバーを持たず、利用者の情報を収集・追跡しません。</li>
          <li>検索や閲覧の際、入力した検索語句と通信情報（IPアドレス等）が、お使いのブラウザから直接 Wikimedia の各API（ja/en.wikipedia.org、www.wikidata.org、query.wikidata.org、commons.wikimedia.org）へ送信されます。各サービスの <a {...ext} href="https://foundation.wikimedia.org/wiki/Policy:Privacy_policy/ja">プライバシーポリシー</a> が適用されます。地図を表示すると、表示範囲の地図の画像を取得するため、通信情報が OpenStreetMap のタイルサーバー（tile.openstreetmap.org）へ送信されます（<a {...ext} href="https://osmfoundation.org/wiki/Privacy_Policy">OSMF のプライバシーポリシー</a>）。</li>
          <li>次の場合は、検索語句や表示中の項目の識別子と通信情報が、それぞれの提供元へ送信されます：国の詳細画面・比較画面（世界銀行 api.worldbank.org）、横断検索・書籍の表示（Open Library openlibrary.org）、横断検索の論文（OpenAlex api.openalex.org）。各提供元のプライバシーポリシーが適用されます。</li>
          <li>設定・検索履歴・お気に入りは、お使いのブラウザ内（LocalStorage）にだけ保存されます。設定画面からいつでも一括削除できます。</li>
          <li>知識マップと、取得したデータの一時保存（24時間。再読み込みしたときに同じ通信を繰り返さないため）は、ブラウザ内（IndexedDB）にだけ保存されます。どちらも設定画面の「すべて削除」で削除できます。</li>
          <li>JSON・CSV・PNG の書き出しと印刷（PDF）は、ブラウザ内でファイルを作ります。作ったファイルを外部へ送信することはありません。</li>
          <li>ブラウザのデータを削除すると、保存内容は失われます。端末間の自動同期は行いません。</li>
        </ul>
      </section>

      <section className="panel space-y-2 p-5 text-sm">
        <h2 className="text-lg font-bold">使用している主なソフトウェア</h2>
        <p>React、Vite、TypeScript、Tailwind CSS、TanStack Query、Zod、Lucide（アイコン）。いずれもオープンソースソフトウェアです。</p>
      </section>
    </div>
  )
}
