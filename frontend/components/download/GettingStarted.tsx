// components/download/GettingStarted.tsx
//
// What the page shows before the first link: how it goes and what each site
// has, so nobody has to guess why a private post fails.

import { PlatformIcon } from '@/components/ui'
import { PLATFORMS, PLATFORM_LABELS, type Platform } from '@/lib/validation'

const STEPS = [
  'YouTube, Facebook বা Instagram অ্যাপে Share চেপে Copy link চাপুন।',
  'ওপরের বক্সে পেস্ট করে “খুঁজুন” চাপুন। ভিডিওর কোয়ালিটি বা পোস্টের ছবিগুলো চলে আসবে।',
  'যেটা দরকার সেটার ডাউনলোড চাপুন। ফাইল আপনার Downloads ফোল্ডারে যাবে।',
]

const PLATFORM_NOTES: Record<Platform, string> = {
  youtube: 'ভিডিও ও Shorts 4K পর্যন্ত, বা শুধু MP3',
  facebook: 'ভিডিও, Reels, পোস্ট ও অ্যালবামের ছবি',
  instagram: 'Reels ও ভিডিও পোস্ট',
}

export function GettingStarted() {
  return (
    <div className="grid gap-10 md:grid-cols-2 md:gap-16">
      <section aria-labelledby="start-title">
        <h2 id="start-title" className="text-base font-semibold text-white">
          কীভাবে নামাবেন
        </h2>
        <ol className="mt-3 text-[15px] leading-relaxed">
          {STEPS.map((step, index) => (
            <li key={step} className="flex gap-4 border-t border-line py-3">
              <span className="w-3 flex-shrink-0 tabular-nums text-slate-500" aria-hidden="true">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="sites-title">
        <h2 id="sites-title" className="text-base font-semibold text-white">
          কোথা থেকে কী
        </h2>
        <ul className="mt-3 text-[15px] leading-relaxed">
          {PLATFORMS.map(platform => (
            <li key={platform} className="flex items-start gap-3 border-t border-line py-3">
              <PlatformIcon platform={platform} className="mt-[3px] h-[18px] w-[18px]" />
              <span className="min-w-0">
                <span className="font-medium text-white">{PLATFORM_LABELS[platform]}</span>
                <span className="block text-sm text-slate-400">{PLATFORM_NOTES[platform]}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="border-t border-line pt-3 text-sm leading-relaxed text-slate-400">
          প্রাইভেট, শুধু বন্ধুদের জন্য বা বয়সসীমা দেওয়া পোস্ট নামানো যায় না।
        </p>
      </section>
    </div>
  )
}

export default GettingStarted
