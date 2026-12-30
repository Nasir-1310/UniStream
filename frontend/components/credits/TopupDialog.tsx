'use client'
// components/credits/TopupDialog.tsx
//
// Opened on the download page when the credits don't suffice: pay without
// losing the link and the qualities on the page behind it.

import { useEffect, useState } from 'react'
import { Alert, Modal, Spinner } from '@/components/ui'
import { apiErrorMessage } from '@/lib/api'
import { creditsBn, getCredits, takaOf, type CreditRules, type Topup } from '@/lib/credits'
import { TopupForm } from './TopupForm'

export interface TopupDialogProps {
  open: boolean
  onClose: () => void
  /** What the download costs; null when opened without one. */
  cost: number | null
  balance: number
}

export function TopupDialog(props: TopupDialogProps) {
  // Mounted anew each time, so it always starts with today's prices and number.
  return props.open ? <OpenDialog {...props} /> : null
}

function OpenDialog({ onClose, cost, balance }: TopupDialogProps) {
  const [rules, setRules] = useState<CreditRules | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<Topup | null>(null)

  useEffect(() => {
    let gone = false
    getCredits()
      .then(data => !gone && setRules(data.rules))
      .catch(err => !gone && setError(apiErrorMessage(err, 'লোড করা যায়নি। আবার চেষ্টা করুন।')))
    return () => {
      gone = true
    }
  }, [])

  const short = cost !== null && cost > balance
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={sent ? 'Payment জমা হয়েছে' : short ? 'পর্যাপ্ত Credit নেই' : 'Recharge'}
      description={
        !sent && short && cost !== null && (
          <>
            এই Download-এর জন্য প্রয়োজন {creditsBn(cost)}
            {rules ? ` (${takaOf(rules, cost)})` : ''}; আপনার Balance {creditsBn(balance)}।
          </>
        )
      }
      footer={
        sent && (
          <button type="button" onClick={onClose} className="btn-primary" data-autofocus>
            OK
          </button>
        )
      }
    >
      {sent ? (
        <p className="text-[15px] leading-relaxed">
          ৳{sent.taka} (TrxID {sent.trx_id}) যাচাইয়ের পর আপনার Account-এ{' '}
          <strong className="font-semibold text-white">{creditsBn(sent.credits)}</strong> যুক্ত হবে। Balance এই পেজেই আপডেট হবে।
        </p>
      ) : error ? (
        <Alert tone="danger">{error}</Alert>
      ) : rules ? (
        <TopupForm rules={rules} onSent={setSent} />
      ) : (
        <div className="flex justify-center py-10 text-slate-400">
          <Spinner size="md" />
        </div>
      )}
    </Modal>
  )
}

export default TopupDialog
