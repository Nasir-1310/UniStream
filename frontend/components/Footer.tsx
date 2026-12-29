// components/Footer.tsx
import Link from 'next/link'
import { BrandLockup } from '@/components/Brand'
import { InstallListItem } from '@/components/InstallApp'
import { ShareListItem } from '@/components/ShareSite'
import { OWNERS_TEXT } from '@/lib/contact'

// Evaluated once per page load rather than during render.
const YEAR = new Date().getFullYear()

export interface FooterProps {
  /** Show the low-key "Admin" link (landing page only). */
  showAdminLink?: boolean
}

const linkClass = 'inline-flex min-h-10 items-center text-sm text-slate-300 hover:text-white hover:underline underline-offset-4'

export default function Footer({ showAdminLink = false }: FooterProps) {
  return (
    <footer className="mt-auto border-t border-line bg-band">
      <div className="container-page py-8 sm:py-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between sm:gap-10">
          <Link href="/" className="inline-flex min-h-10 items-center self-start rounded-lg" aria-label="UniStream Downloader হোম">
            <BrandLockup size="sm" />
          </Link>
          <nav aria-label="ফুটার">
            <ul className="flex flex-wrap gap-x-6 sm:justify-end">
              <li>
                <Link href="/#price" className={linkClass}>
                  দাম
                </Link>
              </li>
              <li>
                <Link href="/#faq" className={linkClass}>
                  প্রশ্নোত্তর
                </Link>
              </li>
              <li>
                <Link href="/#about" className={linkClass}>
                  আমরা কারা
                </Link>
              </li>
              <li>
                <Link href="/#contact" className={linkClass}>
                  যোগাযোগ
                </Link>
              </li>
              <li>
                <Link href="/terms" className={linkClass}>
                  শর্তাবলি
                </Link>
              </li>
              <li>
                <Link href="/privacy" className={linkClass}>
                  প্রাইভেসি
                </Link>
              </li>
              <InstallListItem className={linkClass} />
              <ShareListItem className={linkClass} />
              {showAdminLink && (
                <li>
                  <Link href="/admin" className={linkClass}>
                    Admin
                  </Link>
                </li>
              )}
            </ul>
          </nav>
        </div>
        <p className="mt-6 max-w-3xl text-[13px] leading-relaxed text-slate-400">
          © <span suppressHydrationWarning>{YEAR}</span> {OWNERS_TEXT}। ব্যক্তিগত ব্যবহারের জন্য। কী ডাউনলোড
          করবেন আর কীভাবে ব্যবহার করবেন, তার দায় ব্যবহারকারীর।
        </p>
      </div>
    </footer>
  )
}
