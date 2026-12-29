// components/ContactCard.tsx
//
// "Contact & help": how to reach us on WhatsApp, by phone or by email. On the home
// page, right above the footer.

import { Fragment } from 'react'
import { Mail, Phone } from 'lucide-react'
import { CONTACT, CONTACT_MAILTO, OWNERS, callLink, whatsappLink } from '@/lib/contact'

/** WhatsApp's mark (lucide has no brand icon for it). */
export function WhatsAppIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.22 8.22 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.25 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.17.24-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.13-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  )
}

export function ContactSection() {
  return (
    <section aria-labelledby="contact-title" id="contact" className="scroll-mt-16 border-t border-line">
      <div className="container-page section-y lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
        <h2 id="contact-title" className="section-title">
          যোগাযোগ
        </h2>
        <div className="mt-3 lg:mt-1">
          <p className="max-w-xl text-base leading-relaxed">
            অ্যাকাউন্ট, পেমেন্ট বা ডাউনলোড নিয়ে সমস্যা হলে লিখুন বা কল করুন, আমরা নিজেরাই উত্তর দিই।
          </p>
          <div className="mt-5 grid max-w-2xl gap-2.5 sm:grid-cols-2">
            <a href={CONTACT.whatsappLink} target="_blank" rel="noopener noreferrer" className="btn-secondary" aria-label={`WhatsApp-এ মেসেজ দিন: ${CONTACT.whatsapp}`}>
              <WhatsAppIcon className="h-5 w-5 text-[#1fa855]" />
              {CONTACT.whatsapp}
            </a>
            {OWNERS.map(({ phone }) =>
              phone ? (
                <Fragment key={phone}>
                  <a href={whatsappLink(phone)} target="_blank" rel="noopener noreferrer" className="btn-secondary" aria-label={`WhatsApp-এ মেসেজ দিন: ${phone}`}>
                    <WhatsAppIcon className="h-5 w-5 text-[#1fa855]" />
                    {phone}
                  </a>
                  <a href={callLink(phone)} className="btn-secondary">
                    <Phone className="h-4 w-4 flex-shrink-0 text-slate-400" aria-hidden="true" />
                    কল করুন: {phone}
                  </a>
                </Fragment>
              ) : null,
            )}
            <a href={CONTACT_MAILTO} className="btn-secondary max-sm:px-3" aria-label={`ইমেইল পাঠান: ${CONTACT.email}`}>
              <Mail className="h-4 w-4 flex-shrink-0 text-slate-400" aria-hidden="true" />
              <span className="[overflow-wrap:anywhere]">{CONTACT.email}</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}

export default ContactSection
