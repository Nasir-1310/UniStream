'use client'
// components/admin/charts.tsx
//
// A column for each of the last 14 days, and downloads by platform, in plain
// HTML/CSS (no chart library). One series each, so no legend: the card title
// names it. Every column is focusable and shows its value on hover and focus;
// today and the busiest day carry direct labels; a visually hidden table
// gives screen readers the full data.

import { useState } from 'react'
import { PlatformIcon } from '@/components/ui'
import { formatCompact, formatNumber } from '@/lib/format'

// Dates arrive as local calendar days ("2026-10-06"); format them as UTC so
// the browser's own timezone can't shift them by a day.
const dayLong = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const dayShort = new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: 'UTC' })
const monthShort = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })

function asDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`)
}

// Newer ICU data abbreviates September as "Sept"; keep three letters like lib/format.
const longDay = (date: Date) => dayLong.format(date).replace('Sept', 'Sep')
const shortMonth = (date: Date) => monthShort.format(date).replace('Sept', 'Sep')

/** Round the axis maximum up to a clean, even number (so the midline is a whole number). */
function niceMax(max: number): number {
  if (max <= 4) return 4
  const magnitude = Math.pow(10, Math.floor(Math.log10(max)))
  for (const step of [1, 2, 4, 6, 8, 10]) {
    const candidate = step * magnitude
    if (candidate >= max && candidate % 2 === 0) return candidate
  }
  return 10 * magnitude
}

export interface DailyChartProps {
  /** Oldest first; the last one is today. */
  days: { date: string; value: number }[]
  /** What the columns count, for the hidden table: "Downloads". */
  measure: string
  /** A value in words: "12 downloads", "৳30". */
  format: (value: number) => string
}

export function DailyChart({ days, measure, format }: DailyChartProps) {
  const [active, setActive] = useState<number | null>(null)
  if (!days.length) return null

  const values = days.map(day => day.value)
  const max = Math.max(0, ...values)
  const top = niceMax(max)
  const total = values.reduce((sum, n) => sum + n, 0)
  const todayIndex = days.length - 1
  const peakIndex = max > 0 ? values.lastIndexOf(max) : -1

  // Last 7 days against the 7 before them.
  const recent = values.slice(-7).reduce((a, b) => a + b, 0)
  const previous = values.slice(-14, -7).reduce((a, b) => a + b, 0)
  const change = previous > 0 ? Math.round(((recent - previous) / previous) * 100) : null
  const leave = (index: number) => setActive(current => (current === index ? null : current))

  return (
    <div>
      <p className="mb-5 text-sm text-slate-400">
        <span className="text-lg font-semibold text-white">{format(total)}</span> in 14 days
        {change !== null && (
          <>
            {' · '}
            <span className="text-slate-200">
              {change >= 0 ? '+' : '−'}
              {Math.abs(change)}%
            </span>{' '}
            this week against last week
          </>
        )}
      </p>

      <div className="relative h-44 pl-9" aria-hidden="true">
        {/* Gridlines and their figures: top, middle, baseline. */}
        {[top, top / 2, 0].map(tick => (
          <div
            key={tick}
            className={`absolute left-9 right-0 border-t ${tick === 0 ? 'border-slate-700' : 'border-line'}`}
            style={{ bottom: `${(tick / top) * 100}%` }}
          >
            <span className="absolute -left-9 w-7 -translate-y-1/2 text-right text-[11px] tabular-nums text-slate-400">
              {formatCompact(tick)}
            </span>
          </div>
        ))}

        <div className="absolute inset-y-0 left-9 right-0 flex items-stretch">
          {days.map((day, index) => {
            const height = (day.value / top) * 100
            const labelled = (index === todayIndex || index === peakIndex) && day.value > 0 && active !== index
            return (
              <div key={day.date} className="relative flex flex-1 items-end justify-center">
                {labelled && (
                  <span
                    className="absolute left-1/2 z-[1] mb-1 -translate-x-1/2 bg-panel px-0.5 text-[11px] font-medium leading-none tabular-nums text-slate-200"
                    style={{ bottom: `${height}%` }}
                  >
                    {formatCompact(day.value)}
                  </span>
                )}
                <span
                  className={`w-[62%] max-w-[24px] rounded-t-[4px] transition-colors ${active === index ? 'bg-indigo-200' : 'bg-indigo-400'}`}
                  style={{ height: `${height}%`, minHeight: day.value > 0 ? 2 : 0 }}
                />
              </div>
            )
          })}
        </div>

        {active !== null && days[active] && (
          <div
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-xl border border-line bg-raised px-3 py-2 shadow-pop"
            style={{
              left: `calc(2.25rem + (100% - 2.25rem) * ${(active + 0.5) / days.length})`,
              bottom: `calc(${(days[active].value / top) * 100}% + 10px)`,
              transform: `translateX(${active < 2 ? '-20%' : active > days.length - 3 ? '-80%' : '-50%'})`,
            }}
          >
            <p className="text-sm font-semibold tabular-nums text-white">{format(days[active].value)}</p>
            <p className="text-xs text-slate-400">
              {longDay(asDate(days[active].date))}
              {active === todayIndex ? ', today' : ''}
            </p>
          </div>
        )}
      </div>

      {/* What the pointer and the keyboard hit: full-height columns, larger than the bars. */}
      <div className="relative -mt-44 ml-9 flex h-44">
        {days.map((day, index) => (
          <button
            key={day.date}
            type="button"
            className="h-full flex-1"
            aria-label={`${longDay(asDate(day.date))}${index === todayIndex ? ' (today)' : ''}: ${format(day.value)}`}
            onPointerEnter={() => setActive(index)}
            onPointerLeave={() => leave(index)}
            onFocus={() => setActive(index)}
            onBlur={() => leave(index)}
            onClick={() => setActive(index)}
          />
        ))}
      </div>

      {/* Day of the month; with the month's name on the first day and where the month changes. */}
      <div className="ml-9 mt-2 flex text-[11px] tabular-nums text-slate-400" aria-hidden="true">
        {days.map((day, index) => {
          const date = asDate(day.date)
          const newMonth = index === 0 || date.getUTCDate() === 1
          const isToday = index === todayIndex
          // On narrow screens label every other day (counting back from today).
          const sparse = (todayIndex - index) % 2 === 1
          return (
            <span
              key={day.date}
              className={`flex-1 whitespace-nowrap text-center ${sparse ? 'max-sm:invisible' : ''} ${isToday ? 'font-medium text-white' : ''}`}
            >
              {isToday ? 'Today' : newMonth ? `${dayShort.format(date)} ${shortMonth(date)}` : dayShort.format(date)}
            </span>
          )
        })}
      </div>

      {/* The box, not the table, is hidden: a table can't be made smaller than its text. */}
      <div className="sr-only">
        <table>
          <caption>{measure} per day, last 14 days</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">{measure}</th>
            </tr>
          </thead>
          <tbody>
            {days.map(day => (
              <tr key={day.date}>
                <th scope="row">{longDay(asDate(day.date))}</th>
                <td>{day.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const PLATFORM_ORDER = ['YouTube', 'Facebook', 'Instagram']

/** Horizontal bars: downloads per platform over the last 30 days. */
export function PlatformSplit({ platforms }: { platforms: Record<string, number> }) {
  const entries = Object.entries(platforms).sort(([a, x], [b, y]) => {
    const ia = PLATFORM_ORDER.indexOf(a)
    const ib = PLATFORM_ORDER.indexOf(b)
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    return y - x
  })
  const total = entries.reduce((sum, [, n]) => sum + n, 0)

  if (total === 0) return <p className="text-sm text-slate-400">No downloads in the last 30 days yet.</p>
  return (
    <ul className="space-y-4">
      {entries.map(([name, count]) => (
        <li key={name}>
          <div className="flex items-center gap-2 text-sm">
            <PlatformIcon platform={name} className="h-4 w-4" />
            <span className="text-slate-200">{name}</span>
            <span className="ml-auto font-medium tabular-nums text-white">{formatNumber(count)}</span>
            <span className="w-10 text-right tabular-nums text-slate-400">{Math.round((count / total) * 100)}%</span>
          </div>
          <div className="mt-1.5 h-1.5 bg-slate-900" aria-hidden="true">
            <div className="h-full rounded-r-[3px] bg-indigo-400" style={{ width: `${Math.max(count > 0 ? 1 : 0, (count / total) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
