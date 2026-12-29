// components/LegalPage.tsx
//
// The layout Terms and Privacy share: the short version first, a table of
// contents (beside the text on wide screens, folded on phones), then
// numbered sections.

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'

/** Text styles for the sections. */
export const P = 'mt-3 text-base leading-7'
export const UL = 'mt-3 list-disc space-y-2 pl-5 text-base leading-7 marker:text-slate-600'
export const A = 'text-link'
export const B = 'font-semibold text-white'

export interface LegalSection {
  id: string
  title: string
  body: ReactNode
}

export interface LegalPageProps {
  title: string
  updated: string
  /** The whole page in a few lines. */
  summary: string[]
  sections: LegalSection[]
  /** The other one of the two pages. */
  other: { href: string; label: string }
}

export function LegalPage({ title, updated, summary, sections, other }: LegalPageProps) {
  const contents = (
    <ol className="text-sm">
      {sections.map((section, index) => (
        <li key={section.id}>
          <a href={`#${section.id}`} className="flex min-h-9 items-center gap-2 py-1 text-slate-400 transition-colors hover:text-white">
            <span className="w-5 flex-shrink-0 tabular-nums">{index + 1}.</span>
            {section.title}
          </a>
        </li>
      ))}
    </ol>
  )

  return (
    <div className="flex min-h-svh flex-col">
      <Navbar />
      <main id="main" className="container-page flex-1 py-8 sm:py-14">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-20">
          <article className="min-w-0 max-w-2xl">
            <h1 className="text-[1.75rem] font-semibold text-white sm:text-4xl">{title}</h1>
            <p className="mt-2 text-sm text-slate-400">সর্বশেষ হালনাগাদ: {updated}</p>

            <h2 className="mt-8 text-base font-semibold text-white">সংক্ষেপে</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-base leading-7 marker:text-slate-600">
              {summary.map(line => (
                <li key={line}>{line}</li>
              ))}
            </ul>

            <details className="group mt-7 border-y border-line lg:hidden">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-medium text-white [&::-webkit-details-marker]:hidden">
                এই পেজে যা আছে
                <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <nav aria-label="এই পেজে" className="pb-3">
                {contents}
              </nav>
            </details>

            {sections.map((section, index) => (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="mt-10 scroll-mt-20 sm:mt-12">
                <h2 id={`${section.id}-title`} className="text-lg font-semibold text-white sm:text-xl">
                  {index + 1}. {section.title}
                </h2>
                {section.body}
              </section>
            ))}

            <p className="mt-12 border-t border-line pt-5 text-[15px]">
              আরও দেখুন:{' '}
              <Link href={other.href} className={A}>
                {other.label}
              </Link>{' '}
              ও{' '}
              <Link href="/#faq" className={A}>
                প্রশ্নোত্তর
              </Link>
              ।
            </p>
          </article>

          <aside className="hidden lg:block">
            <nav aria-label="এই পেজে" className="sticky top-24">
              <p className="mb-2 text-sm font-medium text-white">এই পেজে</p>
              {contents}
            </nav>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  )
}

export default LegalPage
