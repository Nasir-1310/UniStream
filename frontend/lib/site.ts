// frontend/lib/site.ts
//
// The site's own public address, without a slash at the end. Share pictures,
// og:url and the app manifest need it in full.
//
// Set NEXT_PUBLIC_SITE_URL to choose it; on Vercel the project's production
// address is used otherwise. Read while building, in server code only.

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'http://localhost:3000')
).replace(/\/+$/, '')
