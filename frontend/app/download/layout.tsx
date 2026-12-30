// frontend/app/download/layout.tsx
// Tab title for the client-rendered download page; private, so not indexed.
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Video ও Photo Download',
  description: 'YouTube, Facebook বা Instagram-এর Link Paste করুন, Quality নির্বাচন করুন, এবং Video বা শুধু Audio (MP3) Download করুন। Facebook Post-এর ছবিও একসাথে Download করুন।',
  robots: { index: false, follow: false },
}

export default function DownloadLayout({ children }: { children: React.ReactNode }) {
  return children
}
