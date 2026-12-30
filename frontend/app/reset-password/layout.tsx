// frontend/app/reset-password/layout.tsx
// Tab title for the client-rendered page. The URL carries a one-time reset
// token, so never send it as a Referer and keep the page out of search results.
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'নতুন Password সেট করুন',
  description: 'আপনার UniStream Downloader Account-এর নতুন Password দিয়ে Sign in করুন।',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default function ResetPasswordLayout({ children }: { children: React.ReactNode }) {
  return children
}
