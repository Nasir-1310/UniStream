// components/download/GettingStarted.tsx
//
// What the page shows before the first link: how it goes and what each site
// has, so nobody has to guess why a private post fails.

import { PlatformIcon } from '@/components/ui'
import { PLATFORMS, PLATFORM_LABELS, type Platform } from '@/lib/validation'

const STEPS = [
  'YouTube, Facebook বা Instagram App-এ Share চেপে Copy link নির্বাচন করুন।',
  'ওপরের বক্সে Paste করে “Search”-এ ক্লিক করুন। Video-র Quality বা Post-এর ছবিগুলো চলে আসবে।',
  'যেটা দরকার সেটার Download-এ ক্লিক করুন। File আপনার Downloads Folder-এ যাবে।',
]

const PLATFORM_NOTES: Record<Platform, string> = {
  youtube: 'Video ও Shorts 4K পর্যন্ত, বা শুধু MP3',
  facebook: 'Video, Reels, Post ও Album-এর ছবি',
  instagram: 'Reels ও Video',
}

export function GettingStarted() {
  return (
    <div className="grid gap-10 md:grid-cols-2 md:gap-16">
      <section aria-labelledby="start-title">
        <h2 id="start-title" className="text-base font-semibold text-white">
          কীভাবে Download করবেন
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
          Supported Platforms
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
          Private, শুধু বন্ধুদের জন্য বা বয়সসীমা দেওয়া Post Download করা যায় না।
        </p>
      </section>
    </div>
  )
}

export default GettingStarted
