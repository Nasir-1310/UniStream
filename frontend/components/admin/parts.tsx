'use client'
// components/admin/parts.tsx — small building blocks shared by the admin sections.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, RefreshCw } from 'lucide-react'
import { Alert } from '@/components/ui'
import { formatNumber } from '@/lib/format'

// ── Section header ────────────────────────────────────────────────────────────

export function SectionHeader({
  id,
  title,
  description,
  actions,
}: {
  /** Section id; the heading gets id `admin-h-<id>` so navigation can focus it. */
  id: string
  title: string
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3 sm:mb-6">
      <div className="min-w-[11rem] flex-1">
        <h1 id={`admin-h-${id}`} tabIndex={-1} className="text-[1.375rem] font-semibold text-white outline-none">
          {title}
        </h1>
        {description && <p className="mt-0.5 text-sm text-slate-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

// ── Card ──────────────────────────────────────────────────────────────────────

export function Card({
  title,
  description,
  actions,
  children,
  className = '',
  bodyClassName = 'px-4 pb-4 sm:px-5 sm:pb-5',
  id,
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
  /** Padding of the content; the title has its own. */
  bodyClassName?: string
  id?: string
}) {
  const headed = Boolean(title || actions)
  return (
    <section id={id} className={`surface-card min-w-0 ${className}`}>
      {headed && (
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3.5 pt-4 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-white">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-slate-400">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={headed ? bodyClassName : 'p-4 sm:p-5'}>{children}</div>
    </section>
  )
}

// ── Figures ───────────────────────────────────────────────────────────────────

export interface Stat {
  label: string
  value: ReactNode
  hint?: ReactNode
  /** Makes the figure a link into the section behind it. */
  onOpen?: () => void
}

/** Key figures in one frame, split by lines. `className` sets the columns: fill every row. */
export function Stats({ items, className = 'grid-cols-2 lg:grid-cols-4' }: { items: Stat[]; className?: string }) {
  return (
    <dl className={`grid gap-px overflow-hidden rounded-3xl border border-line bg-line ${className}`}>
      {items.map(({ label, value, hint, onOpen }) => (
        <div key={label} className={`relative min-w-0 bg-panel px-4 py-4 sm:px-5 ${onOpen ? 'transition-colors hover:bg-band' : ''}`}>
          <dt className="text-[13px] text-slate-400">
            {onOpen ? (
              <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0">
                {label}
              </button>
            ) : (
              label
            )}
          </dt>
          <dd className="mt-1 text-2xl font-semibold leading-tight text-white">{value}</dd>
          {hint && <dd className="mt-1 text-xs text-slate-400">{hint}</dd>}
        </div>
      ))}
    </dl>
  )
}

// ── Filter tabs, quick answers, tables ────────────────────────────────────────

export function FilterTabs<Id extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  /** Read out by screen readers, e.g. "Filter by status". */
  label: string
  tabs: readonly { id: Id; label: string; count?: number | null }[]
  value: Id
  onChange: (id: Id) => void
}) {
  return (
    <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div role="group" aria-label={label} className="tabs min-w-max">
        {tabs.map(tab => (
          <button key={tab.id} type="button" aria-pressed={value === tab.id} onClick={() => onChange(tab.id)} className="!text-sm">
            {tab.label}
            {tab.count != null && <span className="font-normal tabular-nums text-slate-400">{formatNumber(tab.count)}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

/** A quick answer (an amount, a period); mark the chosen one with aria-pressed. */
export const CHOICE =
  'btn-outline tabular-nums aria-pressed:!border-indigo-400 aria-pressed:!bg-indigo-950 aria-pressed:!text-indigo-400'

/** A radio button or checkbox with its explanation, in a frame. */
export const OPTION =
  'flex cursor-pointer items-start gap-3 rounded-xl border border-slate-700 px-3.5 py-3 transition-colors hover:bg-band ' +
  'has-[:checked]:border-indigo-400 has-[:checked]:bg-indigo-950 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 ' +
  'has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-400'

/** Header row of the lists in the panel. */
export const TABLE_HEAD = 'border-b border-line text-xs text-slate-400 [&_th]:py-2.5 [&_th]:font-medium'

/** How many things wait for the admin. */
export function Waiting({ count, what }: { count: number; what: string }) {
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-amber-400 px-1 text-[11px] font-semibold tabular-nums text-[#fff]">
      {count > 99 ? '99+' : count}
      <span className="sr-only"> {what}</span>
    </span>
  )
}

// ── Copy to clipboard ─────────────────────────────────────────────────────────

/** Copy text; falls back to a hidden textarea where the async clipboard API is unavailable (http, old WebViews). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through */
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    area.style.top = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  className = 'btn-outline btn-sm',
  iconOnly = false,
}: {
  text: string
  label?: string
  copiedLabel?: string
  className?: string
  iconOnly?: boolean
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const onClick = async () => {
    const ok = await copyText(text)
    setState(ok ? 'copied' : 'failed')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState('idle'), 2000)
  }

  const current = state === 'copied' ? copiedLabel : state === 'failed' ? 'Copy failed: select and copy' : label
  return (
    <button
      type="button"
      onClick={onClick}
      className={className}
      aria-label={iconOnly ? current : undefined}
      title={iconOnly ? current : undefined}
    >
      {state === 'copied' ? (
        <Check className="w-4 h-4 text-indigo-400" aria-hidden="true" />
      ) : (
        <Copy className="w-4 h-4" aria-hidden="true" />
      )}
      {!iconOnly && <span>{current}</span>}
      <span className="sr-only" aria-live="polite">
        {state === 'copied' ? 'Copied to clipboard' : ''}
      </span>
    </button>
  )
}

// ── Detail list ───────────────────────────────────────────────────────────────

export function DetailList({ items, className = '' }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={`grid grid-cols-1 min-[420px]:grid-cols-2 gap-x-4 gap-y-3 ${className}`}>
      {items.map(([label, value], index) => (
        <div key={index} className="min-w-0">
          <dt className="text-xs text-slate-400">{label}</dt>
          <dd className="mt-0.5 text-[13px] text-slate-200 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

// ── Loading / error ───────────────────────────────────────────────────────────

export function QueryError({ message, onRetry, title = 'Could not load this data' }: { message: string; onRetry?: () => void; title?: string }) {
  return (
    <Alert
      tone="danger"
      title={title}
      action={
        onRetry ? (
          <button type="button" onClick={onRetry} className="btn-outline btn-sm">
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Try again
          </button>
        ) : undefined
      }
    >
      {message}
    </Alert>
  )
}

export function SkeletonRows({ count = 5, className = 'h-16' }: { count?: number; className?: string }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`shimmer rounded-xl ${className}`} />
      ))}
    </div>
  )
}

// ── Checkbox with a 40px hit area ─────────────────────────────────────────────

export function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  indeterminate?: boolean
  onChange: (checked: boolean) => void
  /** Screen-reader label, e.g. "Select Nasir Uddin". */
  label: string
  disabled?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  return (
    <label className="inline-flex w-10 h-10 -m-2 items-center justify-center cursor-pointer flex-shrink-0">
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={e => onChange(e.target.checked)}
        className="w-4 h-4 rounded accent-indigo-500 cursor-pointer disabled:cursor-not-allowed"
      />
      <span className="sr-only">{label}</span>
    </label>
  )
}

// ── Status dot line (system checks) ───────────────────────────────────────────

export function CheckRow({
  ok,
  warn = false,
  label,
  detail,
}: {
  ok: boolean
  /** Not ok, but not an outage either (amber instead of red). */
  warn?: boolean
  label: ReactNode
  detail?: ReactNode
}) {
  const tone = ok ? 'bg-indigo-400' : warn ? 'bg-amber-500' : 'bg-red-500'
  const word = ok ? 'OK' : warn ? 'Needs attention' : 'Problem'
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${tone}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-200">
          {label}
          <span className="sr-only">, {word}</span>
        </p>
        {detail && <div className="mt-0.5 text-xs text-slate-400 break-words">{detail}</div>}
      </div>
    </li>
  )
}
