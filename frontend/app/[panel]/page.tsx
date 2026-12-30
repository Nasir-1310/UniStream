// frontend/app/[panel]/page.tsx
//
// The admin panel, at the address in ADMIN_PATH (read at build time; "admin"
// when it is not set). Every other address here is a 404. Keep the address out
// of links, robots.txt and client code: only the server knows it. The password
// is what protects the panel; the address just keeps it out of sight.
import type { Metadata } from 'next'
import AdminApp from '@/components/admin/AdminApp'

export const dynamicParams = false

export function generateStaticParams() {
  const path = (process.env.ADMIN_PATH || '').trim().replace(/^\/+|\/+$/g, '')
  if (path && !/^[a-z0-9-]+$/i.test(path)) {
    throw new Error('ADMIN_PATH may only contain letters, digits and hyphens.')
  }
  return [{ panel: path || 'admin' }]
}

export const metadata: Metadata = {
  title: 'Admin',
  description: '',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function AdminPage() {
  return (
    <>
      {/* English with smaller text, before the first paint (AdminApp covers in-app navigation). */}
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.dataset.theme='admin'" }} />
      <AdminApp />
    </>
  )
}
