'use client'
// components/ui/PasswordInput.tsx

import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { AlertCircle, Eye, EyeOff } from 'lucide-react'
import { passwordStrength } from '@/lib/validation'
import { isBanglaPage, translateServerText } from '@/lib/serverText'
import { describedBy } from './Field'

export interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Required: wires the label, error and strength text to the input. */
  id: string
  /** Renders a <label>; omit if you render your own (point it at `id`). */
  label?: ReactNode
  /** Element on the label row, e.g. a "Forgot password?" link. */
  labelAside?: ReactNode
  /** Error text under the field (announced to screen readers). */
  error?: string | null
  /** Helper text shown when there is no error. */
  hint?: ReactNode
  /** Show the 4-step strength meter (for new passwords). */
  showStrength?: boolean
  /** Minimum length the strength meter's hint asks for (default: the user rule, 8). */
  strengthMinLength?: number
  /** Extra classes for the <input>. */
  inputClassName?: string
  /** Classes for the outer wrapper. */
  className?: string
}

const BAR_COLORS = ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-indigo-400', 'bg-indigo-400']
const TEXT_COLORS = ['text-red-300', 'text-red-300', 'text-amber-300', 'text-indigo-400', 'text-indigo-400']

/**
 * Password field with a show/hide toggle and an optional strength meter.
 * Works controlled (`value` + `onChange`) or uncontrolled.
 * autoComplete defaults to "new-password" with `showStrength`, else "current-password".
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  {
    id, label, labelAside, error, hint, showStrength = false, strengthMinLength,
    inputClassName = '', className = '', onChange, autoComplete, ...rest
  },
  ref,
) {
  const [visible, setVisible] = useState(false)
  const [innerValue, setInnerValue] = useState(typeof rest.defaultValue === 'string' ? rest.defaultValue : '')
  const value = typeof rest.value === 'string' ? rest.value : innerValue
  const rawStrength = showStrength && value ? passwordStrength(value, strengthMinLength) : null
  // The meter's words follow the page: Bangla on the public site, English in the admin panel.
  const strength =
    rawStrength && isBanglaPage()
      ? { ...rawStrength, label: translateServerText(rawStrength.label), hint: translateServerText(rawStrength.hint) }
      : rawStrength
  const strengthId = `${id}-strength`
  const describedIds = [describedBy(id, error, hint), strength ? strengthId : undefined].filter(Boolean).join(' ') || undefined

  return (
    <div className={className}>
      {(label || labelAside) && (
        <div className="flex items-center justify-between gap-3 mb-1.5">
          {label ? (
            <label htmlFor={id} className="text-sm font-medium text-slate-100">
              {label}
            </label>
          ) : (
            <span />
          )}
          {labelAside}
        </div>
      )}

      <div className="relative">
        <input
          {...rest}
          ref={ref}
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete ?? (showStrength ? 'new-password' : 'current-password')}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedIds}
          onChange={event => {
            setInnerValue(event.target.value)
            onChange?.(event)
          }}
          className={`input-field pr-12 ${error ? 'input-error' : ''} ${inputClassName}`}
        />
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          aria-label={visible ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখান'}
          aria-pressed={visible}
          aria-controls={id}
          disabled={rest.disabled}
          className="absolute inset-y-0 right-0 w-11 flex items-center justify-center rounded-r-lg text-slate-500
                     hover:text-slate-200 disabled:opacity-40 transition-colors"
        >
          {visible ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
        </button>
      </div>

      {strength && (
        <div className="mt-2">
          <div className="flex gap-1" aria-hidden="true">
            {[1, 2, 3, 4].map(step => (
              <span
                key={step}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  strength.score >= step ? BAR_COLORS[strength.score] : 'bg-slate-800'
                }`}
              />
            ))}
          </div>
          <p id={strengthId} aria-live="polite" className="mt-1.5 text-[13px] text-slate-400">
            <span className={`font-semibold ${TEXT_COLORS[strength.score]}`}>{strength.label}</span>
            {strength.hint && !error ? <> · {strength.hint}</> : null}
          </p>
        </div>
      )}

      <div id={`${id}-error`} aria-live="polite" className="empty:hidden">
        {error && (
          <p className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-relaxed text-red-300">
            <AlertCircle className="w-3.5 h-3.5 mt-[3px] flex-shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}
      </div>
      {!error && hint && !strength && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] leading-relaxed text-slate-400">
          {hint}
        </p>
      )}
    </div>
  )
})

export default PasswordInput
