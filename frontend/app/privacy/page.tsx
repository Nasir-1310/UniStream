// frontend/app/privacy/page.tsx
// Privacy Policy (Bangla). Static server component; describes what the app
// actually stores (see backend/storage.py) in plain language.

import type { Metadata } from 'next'
import Link from 'next/link'
import { A, B, LegalPage, P, UL, type LegalSection } from '@/components/LegalPage'
import { CONTACT, CONTACT_MAILTO, INSTITUTE, OWNERS_TEXT, WHATSAPP_NUMBERS } from '@/lib/contact'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'UniStream Downloader কী তথ্য রাখে (নাম, মোবাইল নম্বর, Email থাকলে সেটি, Download ও Recharge-এর বিবরণ), কেন রাখে, কারা দেখতে পারে, আর কীভাবে মুছে ফেলতে বলবেন।',
}

const LAST_UPDATED = '30 ডিসেম্বর 2026'

const SECTIONS: LegalSection[] = [
  {
    id: 'who',
    title: 'পরিচিতি',
    body: (
      <p className={P}>
        UniStream Downloader-এর প্রতিষ্ঠাতা ও পরিচালক {OWNERS_TEXT} ({INSTITUTE})। এটি একটি স্বাধীন উদ্যোগ, বিশ্ববিদ্যালয়ের কোনো
        সার্ভিস নয়। অনুমোদিত সদস্যরা এখান থেকে ব্যক্তিগত ব্যবহার এবং Offline-এ দেখার জন্য YouTube, Facebook ও Instagram-এর Video এবং
        Facebook-এর ছবি Download করতে পারেন। আপনার সম্পর্কে আমরা কী তথ্য রাখি, কেন রাখি, এবং আপনার কী কী সুযোগ আছে, এই পলিসিতে তা
        বলা হয়েছে। এটি আমাদের{' '}
        <Link href="/terms" className={A}>
          Terms of Service
        </Link>
        -র সাথে একসাথে প্রযোজ্য।
      </p>
    ),
  },
  {
    id: 'collect',
    title: 'যে তথ্য আমরা রাখি',
    body: (
      <>
        <ul className={UL}>
          <li>
            <span className={B}>Account-এর তথ্য</span> যা অ্যাক্সেসের অনুরোধের সময় দেন: পুরো নাম, মোবাইল নম্বর, এবং দিলে
            Email ও আপনার প্রতিষ্ঠান বা বিভাগ।
          </li>
          <li>
            <span className={B}>আপনার Password</span>, শুধু একমুখী scrypt hash হিসেবে রাখা হয়। আমাদের টিমসহ কেউই আপনার আসল
            Password দেখতে পারেন না।
          </li>
          <li>
            <span className={B}>Account-এর কার্যকলাপ</span>: Account কবে তৈরি ও অনুমোদিত হয়েছে, শেষ কবে Sign in ও
            Download করেছেন, মোট কতগুলো Download করেছেন, এবং Credit-এর সম্পূর্ণ লেনদেনের বিবরণ।
          </li>
          <li>
            <span className={B}>Download History</span>: প্রতিটি সম্পূর্ণ Download-এর Video বা Post-এর Link, শিরোনাম,
            প্ল্যাটফর্ম, বেছে নেওয়া Quality বা ছবির সংখ্যা, File-এর Size ও সময়।
          </li>
          <li>
            <span className={B}>Recharge</span>: প্রেরকের bKash নম্বর, TrxID, টাকার পরিমাণ ও সময়। bKash-এর PIN বা OTP
            আমরা কখনো চাই না; কেউ চাইলে দেবেন না।
          </li>
          <li>
            <span className={B}>আপনার পাঠানো মতামত ও সমস্যার বিবরণ</span>: আপনার লেখা বার্তা, দেওয়া Link, এবং ব্যর্থ Download
            থেকে জানালে তার Quality ও এরর মেসেজ।
          </li>
        </ul>
        <p className={P}>
          আপনার Download করা Video-র কোনো Copy আমরা রাখি না। প্রতিটি File আপনাকে দেওয়ার সঙ্গে সঙ্গে, এবং না নিলে কয়েক মিনিটের
          মধ্যে, আমাদের সার্ভার থেকে মুছে ফেলা হয়। ছবির File আমাদের সার্ভারে আসেই না। শুধু দেখা Link (Download না করলে) History-তে যোগ হয় না।
        </p>
        <p className={P}>
          যেকোনো ওয়েবসাইটের মতো আমাদের সার্ভারও আপনার IP ঠিকানা দেখে। বারবার Sign in-এর চেষ্টার মতো অপব্যবহার ঠেকাতে আমরা এটি
          অল্প সময়ের জন্য মেমোরিতে ব্যবহার করি; এটি আপনার Account-এর সাথে সংরক্ষণ করা হয় না। নিরাপত্তা ও সমস্যা সমাধানের জন্য
          আমাদের হোস্টিং প্রোভাইডার স্বল্প সময়ের জন্য সাধারণ সার্ভার লগ রাখতে পারে।
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'তথ্য যেভাবে ব্যবহার করি',
    body: (
      <ul className={UL}>
        <li>আপনার অ্যাক্সেসের অনুরোধ যাচাই এবং Account চালাতে, Email বা মোবাইল নম্বর দিয়ে Sign in সহ।</li>
        <li>
          Account-এর বার্তা পাঠাতে: Email-এ বা আপনার মোবাইল নম্বরে WhatsApp-এ অনুমোদনের খবর ও অস্থায়ী Password, এবং আপনার
          চাওয়া Password Reset Link।
        </li>
        <li>আপনি সাহায্যের জন্য যোগাযোগ করলে উত্তর দিতে।</li>
        <li>আপনার Payment যাচাই এবং Credit-এর হিসাব সংরক্ষণ করতে।</li>
        <li>সার্ভিস নিরাপদ রাখতে, এবং সার্ভিস বা অন্যের Content-এর অপব্যবহার ধরতে ও ঠেকাতে।</li>
        <li>সার্ভিস ভালোভাবে চালু রাখতে সামগ্রিক ব্যবহার বুঝতে, যেমন প্রতিদিন বা প্রতি প্ল্যাটফর্মে কতগুলো Download।</li>
        <li>আপনার জানানো সমস্যা ঠিক করতে এবং পরের সংস্করণে সার্ভিস আরও ভালো করতে।</li>
      </ul>
    ),
  },
  {
    id: 'emails',
    title: 'যে Email ও মেসেজ পাঠাই',
    body: (
      <p className={P}>
        আমরা শুধু আপনার Account সংক্রান্ত Email বা WhatsApp মেসেজ পাঠাই: অনুমোদন ও অস্থায়ী Password, Password Reset Link,
        এবং সার্ভিস নিয়ে গুরুত্বপূর্ণ নোটিশ। কোনো মার্কেটিং Email বা নিউজলেটার পাঠাই না, এবং অন্য কারও মার্কেটিংয়ের জন্য আপনার
        Email বা মোবাইল নম্বর বিক্রি বা Share করি না।
      </p>
    ),
  },
  {
    id: 'sharing',
    title: 'কারা আপনার তথ্য দেখতে পারেন',
    body: (
      <>
        <ul className={UL}>
          <li>
            <span className={B}>আমাদের টিম</span> Account অনুমোদন, Payment যাচাই এবং অপব্যবহার ঠেকাতে আপনার Account-এর তথ্য,
            Download ও Recharge-এর বিবরণ এবং পাঠানো মতামত দেখতে পারেন।
          </li>
          <li>
            <span className={B}>সার্ভিস প্রোভাইডার</span> যারা আমাদের হয়ে সার্ভিস চালায়: অ্যাপ্লিকেশন হোস্ট, ডাটাবেস হোস্ট এবং
            Email পাঠানোর প্রোভাইডার। তারা শুধু আমাদের সেবা দিতেই তথ্য ব্যবহার করে।
          </li>
          <li>
            <span className={B}>Video প্ল্যাটফর্ম</span>: Download-এর সময় আমাদের সার্ভার YouTube, Facebook বা Instagram থেকে
            Video চায়। প্ল্যাটফর্মটি আমাদের সার্ভারকে দেখে, আপনার নাম, Email বা মোবাইল নম্বর নয়। থাম্বনেইল এবং Facebook-এর ছবি
            আপনার ব্রাউজার সরাসরি প্ল্যাটফর্ম থেকে আনে, তাই তখন প্ল্যাটফর্মটি আপনার IP ঠিকানা পায়।
          </li>
          <li>
            <span className={B}>ফন্ট</span>: সাইটের ফন্ট Google Fonts থেকে লোড হয়, তাই আপনার ব্রাউজার ফন্ট আনার সময় Google
            আপনার IP ঠিকানা পায়।
          </li>
        </ul>
        <p className={P}>আমরা কখনো আপনার ব্যক্তিগত তথ্য বিক্রি করি না। আইন বাধ্য করলেই শুধু অন্যদের সাথে Share করা হবে।</p>
      </>
    ),
  },
  {
    id: 'device',
    title: 'আপনার ডিভাইসে যা রাখা হয়',
    body: (
      <p className={P}>
        আপনাকে Sign in অবস্থায় রাখতে আপনার ব্রাউজার একটি Sign in টোকেন এবং আপনার Profile-এর সাধারণ তথ্যের Copy local storage-এ
        রাখে। Sign out করলে এগুলো মুছে যায়। এছাড়া App Install এবং কোনো বার্তা লুকানোর মতো ছোটখাটো পছন্দও সেখানে মনে রাখা
        হয়; এগুলো আপনার ডিভাইসেই থাকে, আমাদের কাছে পাঠানো হয় না। আমরা কোনো বিজ্ঞাপনী কুকি, অ্যানালিটিক্স ট্র্যাকার বা থার্ড-পার্টি বিজ্ঞাপন ব্যবহার
        করি না।
      </p>
    ),
  },
  {
    id: 'retention',
    title: 'কতদিন রাখি',
    body: (
      <ul className={UL}>
        <li>Account যতদিন থাকে, Account-এর তথ্যও ততদিন রাখা হয়।</li>
        <li>রেকর্ড রাখার জন্য Download History রাখা হয়, এবং নির্দিষ্ট সময় পর পর তা মুছে ফেলা হয়। আপনি আগেই মুছে ফেলতে বলতে পারেন।</li>
        <li>
          Account মুছে ফেললে Profile এবং Password সরিয়ে ফেলা হয়। অবশিষ্ট History আর কোনো Account-এর সাথে যুক্ত থাকে
          না, এবং নিয়মিত পরিষ্কারের সময় মুছে যায়।
        </li>
        <li>Recharge ও Credit-এর লেনদেনের তথ্য আর্থিক রেকর্ড হিসেবে সংরক্ষণ করা হয়।</li>
        <li>মতামত ও সমস্যার বিবরণ সমাধান হওয়া পর্যন্ত রাখা হয়, তারপর মুছে ফেলা হতে পারে।</li>
        <li>দুর্ঘটনায় তথ্য হারানো ঠেকাতে প্রতিদিন Backup নেওয়া হয়। মুছে ফেলা তথ্য Backup-এ সর্বোচ্চ 14 দিন থাকে।</li>
        <li>Sign in সেশনের মেয়াদ 30 দিন; Password Reset Link-এর মেয়াদ 60 মিনিট।</li>
      </ul>
    ),
  },
  {
    id: 'security',
    title: 'নিরাপত্তা',
    body: (
      <p className={P}>
        Password scrypt দিয়ে hash করা হয়, Sign in-এর চেষ্টার সংখ্যা সীমিত রাখা হয়, এবং Password পরিবর্তন করলে সঙ্গে সঙ্গে অন্য সব
        ডিভাইস থেকে Sign out হয়ে যায়। আপনার Sign in টোকেন কখনো ওয়েব ঠিকানায় রাখা হয় না: প্রতিটি Download শুরু হয় স্বল্পমেয়াদি,
        একবার ব্যবহারযোগ্য একটি Download Link দিয়ে। তথ্য এনক্রিপ্টেড (HTTPS) সংযোগে আদান-প্রদান হয়। কোনো সিস্টেমই শতভাগ নিরাপদ
        নয়, তাই অন্য কোথাও ব্যবহার করেন না এমন Password দিন, এবং অস্বাভাবিক কিছু দেখলে আমাদের জানান।
      </p>
    ),
  },
  {
    id: 'choices',
    title: 'আপনার সুযোগ ও অধিকার',
    body: (
      <ul className={UL}>
        <li>
          আপনার{' '}
          <Link href="/account" className={A}>
            Account
          </Link>{' '}
          পেজে নিজের তথ্য দেখুন এবং Password পরিবর্তন করুন। Credit পেজে সব খরচ এবং Recharge-এর বিবরণ আছে।
        </li>
        <li>নাম, Email বা মোবাইল নম্বর ঠিক করতে আমাদের জানান (নিচের যোগাযোগ দেখুন)।</li>
        <li>Download History বা পুরো Account মুছে ফেলতে আমাদের জানান।</li>
        <li>যেকোনো সময় সার্ভিস ব্যবহার বন্ধ করুন।</li>
      </ul>
    ),
  },
  {
    id: 'children',
    title: 'শিশু',
    body: (
      <p className={P}>
        আপনার বয়স 18-র কম হলে শুধু বাবা-মা বা অভিভাবকের অনুমতি নিয়ে ব্যবহার করুন। 13
        বছরের কম বয়সী শিশুদের Account আমরা জেনেশুনে গ্রহণ করি না।
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'এই পলিসির পরিবর্তন',
    body: (
      <p className={P}>
        আমরা কী তথ্য রাখি বা কীভাবে ব্যবহার করি তা পরিবর্তন করলে এই পলিসি হালনাগাদ করা হবে। ওপরের তারিখে সর্বশেষ সংস্করণ দেখা যায়, আর
        গুরুত্বপূর্ণ পরিবর্তন হলে App-এ জানানো হবে।
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'যোগাযোগ',
    body: (
      <p className={P}>
        প্রাইভেসি নিয়ে কোনো প্রশ্ন বা অনুরোধ থাকলে Email করুন{' '}
        <a href={CONTACT_MAILTO} className={A}>
          {CONTACT.email}
        </a>{' '}
        ঠিকানায়, অথবা WhatsApp-এ {WHATSAPP_NUMBERS} নম্বরে মেসেজ দিন।
      </p>
    ),
  },
]

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated={LAST_UPDATED}
      summary={[
        'রাখি আপনার নাম, মোবাইল নম্বর, Email (দিলে), এবং Download ও Recharge-এর বিবরণ।',
        'Password কেউ পড়তে পারে না, আমরাও না।',
        'Video বা ছবি রাখি না, তথ্য বিক্রি করি না, মার্কেটিং Email পাঠাই না।',
        'History বা পুরো Account মুছে ফেলতে বলতে পারেন।',
      ]}
      sections={SECTIONS}
      other={{ href: '/terms', label: 'Terms of Service' }}
    />
  )
}
