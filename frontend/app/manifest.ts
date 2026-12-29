// frontend/app/manifest.ts
//
// The installable app (/manifest.webmanifest; Next adds the <link> itself).
// `id` is what a browser recognises an installed app by: never change it.

import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

const SHORTCUT_ICONS = [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }]
const SCREENSHOT_LABEL = 'ভিডিওর সব কোয়ালিটি এক তালিকায়'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'UniStream Downloader',
    short_name: 'UniStream',
    description:
      'YouTube, Facebook ও Instagram-এর ভিডিও 4K পর্যন্ত বা MP3 হিসেবে, আর Facebook পোস্টের সব ছবি ডাউনলোড করুন।',
    lang: 'bn',
    dir: 'ltr',
    start_url: '/download',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    categories: ['utilities', 'productivity', 'education'],
    // Lets Chrome tell the site that its app is already installed (lib/pwa.ts).
    related_applications: [{ platform: 'webapp', url: `${SITE_URL}/manifest.webmanifest` }],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    screenshots: [
      { src: '/screens/download-phone.webp', sizes: '780x1400', type: 'image/webp', form_factor: 'narrow', label: SCREENSHOT_LABEL },
      { src: '/screens/download-wide.webp', sizes: '2160x1290', type: 'image/webp', form_factor: 'wide', label: SCREENSHOT_LABEL },
    ],
    shortcuts: [
      { name: 'ভিডিও ও ছবি ডাউনলোড', short_name: 'ডাউনলোড', url: '/download', icons: SHORTCUT_ICONS },
      { name: 'ক্রেডিট কিনুন', short_name: 'ক্রেডিট', url: '/credits', icons: SHORTCUT_ICONS },
      { name: 'আমার অ্যাকাউন্ট', short_name: 'অ্যাকাউন্ট', url: '/account', icons: SHORTCUT_ICONS },
    ],
  }
}
