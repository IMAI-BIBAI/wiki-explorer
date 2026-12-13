/** サイトロゴ（地球と知識のつながりを表すマーク） */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#ffffff" fillOpacity="0.1" />
      <circle cx="32" cy="32" r="16" fill="none" stroke="#7fb2ff" strokeWidth="3" />
      <ellipse cx="32" cy="32" rx="6.5" ry="16" fill="none" stroke="#7fb2ff" strokeWidth="2.5" />
      <path d="M16 32h32" stroke="#7fb2ff" strokeWidth="2.5" />
      <path d="M44 20l6-6M20 44l-6 6" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="51" cy="13" r="5" fill="#f59e0b" />
      <circle cx="13" cy="51" r="4.5" fill="#34d399" />
    </svg>
  )
}
