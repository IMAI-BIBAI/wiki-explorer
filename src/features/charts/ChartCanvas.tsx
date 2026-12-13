import {
  ArcElement, BarController, BarElement, CategoryScale, Chart, Legend, LinearScale, LineController, LineElement, PieController, PointElement, Tooltip,
  type ChartConfiguration,
} from 'chart.js'
import { ImageDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApplyTheme } from '../../hooks/useUi'
import { formatFetchedAt } from '../../utils/date'
import { dateStamp, safeFileName } from '../../utils/download'

Chart.register(BarController, BarElement, LineController, LineElement, PointElement, PieController, ArcElement, CategoryScale, LinearScale, Tooltip, Legend)
Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif'

/**
 * Chart.js のグラフ（開いたときに読み込むため default export）。
 * config は呼び出し側で useMemo しておくこと（変わるたびに作り直す）。
 */
export default function ChartCanvas({ config, label, height, pngLines }: {
  config: ChartConfiguration; label: string; height: number
  /** 指定すると「PNG」ボタンを出す。画像の下に書く出典・注記 */
  pngLines?: string[]
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const theme = useApplyTheme()
  const [error, setError] = useState<string>()
  const savePng = async () => {
    if (!ref.current) return
    setError(undefined)
    try {
      const { downloadCanvasPng } = await import('../export/png')
      await downloadCanvasPng(ref.current, `${safeFileName(label, 'chart')}_${dateStamp()}.png`,
        { title: label, lines: [...(pngLines ?? []), `書き出し日時：${formatFetchedAt(new Date().toISOString())}`] }, theme)
    } catch (e) { setError(`画像を作れませんでした：${(e as Error).message}`) }
  }
  useEffect(() => {
    if (!ref.current) return
    const chart = new Chart(ref.current, config)
    return () => chart.destroy()
  }, [config])
  return (
    <div>
      {pngLines && (
        <div className="no-print mb-1 flex items-center justify-end gap-2">
          {error && <span role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</span>}
          <button type="button" className="btn-outline !min-h-8 !px-2.5 text-xs" onClick={savePng} title="出典付きの PNG 画像で保存">
            <ImageDown size={14} aria-hidden="true" /> PNG
          </button>
        </div>
      )}
      <div className="relative w-full" style={{ height }}>
        <canvas ref={ref} role="img" aria-label={label} />
      </div>
    </div>
  )
}
