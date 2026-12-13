import {
  BookOpen, Building2, Castle, FlaskConical, Film, Gamepad2, Globe, HeartPulse, History, Landmark,
  Leaf, MapPin, Music, Orbit, Palette, Shapes, Sun, Trophy, Tv, User, type LucideIcon,
} from 'lucide-react'
import { categoryColors, getCategory } from '../../config/categories'
import type { CategoryId } from '../../types/models'

const ICONS: Record<string, LucideIcon> = {
  BookOpen, Building2, Castle, FlaskConical, Film, Gamepad2, Globe, HeartPulse, History, Landmark,
  Leaf, MapPin, Music, Orbit, Palette, Shapes, Sun, Trophy, Tv, User,
}

export function categoryIcon(id: CategoryId): LucideIcon {
  return ICONS[getCategory(id).icon] ?? Shapes
}

/** カテゴリーの色付きアイコン（画像がない場合の代替表示にも使う） */
export function CategoryIcon({ id, size = 40, className = '' }: { id: CategoryId; size?: number; className?: string }) {
  const Icon = categoryIcon(id)
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-lg ${categoryColors(id).icon} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Icon size={Math.round(size * 0.5)} strokeWidth={2} />
    </span>
  )
}

export function CategoryBadge({ id }: { id: CategoryId }) {
  const Icon = categoryIcon(id)
  return (
    <span className={`chip ${categoryColors(id).chip}`}>
      <Icon size={12} aria-hidden="true" />
      {getCategory(id).label}
    </span>
  )
}
