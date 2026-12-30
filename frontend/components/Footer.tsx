// components/Footer.tsx
import Link from 'next/link'
import { BrandLockup } from '@/components/Brand'
import { InstallListItem } from '@/components/InstallApp'
import { ShareListItem } from '@/components/ShareSite'

// Evaluated once per page load rather than during render.
const YEAR = new Date().getFullYear()

const linkClass = 'inline-flex min-h-10 items-center text-sm text-slate-300 hover:text-white hover:underline underline-offset-4'

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-line bg-band">
      <div className="container-page py-8 sm:py-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between sm:gap-10">
          <Link href="/" className="inline-flex min-h-10 items-center self-start rounded-lg" aria-label="UniStream Downloader Home">
            <BrandLockup size="sm" />
          </Link>
          <nav aria-label="ফুটার">
            <ul className="flex flex-wrap gap-x-6 sm:justify-end">
              <li>
                <Link href="/#price" className={linkClass}>
                  Pricing
                </Link>
              </li>
              <li>
                <Link href="/#faq" className={linkClass}>
                  FAQ
                </Link>
              </li>
              <li>
                <Link href="/#about" className={linkClass}>
                  Leadership
                </Link>
              </li>
              <li>
                <Link href="/#contact" className={linkClass}>
                  Contact
                </Link>
              </li>
              <li>
                <Link href="/terms" className={linkClass}>
                  Terms
                </Link>
              </li>
              <li>
                <Link href="/privacy" className={linkClass}>
                  Privacy
                </Link>
              </li>
              <InstallListItem className={linkClass} />
              <ShareListItem className={linkClass} />
            </ul>
          </nav>
        </div>
        <p className="mt-6 max-w-3xl text-[13px] leading-relaxed text-slate-400">
          © <span suppressHydrationWarning>{YEAR}</span> UniStream Downloader. All rights reserved. শুধু ব্যক্তিগত ব্যবহারের জন্য; Content ব্যবহারের
          দায়িত্ব ব্যবহারকারীর।
        </p>
      </div>
    </footer>
  )
}
