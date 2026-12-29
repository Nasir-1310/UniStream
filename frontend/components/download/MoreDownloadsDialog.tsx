'use client'
// components/download/MoreDownloadsDialog.tsx
//
// With credits off: someone with a daily limit tries to download past it. Today's
// count is used up, and more downloads come with a subscription arranged
// directly with us, so WhatsApp and Gmail are one tap away (with a message
// already written that says who is asking).

import { Mail } from 'lucide-react'
import { Modal } from '@/components/ui'
import { WhatsAppIcon } from '@/components/ContactCard'
import type { PublicUser, Usage } from '@/lib/api'
import { CONTACT } from '@/lib/contact'
import { formatPhone } from '@/lib/format'
import { resetTimeText } from './QuotaLine'

export function MoreDownloadsDialog({
  open,
  onClose,
  user,
  usage,
}: {
  open: boolean
  onClose: () => void
  user: PublicUser
  usage: Usage
}) {
  const turnedOff = usage.limit === 0
  const account = [user.name, user.email || formatPhone(user.phone)].filter(Boolean).join(', ')
  const message =
    `আসসালামু আলাইকুম। আমি UniStream Downloader-এ আরও বেশি ভিডিও ডাউনলোড করতে চাই। ` +
    `সাবস্ক্রিপশনের বিস্তারিত জানাবেন।${account ? `\nআমার অ্যাকাউন্ট: ${account}` : ''}`
  const whatsappHref = `${CONTACT.whatsappLink}?text=${encodeURIComponent(message)}`
  const mailHref =
    `mailto:${CONTACT.email}?subject=${encodeURIComponent('UniStream Downloader: আরও ডাউনলোডের সাবস্ক্রিপশন')}` +
    `&body=${encodeURIComponent(message)}`

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="আরও ভিডিও ডাউনলোড করতে চান?"
      description={
        turnedOff
          ? 'আপনার অ্যাকাউন্টে এখন ডাউনলোড বন্ধ আছে।'
          : `আজকের ডাউনলোডের সীমা শেষ। ফ্রি ডাউনলোড আবার চালু হবে ${resetTimeText(usage)}-এ।`
      }
      footer={
        <button type="button" onClick={onClose} className="btn-secondary">
          বন্ধ করুন
        </button>
      }
    >
      <p className="text-[15px] leading-relaxed">
        আপনার কতগুলো ডাউনলোড দরকার জানান। কথা বলে প্ল্যান ঠিক করে আপনার অ্যাকাউন্টে বাড়তি ডাউনলোড চালু করে দেব।
      </p>
      <div className="mt-4 grid gap-2.5">
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="btn-secondary w-full" data-autofocus>
          <WhatsAppIcon className="h-5 w-5 text-[#1fa855]" />
          WhatsApp: {CONTACT.whatsapp}
        </a>
        <a href={mailHref} className="btn-secondary w-full">
          <Mail className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <span className="break-all">{CONTACT.email}</span>
        </a>
      </div>
    </Modal>
  )
}

export default MoreDownloadsDialog
