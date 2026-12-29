// lib/tutorials.ts
//
// The "how to use" guides behind the video buttons (components/TutorialDialog).
// Each guide shows its screen recording, when there is one, above the steps:
// phones get the portrait recording, laptops and desktops the landscape one.
// The MP4s live in public/tutorials/ (H.264 + AAC, 720p, "faststart" so they
// start playing before the whole file has arrived).

export interface TutorialVideo {
  /** Landscape recording for laptops and desktops: MP4 path under /public. */
  src: string
  /** Still shown before it plays. */
  poster?: string
  /** Portrait recording for phones; falls back to `src`. */
  mobileSrc?: string
  mobilePoster?: string
}

export interface Tutorial {
  title: string
  description: string
  video?: TutorialVideo
  steps: { title: string; text: string }[]
}

/**
 * Sign in, paste a link, pick a quality, download — narrated in Bangla. Shows
 * the site's previous design, so no guide uses it until it is recorded again;
 * then add `video: HOW_TO_VIDEO` to the guides below.
 */
export const HOW_TO_VIDEO: TutorialVideo = {
  src: '/tutorials/how-to-desktop.mp4',
  poster: '/tutorials/how-to-desktop.jpg',
  mobileSrc: '/tutorials/how-to-phone.mp4',
  mobilePoster: '/tutorials/how-to-phone.jpg',
}

/** Home page: from creating an account to the first saved video. */
export const SIGN_IN_TUTORIAL: Tutorial = {
  title: 'ব্যবহারের নিয়ম',
  description: 'অ্যাকাউন্ট খোলা থেকে প্রথম ফাইল সেভ পর্যন্ত।',
  steps: [
    {
      title: 'অ্যাকাউন্ট খুলুন',
      text: '“নতুন অ্যাকাউন্ট” চেপে নাম আর মোবাইল নম্বর দিন। ইমেইল না দিলেও চলে।',
    },
    {
      title: 'পাসওয়ার্ড পান',
      text: 'অনুমোদন হলে WhatsApp-এ বা ইমেইলে একটি পাসওয়ার্ড আসবে।',
    },
    {
      title: 'সাইন ইন করুন',
      text: 'ইমেইল বা মোবাইল নম্বর আর পাসওয়ার্ড দিন। পরে অ্যাকাউন্ট পেজে নিজের পাসওয়ার্ড দিয়ে নিন।',
    },
    {
      title: 'লিংক দিন, ডাউনলোড করুন',
      text: 'ভিডিও বা পোস্টের লিংক পেস্ট করে “খুঁজুন” চাপুন, কোয়ালিটি বা ছবি বেছে নিন। ফাইল Downloads ফোল্ডারে যাবে।',
    },
  ],
}

/** Download page: using the downloader. */
export const DOWNLOAD_TUTORIAL: Tutorial = {
  title: 'ব্যবহারের নিয়ম',
  description: 'লিংক কপি করা থেকে ফাইল সেভ পর্যন্ত।',
  steps: [
    {
      title: 'লিংক কপি করুন',
      text: 'YouTube, Facebook বা Instagram-এ ভিডিও বা পোস্টের Share চেপে “Copy link” বেছে নিন।',
    },
    {
      title: 'পেস্ট করে “খুঁজুন” চাপুন',
      text: 'কয়েক সেকেন্ডে ভিডিওর সব কোয়ালিটি আর ফাইলের সাইজ, অথবা পোস্টের সব ছবি চলে আসবে।',
    },
    {
      title: 'কোয়ালিটি বা ছবি বেছে নামান',
      text: 'ভিডিও, শুধু MP3, অথবা ছবি (আলাদা ফাইল, ZIP বা PDF)। শেষ হলে ফাইল Downloads ফোল্ডারে থাকবে।',
    },
    {
      title: 'ক্রেডিট শেষ হলে',
      text: '“টপ-আপ” চাপুন, আমাদের বিকাশ নম্বরে টাকা পাঠিয়ে TrxID জমা দিন। মিলিয়ে দেখা হলে ক্রেডিট যোগ হবে।',
    },
  ],
}
