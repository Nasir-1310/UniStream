// frontend/app/terms/page.tsx
// Terms of Use (Bangla). Static server component; the layout is LegalPage.

import type { Metadata } from 'next'
import Link from 'next/link'
import { A, B, LegalPage, P, UL, type LegalSection } from '@/components/LegalPage'
import { CONTACT, CONTACT_MAILTO, OWNERS_TEXT, WHATSAPP_NUMBERS } from '@/lib/contact'

export const metadata: Metadata = {
  title: 'Terms of Service',
  description:
    'UniStream Downloader ব্যবহারের নিয়ম: ব্যক্তিগত ব্যবহার, Content-এর দায়, Credit ও Recharge এবং Account-এর নিয়ম।',
}

const LAST_UPDATED = '30 ডিসেম্বর 2026'

const SECTIONS: LegalSection[] = [
  {
    id: 'service',
    title: 'UniStream Downloader সম্পর্কে',
    body: (
      <>
        <p className={P}>
          UniStream Downloader (&ldquo;সার্ভিস&rdquo;) পরিচালনা করেন এর প্রতিষ্ঠাতা {OWNERS_TEXT} (&ldquo;আমরা&rdquo;)। এটি
          স্বাধীনভাবে পরিচালিত, কোনো বিশ্ববিদ্যালয় বা প্রতিষ্ঠানের সার্ভিস নয়। অনুমোদিত সদস্যরা এখান থেকে ব্যক্তিগত ব্যবহার এবং Offline-এ
          দেখার জন্য YouTube, Facebook ও Instagram-এর Public Video এবং Facebook-এর Public ছবি Download করতে পারেন।
          নতুন Account-এ কিছু Credit Free দেওয়া হয়; এরপর Download-এর জন্য Credit কিনতে হয়।
        </p>
        <p className={P}>
          অ্যাক্সেসের অনুরোধ করলে বা সার্ভিস ব্যবহার করলে আপনি এই শর্তাবলি এবং আমাদের{' '}
          <Link href="/privacy" className={A}>
            Privacy Policy
          </Link>{' '}
          মেনে নিচ্ছেন। রাজি না থাকলে সার্ভিসটি ব্যবহার করবেন না।
        </p>
      </>
    ),
  },
  {
    id: 'accounts',
    title: 'আপনার Account',
    body: (
      <ul className={UL}>
        <li>অ্যাক্সেস পাওয়া যায় অনুরোধের মাধ্যমে। প্রতিটি আবেদন যাচাই করে আমরা অনুমোদন বা প্রত্যাখ্যান করি।</li>
        <li>আপনার আসল নাম এবং নিজের মোবাইল নম্বর দিন (Email ঐচ্ছিক), এবং তথ্যগুলো হালনাগাদ রাখুন।</li>
        <li>প্রতিজনের একটি Account। Account বা Password কারও সাথে Share করবেন না।</li>
        <li>
          অনুমোদন হলে Email-এ বা WhatsApp-এ একটি অস্থায়ী Password পাঠানো হয়। Sign in করার পরপরই Account
          পেজ থেকে নিজের Password সেট করে নিন।
        </li>
        <li>
          আপনার Account থেকে যা হয় তার দায় আপনার। অন্য কেউ ব্যবহার করেছে মনে হলে সঙ্গে সঙ্গে Password পরিবর্তন করুন (এতে অন্য
          সব ডিভাইস থেকে Sign out হয়ে যায়) এবং আমাদের জানান।
        </li>
      </ul>
    ),
  },
  {
    id: 'acceptable-use',
    title: 'গ্রহণযোগ্য ব্যবহার',
    body: (
      <>
        <p className={P}>
          UniStream Downloader ব্যক্তিগত ও অ-বাণিজ্যিক ব্যবহারের জন্য: লেকচার, টিউটোরিয়াল থেকে শুরু করে পছন্দের যেকোনো
          Public Video বা ছবি। যা করা যাবে না:
        </p>
        <ul className={UL}>
          <li>অবৈধ, ক্ষতিকর, ঘৃণাসূচক বা অপমানজনক কোনো কাজে সার্ভিস ব্যবহার করা;</li>
          <li>একাধিক Account, স্ক্রিপ্ট, বট বা স্বয়ংক্রিয় অনুরোধ দিয়ে Free Credit নেওয়া, সীমা বা অন্য সুরক্ষা এড়িয়ে যাওয়া;</li>
          <li>সার্ভিস ভাঙার, অতিরিক্ত চাপ দেওয়ার, খোঁজাখুঁজির বা অন্যের Account-এ অননুমোদিত প্রবেশের চেষ্টা করা।</li>
        </ul>
        <p className={P}>
          প্রযোজ্য আইন এবং যে প্ল্যাটফর্মের Video বা ছবি (YouTube, Facebook বা Instagram) তার নিয়ম মেনে চলা আপনার দায়িত্ব।
        </p>
      </>
    ),
  },
  {
    id: 'copyright',
    title: 'Content ও দায়',
    body: (
      <>
        <p className={P}>
          UniStream Downloader একটি নিরপেক্ষ টুল। Video ও ছবির মালিক তাদের নির্মাতারা, আমরা নই। আমরা কোনো Video বা ছবি হোস্ট,
          প্রকাশ, যাচাই বা নিয়ন্ত্রণ করি না: আপনি যে Public Link দেন, শুধু সেটাই File হিসেবে এনে দিই। File আপনাকে দেওয়ার সঙ্গে সঙ্গে,
          এবং না নিলে কয়েক মিনিটের মধ্যে আমাদের সার্ভার থেকে মুছে ফেলা হয়।
        </p>
        <p className={P}>
          কী Download করবেন এবং Download করা Video বা ছবি কীভাবে ব্যবহার বা Share করবেন, তার সম্পূর্ণ দায় ব্যবহারকারীর। কোনো
          স্বত্বাধিকারী অভিযোগ জানাতে চাইলে আমাদের সাথে যোগাযোগ করুন (দেখুন{' '}
          <a href="#contact" className={A}>
            যোগাযোগ
          </a>
          ), আমরা দ্রুত বিষয়টি দেখব।
        </p>
      </>
    ),
  },
  {
    id: 'credits',
    title: 'Credit',
    body: (
      <ul className={UL}>
        <li>
          প্রতিটি Download-এর মূল্য Credit-এ: Video ও MP3-র মূল্য দৈর্ঘ্য অনুযায়ী, ছবি, ZIP ও PDF-এর মূল্য ছবির সংখ্যা অনুযায়ী। বর্তমান মূল্য{' '}
          <Link href="/#price" className={A}>
            Pricing তালিকায়
          </Link>{' '}
          দেখুন; Download শুরুর আগেও মূল্য দেখানো হয়।
        </li>
        <li>
          Credit চার্জ করা হয় Download <strong className={B}>সম্পূর্ণ হলে</strong>। Preview, বাতিল বা অসম্পূর্ণ Download-এ কোনো চার্জ নেই। কোনো
          ছবি Download করা না গেলে তার Credit ফেরত দেওয়া হয়।
        </li>
        <li>Credit-এর মেয়াদ নেই। এক Account-এর Credit অন্য Account-এ দেওয়া যায় না, এবং নগদ অর্থে রূপান্তরযোগ্য নয়।</li>
        <li>মূল্য পরিবর্তন হতে পারে। আগে কেনা Credit-এর সংখ্যা তাতে কমে না।</li>
      </ul>
    ),
  },
  {
    id: 'topups',
    title: 'bKash-এ Recharge ও ফেরত',
    body: (
      <ul className={UL}>
        <li>
          Credit পেজে দেওয়া bKash নম্বরে Send Money করে আপনার নম্বর এবং TrxID জমা দিন। আমরা Payment যাচাই করে Credit
          যোগ করি, তাই এতে কিছু সময় লাগতে পারে।
        </li>
        <li>Payment না পেলে, পরিমাণ না মিললে বা একই TrxID দুবার দিলে আবেদন ফিরিয়ে দেওয়া হয়, এবং কারণ আপনার পেজে দেখা যায়।</li>
        <li>
          টাকা পাঠানোর পর Credit না পেলে, ভুল হলে বা টাকা ফেরত চাইলে TrxID-সহ যোগাযোগ করুন। আমাদের দিকের ভুল হলে Credit বা টাকা
          ফেরত দেওয়া হয়।
        </li>
        <li>কোনো মাসিক ফি, স্বয়ংক্রিয় চার্জ বা Subscription নেই।</li>
      </ul>
    ),
  },
  {
    id: 'availability',
    title: 'সার্ভিসের প্রাপ্যতা ও পরিবর্তন',
    body: (
      <p className={P}>
        UniStream Downloader চালু রাখতে আমরা চেষ্টা করি, তবে এটি &ldquo;যেমন আছে তেমন&rdquo; ভিত্তিতে দেওয়া হয়। যেকোনো
        সময় এটি ধীর বা বন্ধ হতে পারে, বা পরিবর্তিত হতে পারে, এবং প্ল্যাটফর্ম যেভাবে Video ও ছবি দেয় তার কারণে কিছু Video বা ছবি
        Download করা যায় না। প্ল্যাটফর্মগুলো প্রায়ই পরিবর্তিত হয়, তাই আজ যা কাজ করছে তা কাল বন্ধ হয়ে যেতে পারে। আমরা ফিচার (সাপোর্ট করা
        প্ল্যাটফর্মসহ) যোগ, পরিবর্তন বা অপসারণ করতে পারি।
      </p>
    ),
  },
  {
    id: 'suspension',
    title: 'Account স্থগিত ও বন্ধ করা',
    body: (
      <>
        <p className={P}>
          যে Account এই শর্তাবলি ভাঙে, সার্ভিস বা অন্য সদস্যদের ঝুঁকিতে ফেলে, বা দীর্ঘদিন নিষ্ক্রিয় থাকে, আমরা তা
          সীমিত, ব্লক বা মুছে ফেলতে পারি। যুক্তিসঙ্গত হলে আমরা কারণ জানাব।
        </p>
        <p className={P}>
          আপনি যেকোনো সময় সার্ভিস ব্যবহার বন্ধ করতে এবং Account মুছে ফেলার অনুরোধ করতে পারেন (দেখুন{' '}
          <Link href="/privacy#choices" className={A}>
            Privacy Policy
          </Link>
          )।
        </p>
      </>
    ),
  },
  {
    id: 'liability',
    title: 'দায় অস্বীকার ও দায়বদ্ধতা',
    body: (
      <p className={P}>
        আইন যতটুকু অনুমতি দেয়, সার্ভিস ব্যবহার বা Download করা File থেকে সৃষ্ট কোনো পরোক্ষ ক্ষতি, তথ্য হারানো বা দাবির জন্য
        UniStream Downloader ও এর পরিচালকেরা দায়ী নন। আইন অনুযায়ী যেসব অধিকার সীমিত করা যায় না, এই শর্তাবলি সেগুলো সীমিত করে
        না।
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'শর্তাবলির পরিবর্তন',
    body: (
      <p className={P}>
        সার্ভিস বড় হওয়ার সাথে সাথে আমরা এই শর্তাবলি হালনাগাদ করতে পারি। শেষ কবে পরিবর্তন করা হয়েছে তা ওপরের তারিখে দেখা যায়।
        গুরুত্বপূর্ণ পরিবর্তন হলে App-এ জানানো হবে। পরিবর্তনের পরও সার্ভিস ব্যবহার করলে আপনি হালনাগাদ শর্তাবলি মেনে
        নিচ্ছেন। এই শর্তাবলি বাংলাদেশের আইন অনুযায়ী পরিচালিত।
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: (
      <p className={P}>
        এই শর্তাবলি নিয়ে প্রশ্ন আছে? Email করুন{' '}
        <a href={CONTACT_MAILTO} className={A}>
          {CONTACT.email}
        </a>{' '}
        ঠিকানায়, অথবা WhatsApp-এ {WHATSAPP_NUMBERS} নম্বরে মেসেজ দিন।
      </p>
    ),
  },
]

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      updated={LAST_UPDATED}
      summary={[
        'Public Video বা ছবি নিজের ব্যবহারের জন্য Download করুন।',
        'আমরা Content যাচাই করি না। কী Download করবেন এবং কীভাবে ব্যবহার করবেন, তার দায় আপনার।',
        'Download সম্পূর্ণ হলে তবেই Credit চার্জ করা হয়।',
        'প্রতিজনের একটি Account। নিয়ম ভাঙলে Account বন্ধ হতে পারে।',
      ]}
      sections={SECTIONS}
      other={{ href: '/privacy', label: 'Privacy Policy' }}
    />
  )
}
