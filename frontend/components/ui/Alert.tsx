// components/ui/Alert.tsx
import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

export type AlertTone = 'info' | 'success' | 'warning' | 'danger'

const STYLES: Record<AlertTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: 'bg-band border-line', icon: 'text-slate-400', Icon: Info },
  success: { box: 'bg-indigo-950 border-indigo-700', icon: 'text-indigo-400', Icon: CheckCircle2 },
  warning: { box: 'bg-[#fffaf0] border-[#f0dcb4]', icon: 'text-amber-400', Icon: AlertTriangle },
  danger: { box: 'bg-[#fef6f5] border-[#f3cfcb]', icon: 'text-red-400', Icon: AlertCircle },
}

export interface AlertProps {
  tone?: AlertTone
  title?: ReactNode
  children?: ReactNode
  /** Buttons/links shown under the text (wraps on mobile). */
  action?: ReactNode
  /** Shows a close button. */
  onDismiss?: () => void
  /**
   * Announce to screen readers when it appears: "polite" for notices,
   * "assertive" for errors that block the user. Default: assertive for danger.
   */
  live?: 'polite' | 'assertive' | 'off'
  className?: string
}

/** Inline banner for notices, warnings and form errors. */
export function Alert({ tone = 'info', title, children, action, onDismiss, live, className = '' }: AlertProps) {
  const s = STYLES[tone]
  const mode = live ?? (tone === 'danger' ? 'assertive' : 'polite')
  const role = mode === 'assertive' ? 'alert' : mode === 'polite' ? 'status' : undefined
  return (
    <div role={role} className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed ${s.box} ${className}`}>
      <s.Icon className={`w-[18px] h-[18px] mt-[3px] flex-shrink-0 ${s.icon}`} aria-hidden="true" />
      <div className="flex-1 min-w-0 break-words">
        {title && <p className="font-semibold text-white">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : 'text-slate-200'}>{children}</div>}
        {action && <div className="mt-2.5 flex flex-wrap items-center gap-2">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="বন্ধ করুন"
          className="btn-icon -mr-2 -mt-1.5"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

export default Alert
