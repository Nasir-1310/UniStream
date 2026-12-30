// frontend/app/not-found.tsx
// 404 for unknown URLs (and notFound() calls). Server component; the Navbar
// still shows the visitor's session.

import type { Metadata } from 'next'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'

export const metadata: Metadata = {
  title: 'পেজ পাওয়া যায়নি',
  description: 'এই পেজটি নেই। UniStream Downloader-এর হোম পেজে যান বা Video ও Photo Download করুন।',
  robots: { index: false, follow: false },
}

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col">
      <Navbar />
      <main id="main" className="container-page flex-1 py-14 sm:py-24">
        <p className="text-sm tabular-nums text-slate-400">
          <span className="sr-only">এরর </span>404
        </p>
        <h1 className="mt-1 text-[1.75rem] font-semibold text-white sm:text-4xl">পেজটি খুঁজে পাওয়া যায়নি</h1>
        <p className="mt-3 max-w-lg text-base leading-relaxed">
          Link-টি হয়তো ভুল লেখা হয়েছে, বা পেজটি সরে গেছে। Password Reset-এর Link 60 মিনিট পর কাজ করে না, তখন{' '}
          <Link href="/forgot-password" className="text-link">
            নতুন Link চেয়ে নিন
          </Link>
          ।
        </p>
        <div className="mt-7 flex flex-wrap gap-2.5">
          <Link href="/" className="btn-primary">
            হোম পেজ
          </Link>
          <Link href="/download" className="btn-secondary">
            Download পেজ
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  )
}
