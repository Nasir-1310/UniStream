// components/home/Founders.tsx
//
// Who made the site and runs it. The names are in lib/contact.ts.

import { Phone } from 'lucide-react'
import { WhatsAppIcon } from '@/components/ContactCard'
import { INSTITUTE, OWNERS, callLink, whatsappLink } from '@/lib/contact'

const numberClass = 'inline-flex min-h-11 items-center gap-2 font-medium text-white hover:underline underline-offset-4'

export function FoundersSection() {
  return (
    <section id="about" aria-labelledby="about-title" className="scroll-mt-16 border-t border-line">
      <div className="container-page section-y lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
        <h2 id="about-title" className="section-title">
          প্রতিষ্ঠাতা ও মালিক
        </h2>
        <div className="mt-3 lg:mt-1">
          <p className="max-w-xl text-base leading-relaxed">UniStream আমরা দুজন মিলে বানিয়েছি, চালাইও আমরাই।</p>
          <ul className="mt-6 grid gap-x-10 sm:grid-cols-2">
            {OWNERS.map(({ name, phone }) => (
              <li key={name} className="border-t border-line py-4 sm:pb-0">
                <p className="text-lg font-semibold text-white">{name}</p>
                <p className="mt-1 text-[15px] leading-relaxed text-slate-400">{INSTITUTE}</p>
                {phone && (
                  <p className="mt-1.5 flex flex-wrap gap-x-6 text-[15px]">
                    <a href={callLink(phone)} className={numberClass} aria-label={`${name}-কে কল করুন: ${phone}`}>
                      <Phone className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      {phone}
                    </a>
                    <a href={whatsappLink(phone)} target="_blank" rel="noopener noreferrer" className={numberClass} aria-label={`${name}-কে WhatsApp-এ লিখুন: ${phone}`}>
                      <WhatsAppIcon className="h-[18px] w-[18px] text-[#1fa855]" />
                      WhatsApp
                    </a>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
