// frontend/app/layout.tsx
import type { Metadata, Viewport } from 'next'
import { ToastProvider } from '@/components/ui/Toast'
import { ConfirmProvider } from '@/components/ui/ConfirmDialog'
import PwaSetup from '@/components/PwaSetup'
import { OWNERS } from '@/lib/contact'
import { SITE_URL } from '@/lib/site'
import './globals.css'

const SITE_NAME = 'UniStream Downloader'

// Shared by every page that doesn't set its own; also the landing page's
// metadata (it's a client component, so it can't export any).
const description =
  'YouTube, Facebook ও Instagram-এর পাবলিক ভিডিও 4K পর্যন্ত বা MP3 হিসেবে, আর Facebook পোস্টের সব ছবি ZIP বা PDF হিসেবে ডাউনলোড করুন। নতুন অ্যাকাউন্টে ফ্রি ক্রেডিট।'
const shareDescription = 'YouTube, Facebook ও Instagram-এর ভিডিও আর Facebook পোস্টের ছবি ডাউনলোড করুন। নতুন অ্যাকাউন্টে ফ্রি ক্রেডিট।'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME}: YouTube, Facebook ও Instagram ভিডিও, আর Facebook ছবি ডাউনলোড`,
    template: `%s · ${SITE_NAME}`,
  },
  description,
  applicationName: SITE_NAME,
  authors: OWNERS.map(({ name }) => ({ name })),
  creator: OWNERS.map(({ name }) => name).join(', '),
  keywords: ['video downloader', 'YouTube downloader', 'Facebook video', 'Facebook photo downloader', 'Instagram reels', 'MP3', 'students', 'Bangladesh'],
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  // iPhone "Add to Home Screen": open full screen, short name under the icon.
  appleWebApp: {
    capable: true,
    title: 'UniStream',
    statusBarStyle: 'default',
  },
  openGraph: {
    title: SITE_NAME,
    description: shareDescription,
    type: 'website',
    url: '/',
    siteName: SITE_NAME,
    locale: 'bn_BD',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: SITE_NAME }],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_NAME,
    description: shareDescription,
    images: ['/og-image.png'],
  },
  formatDetection: {
    // Stop iOS turning phone numbers in the admin panel into call links.
    telephone: false,
  },
}

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    // The public site (data-theme="site") is in Bangla; the admin panel is in
    // English with smaller text. The inline script picks one before the first
    // paint, so /admin doesn't jump.
    // It also keeps the browser's "install app" event, which can fire before
    // React loads (lib/pwa.ts uses it for the install buttons).
    <html lang="bn" data-theme="site" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "document.documentElement.dataset.theme=location.pathname.indexOf('/admin')===0?'admin':'site';" +
              "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installPrompt=e})",
          }}
        />
        {/* Preconnect for Google Fonts */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin=""
        />
        {/*
          IBM Plex Sans for Latin letters and digits, Noto Sans Bengali for
          Bangla, everywhere.
        */}
        {/* App Router root layout is the document-level font declaration. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Noto+Sans+Bengali:wght@400..700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased min-h-svh">
        {/* Pages render <main id="main">; keyboard users can jump past the navbar. */}
        <a href="#main" className="skip-link">
          মূল অংশে যান
        </a>
        <ToastProvider>
          <ConfirmProvider>{children}</ConfirmProvider>
        </ToastProvider>
        <PwaSetup />
      </body>
    </html>
  )
}
