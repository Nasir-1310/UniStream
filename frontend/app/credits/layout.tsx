// frontend/app/credits/layout.tsx
// Tab title for the client-rendered credits page; private, so not indexed.
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Credits ও Recharge',
  description: 'আপনার Credit, bKash-এ Recharge এবং ব্যবহারের বিবরণ।',
  robots: { index: false, follow: false },
}

export default function CreditsLayout({ children }: { children: React.ReactNode }) {
  return children
}
