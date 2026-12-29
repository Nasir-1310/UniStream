'use client'
// components/home/Faq.tsx: the questions people ask before and after signing up.

import type { ReactNode } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { CONTACT, CONTACT_MAILTO } from '@/lib/contact'
import { creditsBn, takaOf, type CreditRules } from '@/lib/credits'
import { useEmailOn } from '@/lib/server'
import type { AuthTab } from './AuthCard'

export function FaqSection({ rules, onOpenAuth }: { rules: CreditRules; onOpenAuth: (tab: AuthTab) => void }) {
  const emailOn = useEmailOn()
  const smallest = rules.credits_per_taka * rules.min_topup_taka

  const creditQuestions: { id: string; q: string; a: ReactNode }[] = [
    {
      id: 'faq-credits',
      q: 'ক্রেডিট কীভাবে কাটে?',
      a: (
        <>
          ডাউনলোড শেষ হলে। প্রতি {rules.video_minutes} মিনিট ভিডিওতে {creditsBn(rules.video_credits)}, আর প্রতি{' '}
          {rules.photo_pages}টি ছবি বা PDF পেজে {creditsBn(rules.photo_credits)}। বাতিল বা ব্যর্থ ডাউনলোডে কিছু কাটে না।
          শুরু করার আগেই কত লাগবে পেজে দেখা যায়। যেমন এক ঘণ্টার লেকচারে{' '}
          {creditsBn(Math.ceil(60 / rules.video_minutes) * rules.video_credits)} (
          {takaOf(rules, Math.ceil(60 / rules.video_minutes) * rules.video_credits)})।
        </>
      ),
    },
    {
      id: 'faq-topup',
      q: 'ক্রেডিট শেষ হলে কী করব?',
      a: (
        <>
          সাইন ইন করে <strong className="font-medium text-white">ক্রেডিট</strong> পেজে যান। সেখানে দেওয়া বিকাশ নম্বরে Send
          Money করুন (সর্বনিম্ন {takaOf(rules, smallest)}), তারপর TrxID লিখে জমা দিন। অ্যাডমিন মিলিয়ে দেখে ক্রেডিট যোগ
          করে দেন।
        </>
      ),
    },
  ]

  const faqs: { id: string; q: string; a: ReactNode }[] = [
    {
      id: 'faq-approval',
      q: 'অ্যাকাউন্ট খুললে কখন ব্যবহার করতে পারব?',
      a: (
        <>
          <button type="button" onClick={() => onOpenAuth('request')} className="text-link">
            নতুন অ্যাকাউন্টের
          </button>{' '}
          অনুরোধ অ্যাডমিন নিজে দেখে অনুমোদন দেন।{' '}
          {emailOn
            ? 'অনুমোদন হলে ইমেইলে একটি অস্থায়ী পাসওয়ার্ড যাবে; ইমেইল না দিলে WhatsApp-এ। ইমেইল না পেলে Spam ফোল্ডার দেখুন।'
            : 'অনুমোদন হলে WhatsApp-এ একটি অস্থায়ী পাসওয়ার্ড যাবে, তাই নম্বরটিতে WhatsApp চালু রাখুন।'}
        </>
      ),
    },
    ...(rules.enabled ? creditQuestions : []),
    {
      id: 'faq-app',
      q: 'ফোনে অ্যাপ হিসেবে কীভাবে ইনস্টল করব?',
      a: (
        <>
          ওপরের <strong className="font-medium text-white">অ্যাপ ইনস্টল</strong> বাটন চাপুন, ফোন জিজ্ঞেস করলে Install চাপুন।
          Play Store লাগে না। iPhone-এ Apple এই সুবিধা দেয় না, তাই Safari-র Share বাটন থেকে “Add to Home Screen” চাপতে হয়।
        </>
      ),
    },
    {
      id: 'faq-quality',
      q: 'কোন কোন কোয়ালিটি পাওয়া যায়?',
      a: (
        <>
          আসল ভিডিওতে যা আছে তার সব, সর্বোচ্চ 4K পর্যন্ত, আর শুধু অডিও MP3 হিসেবে। Facebook-এর ছবি আসে সবচেয়ে বড় সাইজে:
          আলাদা ফাইল, একটি ZIP বা একটি PDF।
        </>
      ),
    },
    {
      id: 'faq-forgot',
      q: 'পাসওয়ার্ড ভুলে গেলে?',
      a: (
        <>
          {emailOn ? (
            <>
              <Link href="/forgot-password" className="text-link">
                পাসওয়ার্ড ভুলে গেছেন?
              </Link>{' '}
              পেজে ইমেইল দিন, 60 মিনিটের একটি রিসেট লিংক যাবে। অ্যাকাউন্টে ইমেইল না থাকলে WhatsApp-এ লিখুন:{' '}
            </>
          ) : (
            'WhatsApp-এ আপনার মোবাইল নম্বর জানান, নতুন পাসওয়ার্ড পাঠিয়ে দেব: '
          )}
          <a href={CONTACT.whatsappLink} target="_blank" rel="noopener noreferrer" className="text-link whitespace-nowrap">
            {CONTACT.whatsapp}
          </a>
          ।
        </>
      ),
    },
    {
      id: 'faq-use',
      q: 'কী ডাউনলোড করা যাবে, কী যাবে না?',
      a: (
        <>
          ব্যক্তিগত ব্যবহারের জন্য যেকোনো পাবলিক ভিডিও বা ছবি। আমরা কনটেন্ট যাচাই করি না, তাই কী নামাবেন আর কীভাবে ব্যবহার
          করবেন তার দায় আপনার। বিস্তারিত{' '}
          <Link href="/terms" className="text-link">
            ব্যবহারের শর্তাবলিতে
          </Link>
          ।
        </>
      ),
    },
    {
      id: 'faq-data',
      q: 'আমার তথ্য কোথায় যায়?',
      a: (
        <>
          কোথাও না। নাম, ইমেইল, মোবাইল নম্বর আর ডাউনলোডের তালিকা শুধু অ্যাকাউন্ট চালানোর জন্য রাখা হয়; বিক্রি করা হয় না,
          বিজ্ঞাপনের ইমেইলও পাঠানো হয় না। দেখুন{' '}
          <Link href="/privacy" className="text-link">
            প্রাইভেসি পলিসি
          </Link>
          ।
        </>
      ),
    },
  ]

  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 border-t border-line">
      <div className="container-page section-y lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
        <div>
          <h2 id="faq-title" className="section-title">
            প্রশ্নোত্তর
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-400">
            উত্তর না পেলে{' '}
            <a href={CONTACT_MAILTO} className="text-link">
              ইমেইল করুন
            </a>
            ।
          </p>
        </div>
        <div className="mt-7 border-b border-line lg:mt-0">
          {faqs.map(item => (
            <details key={item.id} id={item.id} className="group scroll-mt-20 border-t border-line">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-base font-medium text-white hover:text-indigo-300 [&::-webkit-details-marker]:hidden">
                {item.q}
                <Plus className="h-5 w-5 flex-shrink-0 text-slate-500 transition-transform group-open:rotate-45" aria-hidden="true" />
              </summary>
              <div className="max-w-2xl pb-5 text-[15px] leading-relaxed">{item.a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
