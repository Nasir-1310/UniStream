// messages.js: what the UniStream server says, for the people who read it here.
// The server answers in English. This is the part of the website's table
// (frontend/lib/serverText.ts) that the extension can meet; unknown text is
// shown as it is, so a new server message is never lost.

const LATER = {
  bn: 'YouTube এই মুহূর্তে আমাদের সার্ভারের অনুরোধ নিচ্ছে না। কিছুক্ষণ পর আবার চেষ্টা করুন।',
  en: "YouTube isn't answering our server right now. Please try again in a little while.",
};
const NO_HD = {
  bn: 'YouTube এই মুহূর্তে আমাদের সার্ভারকে HD ভিডিও দিচ্ছে না। কিছুক্ষণ পর আবার চেষ্টা করুন।',
  en: "YouTube isn't giving our server HD video right now. Please try again in a little while.",
};

/** Notices written for the server's owner. Visitors get plain words in either language. */
const OWNER_NOTICES = [
  [/is refusing this server's IP address|refusing the configured YOUTUBE_PROXY|listed HD streams but refused/i, NO_HD],
  [/confirm it is not a bot|rejected the configured session cookies|refused our server's request/i, LATER],
  [/stream-link challenge could not be solved|no JavaScript runtime|only a 360p stream unless/i, {
    bn: 'এই মুহূর্তে YouTube থেকে শুধু কম কোয়ালিটি পাওয়া যাচ্ছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
    en: 'Only lower qualities are available from YouTube right now. Please try again in a little while.',
  }],
  [/can get up to 1080p from YouTube/i, { bn: 'এই ভিডিওটি এখন সর্বোচ্চ 1080p-তে পাওয়া যাচ্ছে।', en: 'This video is available in up to 1080p right now.' }],
];

const SENTENCES = {
  // Account
  'Your session has expired. Please sign in again.': 'আপনার সেশন শেষ হয়েছে। আবার সাইন ইন করুন।',
  "Your account is waiting for admin approval. You'll get an email when it's approved.": 'আপনার অ্যাকাউন্ট অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে। অনুমোদন হলে ইমেইল পাবেন।',
  'Your account has been blocked. Contact the administrator.': 'আপনার অ্যাকাউন্ট ব্লক করা হয়েছে। অ্যাডমিনের সাথে যোগাযোগ করুন।',
  'Incorrect email/phone or password.': 'ইমেইল/মোবাইল নম্বর বা পাসওয়ার্ড ভুল।',
  'Your account has no password yet. Use “Forgot password” to set one.': 'আপনার অ্যাকাউন্টে এখনো পাসওয়ার্ড সেট করা হয়নি। “পাসওয়ার্ড ভুলে গেছেন?” থেকে পাসওয়ার্ড সেট করুন।',
  'Please enter your password.': 'পাসওয়ার্ড লিখুন।',
  'Enter your email address or phone number.': 'ইমেইল বা মোবাইল নম্বর লিখুন।',
  'Enter a valid email address or phone number.': 'সঠিক ইমেইল বা মোবাইল নম্বর দিন।',
  'Please check the details and try again.': 'তথ্যগুলো দেখে আবার চেষ্টা করুন।',

  // Links and videos
  'Only YouTube, Facebook and Instagram links are supported.': 'শুধু YouTube, Facebook আর Instagram-এর লিংক চলে।',
  'This link is a playlist or channel. Paste the link of a single video.': 'এটি প্লেলিস্ট বা চ্যানেলের লিংক। একটি নির্দিষ্ট ভিডিওর লিংক দিন।',
  "This link doesn't point to a video we can download. Open the video itself and copy its link.": 'এই লিংকে ডাউনলোডযোগ্য ভিডিও নেই। ভিডিওটি খুলে সেটার লিংক কপি করুন।',
  'No downloadable video streams were found.': 'ডাউনলোড করার মতো কোনো ভিডিও পাওয়া যায়নি।',
  "This video has no sound, so it can't be saved as MP3. Download it as MP4 instead.": 'এই ভিডিওতে কোনো শব্দ নেই, তাই MP3 করা যাবে না। MP4 হিসেবে ডাউনলোড করুন।',
  'Choose a quality from the list.': 'তালিকা থেকে একটি কোয়ালিটি বেছে নিন।',

  // Downloads
  'Downloads are turned off for your account. Contact the administrator.': 'আপনার অ্যাকাউন্টে ডাউনলোড বন্ধ আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।',
  'Your remaining downloads for today are already in progress.': 'আজকের বাকি ডাউনলোডগুলো এখন চলছে।',
  "You've used your 1 download for today.": 'আজকের ১টি ডাউনলোড ব্যবহার হয়ে গেছে।',
  'Wait for one to finish, then try again.': 'একটি শেষ হলে আবার চেষ্টা করুন।',
  'Too many people are downloading right now. Please try again in a few minutes.': 'এই মুহূর্তে অনেকে ডাউনলোড করছেন। কয়েক মিনিট পর আবার চেষ্টা করুন।',
  'This download link has expired. Please start the download again.': 'এই ডাউনলোড লিংকের মেয়াদ শেষ। আবার ডাউনলোড শুরু করুন।',
  'This download link has expired or was already used. Please download the video again.': 'এই ডাউনলোড লিংকের মেয়াদ শেষ বা আগেই ব্যবহার হয়েছে। ভিডিওটি আবার ডাউনলোড করুন।',
  'Downloads are temporarily unavailable. Please try again in a minute.': 'ডাউনলোড সাময়িকভাবে বন্ধ। এক মিনিট পর আবার চেষ্টা করুন।',
  'The download stopped because part of the stream could not be fetched. Please try again.': 'ভিডিওর একটি অংশ আনা যায়নি বলে ডাউনলোড থেমে গেছে। আবার চেষ্টা করুন।',
  'Something went wrong on our side. Please try again in a moment.': 'আমাদের দিকে একটি সমস্যা হয়েছে। একটু পর আবার চেষ্টা করুন।',
};

const PATTERNS = [
  [/(\d+) minutes?\b/g, '$1 মিনিট'],
  [/(\d+) hours?\b/g, '$1 ঘণ্টা'],
  [/(\d+) seconds?\b/g, '$1 সেকেন্ড'],
  [/Too many requests from your network\. Try again in ([^.]+)\./g, 'আপনার নেটওয়ার্ক থেকে অনেক বেশি অনুরোধ এসেছে। $1 পর আবার চেষ্টা করুন।'],
  [/Too many requests, try again in ([^.]+)\./g, 'অনেক বেশি অনুরোধ। $1 পর আবার চেষ্টা করুন।'],
  [/Lots of people are getting videos right now\. Please try again in ([^.]+)\./g, 'এই মুহূর্তে অনেকে ভিডিও আনছেন। $1 পর আবার চেষ্টা করুন।'],
  [/Too many failed sign-in attempts from your network\. Try again in ([^.]+)\./g, 'আপনার নেটওয়ার্ক থেকে অনেকবার ভুল সাইন ইন হয়েছে। $1 পর আবার চেষ্টা করুন।'],
  [/Too many sign-in attempts\. Try again in ([^,]+), or reset your password\./g, 'অনেকবার সাইন ইনের চেষ্টা হয়েছে। $1 পর আবার চেষ্টা করুন, অথবা পাসওয়ার্ড রিসেট করুন।'],
  [/Too many download attempts\. Try again in ([^.]+)\./g, 'অনেকবার ডাউনলোডের চেষ্টা হয়েছে। $1 পর আবার চেষ্টা করুন।'],
  [/Your limit resets at ([^.]+?)\./g, 'আপনার সীমা আবার চালু হবে $1-এ।'],
  [/You've used all (\d+) downloads for today\./g, 'আজকের $1টি ডাউনলোডই ব্যবহার হয়ে গেছে।'],
  [/You already have (\d+) downloads in progress\./g, 'আপনার $1টি ডাউনলোড এখন চলছে।'],
  [/YouTube did not provide the (\d+)p stream for this download\. Try again, or choose another resolution\./g, 'YouTube এই ডাউনলোডের জন্য $1p দেয়নি। আবার চেষ্টা করুন, অথবা অন্য কোয়ালিটি বেছে নিন।'],
];

/** Answers of the video sites themselves, passed on by the server. */
const SITE_ANSWERS = [
  [/\b(?:Private video|Cannot parse data|This (?:video|post|account) is private)\b/i, { bn: 'এটি একটি প্রাইভেট ভিডিও মনে হচ্ছে। সার্ভার শুধু পাবলিক ভিডিও আনতে পারে।', en: 'This looks like a private video. The server can only get public ones.' }],
  [/\b(?:Video unavailable|This video is (?:not available|unavailable))\b/i, { bn: 'ভিডিওটি পাওয়া যাচ্ছে না (মুছে ফেলা হয়েছে বা আপনার এলাকায় বন্ধ)।', en: "This video isn't available (it was removed, or is blocked in this region)." }],
  [/\bSign in to confirm your age\b/i, { bn: 'এই ভিডিওতে বয়সসীমা দেওয়া আছে, তাই ডাউনলোড করা যাচ্ছে না।', en: "This video is age-restricted, so it can't be downloaded." }],
  [/\b(?:members-only|Join this channel)\b/i, { bn: 'এটি মেম্বারশিপ-অনলি ভিডিও, তাই ডাউনলোড করা যাচ্ছে না।', en: "This video is for channel members only, so it can't be downloaded." }],
];

/** Without the wrapping of the program that wrote it: "ERROR: [facebook] 12: Reason; please report this issue on …". */
function reasonOnly(text) {
  return text
    .replace(/^ERROR:\s*/i, '')
    .replace(/^\[[\w:+.-]+\]\s*(?:[\w-]+:\s*)?/, '')
    .replace(/[;.]?\s*(?:please report this issue on|Confirm you are on the latest version|See\s+https?:\/\/).*$/is, '')
    .trim();
}

/** A server message for the user, in 'bn' or 'en'. Empty for nothing. */
export function serverText(message, language) {
  let text = String(message ?? '').trim();
  if (!text) return '';
  const wrapped = /^Could not fetch video info:\s*/i.exec(text);
  if (wrapped) text = text.slice(wrapped[0].length).trim();
  for (const [pattern, words] of [...OWNER_NOTICES, ...SITE_ANSWERS]) if (pattern.test(text)) return words[language];
  text = reasonOnly(text);
  if (language !== 'bn') return wrapped ? `Could not get the video: ${text}` : text;

  if (SENTENCES[text]) text = SENTENCES[text];
  else {
    for (const [pattern, bangla] of PATTERNS) text = text.replace(pattern, bangla);
    for (const [english, bangla] of Object.entries(SENTENCES)) text = text.replaceAll(english, bangla);
  }
  return wrapped ? `ভিডিওর তথ্য আনা যায়নি: ${text}` : text;
}

const STATUS = {
  bn: {
    400: 'তথ্যগুলো দেখে আবার চেষ্টা করুন।',
    401: 'আপনার সেশন শেষ হয়েছে। আবার সাইন ইন করুন।',
    403: 'এই কাজের অনুমতি আপনার নেই।',
    404: 'পাওয়া যায়নি। হয়তো সরিয়ে ফেলা হয়েছে।',
    422: 'তথ্যগুলো দেখে আবার চেষ্টা করুন।',
    429: 'অনেক বেশি অনুরোধ। কয়েক মিনিট পর আবার চেষ্টা করুন।',
    500: 'আমাদের দিকে একটি সমস্যা হয়েছে। আবার চেষ্টা করুন।',
    502: 'সার্ভারে পৌঁছানো যাচ্ছে না। এক মিনিট পর আবার চেষ্টা করুন।',
    503: 'সার্ভিস সাময়িকভাবে বন্ধ। এক মিনিট পর আবার চেষ্টা করুন।',
    504: 'সার্ভার উত্তর দিতে অনেক সময় নিচ্ছে। এক মিনিট পর আবার চেষ্টা করুন।',
    offline: 'আপনি অফলাইনে আছেন। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
    timeout: 'সার্ভার উত্তর দিতে অনেক সময় নিচ্ছে। একটু পর আবার চেষ্টা করুন।',
    network: 'সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
    dropped: 'ডাউনলোড শেষ হওয়ার আগেই সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন। অসম্পূর্ণ ডাউনলোড সীমায় গোনা হয় না।',
    gone: 'ডাউনলোড শেষ হওয়ার আগেই থেমে গেছে (পেজটি দীর্ঘক্ষণ বন্ধ ছিল, বা সার্ভার রিস্টার্ট হয়েছে)। এটি সীমায় গোনা হয়নি। আবার চেষ্টা করুন।',
    other: 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।',
  },
  en: {
    400: 'Please check the details and try again.',
    401: 'Your session has expired. Please sign in again.',
    403: "You don't have permission to do that.",
    404: 'Not found. It may have been removed.',
    422: 'Please check the details and try again.',
    429: 'Too many requests. Please try again in a few minutes.',
    500: 'Something went wrong on our side. Please try again.',
    502: "Can't reach the server. Please try again in a minute.",
    503: 'The service is temporarily unavailable. Please try again in a minute.',
    504: 'The server is taking too long to answer. Please try again in a minute.',
    offline: "You're offline. Check your internet connection and try again.",
    timeout: 'The server is taking too long to answer. Please try again in a moment.',
    network: "Can't reach the server. Check your internet connection and try again.",
    dropped: "The connection dropped before the download finished. Please try again. Unfinished downloads don't count.",
    gone: "The download stopped before it finished (the page was away too long, or the server restarted). It wasn't counted. Please try again.",
    other: 'Something went wrong. Please try again.',
  },
};

/** The text to show for an ApiError from api.js. */
export function errorText(error, language) {
  const words = STATUS[language];
  if (error.code === 'gone') return words.gone;
  // A storage outage: its details are for the server's owner.
  if (error.status === 503) return words[503];
  if (error.detail) return serverText(error.detail, language);
  return words[error.code] ?? words[error.status] ?? (error.status >= 500 ? words[500] : words.other);
}
