// frontend/lib/contact.ts
//
// Who runs the site and how to reach them: the home page's founders and
// contact sections, the footer and the legal pages. Change it here and they
// all update.

export interface Owner {
  name: string
  /** Their role, in English as on a business card. */
  role: string
  /** As people dial it in Bangladesh. */
  whatsapp: string
  /** The number for calls, when they take calls. */
  phone?: string
}

/** Founders and owners, in the order they are shown. */
export const OWNERS: readonly Owner[] = [
  { name: 'Md Nasir Uddin', role: 'Founder & CEO', whatsapp: '01580-902180' },
  { name: 'Md Mostafizur Rahaman', role: 'Co-Founder', whatsapp: '01517-809545', phone: '01517-809545' },
]

/** "A ও B", for running text. */
export const OWNERS_TEXT = OWNERS.map(owner => owner.name).join(' ও ')

/** 01517-809545 → 8801517809545 */
const international = (phone: string) => `88${phone.replace(/\D/g, '')}`

/** Opens the phone's dialler. */
export const callLink = (phone: string) => `tel:+${international(phone)}`

/** Opens a WhatsApp chat (wa.me wants the number without + or spaces). */
export const whatsappLink = (phone: string) => `https://wa.me/${international(phone)}`

/** Where both of them study. */
export const INSTITUTE = 'Institute of Information Technology (IIT), University of Dhaka'

export const CONTACT = {
  /** The site's own WhatsApp number. */
  whatsapp: '01580-902180',
  whatsappLink: whatsappLink('01580-902180'),
  email: 'unistreamdownloader.bd@gmail.com',
} as const

/** "01580-902180 বা 01517-809545": every number that answers on WhatsApp. */
export const WHATSAPP_NUMBERS = OWNERS.map(owner => owner.whatsapp).join(' বা ')

export const CONTACT_MAILTO = `mailto:${CONTACT.email}?subject=${encodeURIComponent('UniStream Downloader: Support')}`
