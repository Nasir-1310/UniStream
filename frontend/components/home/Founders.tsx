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
          Leadership
        </h2>
        <div className="mt-3 lg:mt-1">
          <p className="max-w-xl text-base leading-relaxed">
            UniStream একটি স্বাধীন উদ্যোগ। প্রতিষ্ঠা ও পরিচালনায় আছেন University of Dhaka-এর দুজন শিক্ষার্থী।
          </p>
          <ul className="mt-6 grid gap-x-10 sm:grid-cols-2">
            {OWNERS.map(({ name, role, whatsapp, phone }) => (
              <li key={name} className="border-t border-line py-4 sm:pb-0">
                <p className="text-lg font-semibold text-white">{name}</p>
                <p className="mt-0.5 text-[15px] font-medium text-indigo-400">{role}</p>
                <p className="mt-1.5 text-[15px] leading-relaxed text-slate-400">{INSTITUTE}</p>
                <p className="mt-1.5 flex flex-wrap gap-x-6 text-[15px]">
                  <a href={whatsappLink(whatsapp)} target="_blank" rel="noopener noreferrer" className={numberClass} aria-label={`${name}, WhatsApp: ${whatsapp}`}>
                    <WhatsAppIcon className="h-[18px] w-[18px] text-[#1fa855]" />
                    {whatsapp}
                  </a>
                  {phone && (
                    <a href={callLink(phone)} className={numberClass} aria-label={`${name}, Phone: ${phone}`}>
                      <Phone className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      Call
                    </a>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
