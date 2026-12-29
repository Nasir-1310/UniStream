// format.js: sizes, times and dates for display. Digits are Latin in both languages, as on the website.

import { getLanguage, t } from '../lib/i18n.js';

/** 1536 → "1.5 KB". Binary units, like the server's sizes. */
export function bytes(value) {
  if (!Number.isFinite(value) || value < 0) return '';
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[unit]}`;
}

/** Seconds → "4:05" or "1:02:03"; empty when unknown. */
export function duration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.max(1, Math.round(seconds));
  const pad = value => String(value).padStart(2, '0');
  const minutes = Math.floor(total / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}

const locale = () => (getLanguage() === 'bn' ? 'bn-BD-u-nu-latn' : 'en-GB');

/** Seconds since 1970 → "28 ডিসেম্বর, 2026" / "28 December 2026". */
export function day(seconds) {
  if (!seconds) return '';
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(seconds * 1000));
}

/** When today's downloads start again: "12:00 am (বাংলাদেশ সময়)". */
export function resetTime(usage) {
  const date = new Date(usage.resets_at);
  if (Number.isNaN(date.getTime())) return '';
  const zone = usage.timezone || 'Asia/Dhaka';
  let time;
  try {
    time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: zone }).format(date);
  } catch {
    time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(date);
  }
  return `${time} (${zone === 'Asia/Dhaka' ? t('dhakaTime') : zone})`;
}

/** Time from now until a date: "7 ঘণ্টা 20 মিনিট"; empty when it has passed. */
export function timeUntil(value) {
  const minutes = Math.ceil((Date.parse(value) - Date.now()) / 60_000);
  if (!(minutes > 0)) return '';
  return t('hoursMinutes', minutes <= 1 ? {} : { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
}
