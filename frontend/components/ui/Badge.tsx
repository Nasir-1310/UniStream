// components/ui/Badge.tsx
import type { ReactNode } from 'react'
import { Facebook, Instagram, Youtube, type LucideIcon } from 'lucide-react'
import type { UserStatus } from '@/lib/api'

export type BadgeTone = 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'danger'

const TONES: Record<BadgeTone, { text: string; fill: string; dot: string }> = {
  neutral: { text: 'text-slate-300', fill: 'bg-slate-900', dot: 'bg-slate-600' },
  brand: { text: 'text-indigo-400', fill: 'bg-indigo-900', dot: 'bg-indigo-400' },
  info: { text: 'text-sky-300', fill: 'bg-sky-500/10', dot: 'bg-sky-500' },
  success: { text: 'text-indigo-400', fill: 'bg-indigo-900', dot: 'bg-indigo-400' },
  warning: { text: 'text-amber-300', fill: 'bg-amber-500/10', dot: 'bg-amber-500' },
  danger: { text: 'text-red-300', fill: 'bg-red-500/10', dot: 'bg-red-500' },
}

export interface BadgeProps {
  tone?: BadgeTone
  size?: 'sm' | 'md'
  /** A coloured dot and plain text instead of a filled label. */
  dot?: boolean
  icon?: ReactNode
  className?: string
  title?: string
  children: ReactNode
}

/** Small label for statuses, counts and tags. */
export function Badge({ tone = 'neutral', size = 'sm', dot, icon, className = '', title, children }: BadgeProps) {
  const t = TONES[tone]
  const text = size === 'sm' ? 'text-xs' : 'text-sm'
  return (
    <span
      title={title}
      className={`inline-flex items-center whitespace-nowrap font-medium leading-tight ${text} ${
        dot ? 'gap-1.5 text-slate-200' : `gap-1 rounded-md px-1.5 py-0.5 ${t.fill} ${t.text}`
      } ${className}`}
    >
      {dot && <span className={`h-2 w-2 flex-shrink-0 rounded-full ${t.dot}`} aria-hidden="true" />}
      {icon}
      {children}
    </span>
  )
}

const STATUS: Record<UserStatus, { tone: BadgeTone; label: string }> = {
  approved: { tone: 'success', label: 'Approved' },
  pending: { tone: 'warning', label: 'Pending' },
  blocked: { tone: 'danger', label: 'Blocked' },
}

/** Approved / Pending / Blocked badge for a user status (`label` overrides the English text). */
export function StatusBadge({ status, size = 'sm', label }: { status: UserStatus; size?: 'sm' | 'md'; label?: string }) {
  const s = STATUS[status] ?? { tone: 'neutral' as const, label: status }
  return (
    <Badge tone={s.tone} size={size} dot>
      {label ?? s.label}
    </Badge>
  )
}

interface PlatformStyle {
  label: string
  Icon: LucideIcon
  /** The site's own colour, for the icon. */
  color: string
}

const PLATFORM_STYLES: Record<string, PlatformStyle> = {
  youtube: { label: 'YouTube', Icon: Youtube, color: 'text-[#e02f2f]' },
  facebook: { label: 'Facebook', Icon: Facebook, color: 'text-[#1668d9]' },
  instagram: { label: 'Instagram', Icon: Instagram, color: 'text-[#c42f72]' },
}

/** Style for a platform key or label ("youtube" / "YouTube"); undefined for others. */
export function platformStyle(platform: string | null | undefined): PlatformStyle | undefined {
  return PLATFORM_STYLES[(platform ?? '').toLowerCase()]
}

/** The platform's brand icon, or nothing for unknown platforms. */
export function PlatformIcon({ platform, className = 'w-3.5 h-3.5' }: { platform: string | null | undefined; className?: string }) {
  const style = platformStyle(platform)
  if (!style) return null
  const { Icon } = style
  return <Icon className={`${className} ${style.color} flex-shrink-0`} aria-hidden="true" />
}

/** Icon and name of YouTube / Facebook / Instagram (just the name for anything else). */
export function PlatformBadge({ platform, size = 'sm' }: { platform: string | null | undefined; size?: 'sm' | 'md' }) {
  const style = platformStyle(platform)
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${size === 'sm' ? 'text-xs' : 'text-sm'} text-slate-300`}>
      <PlatformIcon platform={platform} className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      {style?.label ?? (platform || 'Unknown')}
    </span>
  )
}

export default Badge
