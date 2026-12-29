'use client'
// components/download/FacebookPicture.tsx
//
// A picture from Facebook's file servers. When its own server can't be
// reached it is tried on the general one, and then an icon takes its place.

import { useState } from 'react'
import { Film, ImageOff } from 'lucide-react'
import { otherAddress } from '@/lib/photos/files'

export interface FacebookPictureProps {
  src: string | null
  alt: string
  className?: string
  /** What stands in for a picture that can't be shown. */
  fallback?: 'photo' | 'video'
  /** Load it straight away, not only when it scrolls into view. */
  eager?: boolean
  onLoad?: () => void
  /** The picture can't be shown: every address was tried. */
  onFail?: () => void
}

/** Give it a `key` when `src` can change. */
export function FacebookPicture({ src, alt, className = '', fallback = 'photo', eager = false, onLoad, onFail }: FacebookPictureProps) {
  const [failures, setFailures] = useState(0)
  const other = src && otherAddress(src)
  const address = failures === 0 ? src : failures === 1 ? other : null

  if (!address) {
    const Icon = fallback === 'video' ? Film : ImageOff
    return (
      <span className={`flex items-center justify-center bg-slate-900 ${className}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
        <Icon className="h-6 w-6 text-slate-600" strokeWidth={1.5} aria-hidden="true" />
      </span>
    )
  }
  return (
    // Facebook has many file servers, so next/image's allow-list doesn't fit.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={address}
      src={address}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onLoad={onLoad}
      onError={() => {
        setFailures(count => count + 1)
        if (failures > 0 || !other) onFail?.()
      }}
    />
  )
}

export default FacebookPicture
