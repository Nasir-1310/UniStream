'use client'
// components/home/Faq.tsx: the questions people ask before and after signing up.

import type { ReactNode } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { CONTACT, CONTACT_MAILTO } from '@/lib/contact'
import { creditsBn, takaOf, videoCost, type CreditRules } from '@/lib/credits'
import { useEmailOn } from '@/lib/server'
import type { AuthTab } from './AuthCard'

export function FaqSection({ rules, onOpenAuth }: { rules: CreditRules; onOpenAuth: (tab: AuthTab) => void }) {
  const emailOn = useEmailOn()
  const smallest = rules.credits_per_taka * rules.min_topup_taka

  const creditQuestions: { id: string; q: string; a: ReactNode }[] = [
    {
      id: 'faq-credits',
      q: 'Credit কীভাবে হিসাব করা হয়?',
      a: (
        <>
          Video-র ক্ষেত্রে প্রতি {rules.video_minutes} মিনিটে {creditsBn(rules.video_credits)} ({takaOf(rules, rules.video_credits)}), দৈর্ঘ্য
          অনুযায়ী আনুপাতিক হারে। ছবির ক্ষেত্রে প্রতি {rules.photo_pages}টিতে {creditsBn(rules.photo_credits)}। যেমন এক ঘণ্টার Video-র জন্য{' '}
          {creditsBn(videoCost(rules, 3600))} ({takaOf(rules, videoCost(rules, 3600))})। Download সম্পূর্ণ হলে তবেই Credit চার্জ করা হয়; বাতিল বা
          অসম্পূর্ণ Download-এ কোনো চার্জ নেই।
        </>
      ),
    },
    {
      id: 'faq-topup',
      q: 'কীভাবে Recharge করব?',
      a: (
        <>
          Sign in করে <strong className="font-medium text-white">Credits</strong> পেজে যান এবং দেওয়া bKash নম্বরে Send Money করুন।{' '}
          {takaOf(rules, smallest)}-এ পাবেন {creditsBn(smallest)}, এটিই সর্বনিম্ন Recharge। এরপর TrxID জমা দিন; যাচাই শেষে Credit আপনার Account-এ
          যুক্ত হবে।
        </>
      ),
    },
  ]

  const faqs: { id: string; q: string; a: ReactNode }[] = [
    {
      id: 'faq-approval',
      q: 'Account কখন সক্রিয় হবে?',
      a: (
        <>
          প্রতিটি{' '}
          <button type="button" onClick={() => onOpenAuth('request')} className="text-link">
            নতুন Account
          </button>{' '}
          আমাদের টিম যাচাই করে অনুমোদন দেয়।{' '}
          {emailOn
            ? 'অনুমোদনের পর Email-এ একটি অস্থায়ী Password পাঠানো হবে; Email না দিলে WhatsApp-এ। Email না পেলে Spam Folder দেখুন।'
            : 'অনুমোদনের পর WhatsApp-এ একটি অস্থায়ী Password পাঠানো হবে, তাই নম্বরটিতে WhatsApp সক্রিয় থাকা প্রয়োজন।'}
        </>
      ),
    },
    ...(rules.enabled ? creditQuestions : []),
    {
      id: 'faq-app',
      q: 'ফোনে App কীভাবে Install করব?',
      a: (
        <>
          <strong className="font-medium text-white">Install App</strong> বাটনে ক্লিক করে Install নিশ্চিত করুন; Play Store-এর প্রয়োজন নেই।
          iPhone-এ Safari-র Share মেনু থেকে “Add to Home Screen” নির্বাচন করুন।
        </>
      ),
    },
    {
      id: 'faq-quality',
      q: 'কোন Quality-তে Download করা যায়?',
      a: (
        <>
          মূল Video-তে থাকা সব Quality, সর্বোচ্চ 4K পর্যন্ত, এবং Audio MP3 হিসেবে। Facebook-এর ছবি সর্বোচ্চ রেজোলিউশনে আলাদা File, ZIP
          অথবা PDF হিসেবে Save করা যায়।
        </>
      ),
    },
    {
      id: 'faq-forgot',
      q: 'Password ভুলে গেলে কী করব?',
      a: (
        <>
          {emailOn ? (
            <>
              <Link href="/forgot-password" className="text-link">
                Password ভুলে গেছেন?
              </Link>{' '}
              পেজে আপনার Email দিন; 60 মিনিট মেয়াদি একটি Reset Link পাঠানো হবে। Account-এ Email না থাকলে WhatsApp-এ যোগাযোগ করুন:{' '}
            </>
          ) : (
            'WhatsApp-এ আপনার মোবাইল নম্বর জানান, নতুন Password পাঠিয়ে দেওয়া হবে: '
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
      q: 'কোন Content Download করা যাবে?',
      a: (
        <>
          ব্যক্তিগত ব্যবহারের জন্য যেকোনো Public Video ও ছবি। Content ব্যবহারের ক্ষেত্রে কপিরাইট ও প্ল্যাটফর্মের নীতিমালা মেনে চলার দায়িত্ব
          ব্যবহারকারীর। বিস্তারিত{' '}
          <Link href="/terms" className="text-link">
            Terms of Service-এ
          </Link>
          ।
        </>
      ),
    },
    {
      id: 'faq-data',
      q: 'আমার তথ্য কি নিরাপদ?',
      a: (
        <>
          হ্যাঁ। আপনার নাম, Email, মোবাইল নম্বর ও Download History শুধু Account পরিচালনার জন্য সংরক্ষণ করা হয়। আমরা কোনো তথ্য বিক্রি করি না
          এবং প্রচারণামূলক Email পাঠাই না। বিস্তারিত{' '}
          <Link href="/privacy" className="text-link">
            Privacy Policy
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
            FAQ
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-400">
            আরও জানতে{' '}
            <a href={CONTACT_MAILTO} className="text-link">
              Email করুন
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
