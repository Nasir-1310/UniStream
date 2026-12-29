// frontend/app/credits/layout.tsx
// Tab title for the client-rendered credits page; private, so not indexed.
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'ক্রেডিট ও টপ-আপ',
  description: 'আপনার ক্রেডিট, বিকাশে টপ-আপ আর খরচের হিসাব।',
  robots: { index: false, follow: false },
}

export default function CreditsLayout({ children }: { children: React.ReactNode }) {
  return children
}
