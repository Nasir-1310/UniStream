'use client'
// components/ShareSite.tsx
//
// "Share": share the site's link with friends in one tap. The dialog
// offers WhatsApp, Messenger (phones), Facebook and Copy link, plus the
// phone's own share sheet where there is one. Used in the footer of every
// page and, after a finished download, as a small prompt on the download page.

import { useState, useSyncExternalStore } from 'react'
import { Copy, Facebook, MessageCircle, Share2, X } from 'lucide-react'
import { Modal, useToast } from '@/components/ui'
import { WhatsAppIcon } from '@/components/ContactCard'

const noopSubscribe = () => () => {}
const readOrigin = () => window.location.origin
const serverOrigin = () => ''

const SHARE_TEXT =
  'YouTube, Facebook ও Instagram-এর Video, MP3 এবং Facebook-এর ছবি সহজেই Download করুন UniStream-এ। নতুন Account-এ Free Credit:'

function isPhone(): boolean {
  return /android|iphone|ipad|ipod/i.test(navigator.userAgent)
}

export function ShareDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const origin = useSyncExternalStore(noopSubscribe, readOrigin, serverOrigin)
  if (!open || !origin) return null

  const url = `${origin}/`
  const message = `${SHARE_TEXT}\n${url}`
  const phone = isPhone()
  const canNativeShare = typeof navigator.share === 'function'

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(message)
      toast.success('Link Copy হয়েছে', { description: 'যেকোনো চ্যাট বা গ্রুপে Paste করে দিন।' })
    } catch {
      toast.info('এই Link-টি Copy করুন', { description: url })
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: 'UniStream Downloader', text: SHARE_TEXT, url })
      onClose()
    } catch {
      // Closed the share sheet: nothing to do.
    }
  }

  const option = 'flex h-[3.25rem] w-full items-center gap-3.5 px-4 text-left text-[15px] text-white transition-colors hover:bg-band'

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="UniStream Share করুন"
      description="UniStream-এর Link বন্ধু ও সহপাঠীদের সাথে Share করুন।"
    >
      <div className="rows">
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className={option}>
          <WhatsAppIcon className="h-5 w-5 text-[#1fa855]" />
          WhatsApp
        </a>
        {phone && (
          <a href={`fb-messenger://share/?link=${encodeURIComponent(url)}`} className={option}>
            <MessageCircle className="h-5 w-5 text-[#0084ff]" aria-hidden="true" />
            Messenger
          </a>
        )}
        <a
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={option}
        >
          <Facebook className="h-5 w-5 text-[#1877f2]" aria-hidden="true" />
          Facebook-এ Post করুন
        </a>
        <button type="button" onClick={() => void copyLink()} className={option}>
          <Copy className="h-5 w-5 text-slate-400" aria-hidden="true" />
          Link Copy করুন
        </button>
        {canNativeShare && (
          <button type="button" onClick={() => void nativeShare()} className={option}>
            <Share2 className="h-5 w-5 text-slate-400" aria-hidden="true" />
            অন্য App-এ Share
          </button>
        )}
      </div>
    </Modal>
  )
}

/** "Share" as a footer list item. */
export function ShareListItem({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <li>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={className}>
        Share
      </button>
      <ShareDialog open={open} onClose={() => setOpen(false)} />
    </li>
  )
}

// ── After a download ──────────────────────────────────────────────────────────

const PROMPT_KEY = 'us_share_prompt_hidden_at'
const PROMPT_HIDE_MS = 14 * 24 * 60 * 60 * 1000

function promptHiddenRecently(): boolean {
  try {
    const at = Number(window.localStorage.getItem(PROMPT_KEY))
    return Number.isFinite(at) && at > 0 && Date.now() - at < PROMPT_HIDE_MS
  } catch {
    return false
  }
}

/**
 * Shown once a download has finished: a friendly nudge to share. × (or
 * sharing) hides it for two weeks, so it never nags.
 */
export function SharePrompt({ show }: { show: boolean }) {
  const [open, setOpen] = useState(false)
  const [hidden, setHidden] = useState(() => typeof window !== 'undefined' && promptHiddenRecently())
  if (!show || hidden) return null

  function hide() {
    setHidden(true)
    try {
      window.localStorage.setItem(PROMPT_KEY, String(Date.now()))
    } catch {
      // Private mode: it may come back next visit.
    }
  }

  return (
    <div className="fade-up flex items-center gap-3 rounded-xl border border-line bg-band py-2 pl-4 pr-1.5">
      <p className="min-w-0 flex-1 text-[15px]">UniStream ভালো লাগলে বন্ধুদের সাথে Share করুন।</p>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className="btn-outline flex-shrink-0">
        <Share2 className="h-4 w-4" aria-hidden="true" />
        Share
      </button>
      <button type="button" onClick={hide} aria-label="Share-এর প্রস্তাব লুকান" className="btn-icon">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <ShareDialog
        open={open}
        onClose={() => {
          setOpen(false)
          hide()
        }}
      />
    </div>
  )
}
