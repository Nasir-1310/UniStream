// frontend/app/account/layout.tsx
// Tab title for the client-rendered account page; private, so not indexed.
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Account',
  description: 'আপনার UniStream Downloader তথ্য, আজকের Download এবং Password।',
  robots: { index: false, follow: false },
}

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return children
}
