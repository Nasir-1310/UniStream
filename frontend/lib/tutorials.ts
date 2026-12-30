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
  title: 'How it works',
  description: 'Account খোলা থেকে প্রথম File Save পর্যন্ত।',
  steps: [
    {
      title: 'Account খুলুন',
      text: '“Create Account” থেকে নাম এবং মোবাইল নম্বর দিন। Email ঐচ্ছিক।',
    },
    {
      title: 'Password পান',
      text: 'অনুমোদন হলে WhatsApp-এ বা Email-এ একটি Password আসবে।',
    },
    {
      title: 'Sign in করুন',
      text: 'Email বা মোবাইল নম্বর এবং Password দিন। পরে Account পেজে নিজের Password সেট করুন।',
    },
    {
      title: 'Link দিন, Download করুন',
      text: 'Video বা Post-এর Link Paste করে “Search”-এ ক্লিক করুন, Quality বা ছবি নির্বাচন করুন। File Downloads Folder-এ যাবে।',
    },
  ],
}

/** Download page: using the downloader. */
export const DOWNLOAD_TUTORIAL: Tutorial = {
  title: 'How it works',
  description: 'Link Copy করা থেকে File Save পর্যন্ত।',
  steps: [
    {
      title: 'Link Copy করুন',
      text: 'YouTube, Facebook বা Instagram-এ Video বা Post-এর Share চেপে “Copy link” নির্বাচন করুন।',
    },
    {
      title: 'Paste করে “Search”-এ ক্লিক করুন',
      text: 'কয়েক সেকেন্ডে Video-র সব Quality এবং File-এর Size, অথবা Post-এর সব ছবি চলে আসবে।',
    },
    {
      title: 'Quality বা ছবি বেছে Download করুন',
      text: 'Video, শুধু MP3, অথবা ছবি (আলাদা File, ZIP বা PDF)। শেষ হলে File Downloads Folder-এ থাকবে।',
    },
    {
      title: 'Credit শেষ হলে',
      text: '“Recharge” থেকে আমাদের bKash নম্বরে Send Money করে TrxID জমা দিন। যাচাই শেষে Credit যুক্ত হবে।',
    },
  ],
}
