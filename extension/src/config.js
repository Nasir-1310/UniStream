// config.js: the few things that differ between installations.
// `node build.mjs --api=http://localhost:8000` replaces `api` in the built copies.

export const CONFIG = {
  /** The UniStream API (YouTube, Instagram and public Facebook videos). No slash at the end. */
  api: 'https://unistream-api.indiasouthcentral.cloudapp.azure.com',

  /** The website, for registration, forgotten passwords and the account page. */
  site: 'https://unistream-downloader.vercel.app',

  /** Who to ask for more downloads; the same as in the website's lib/contact.ts. */
  contact: { whatsapp: '01580-902180', whatsappLink: 'https://wa.me/8801580902180', email: 'unistreamdownloader.bd@gmail.com' },

  /**
   * How a Facebook link with a single video is handled.
   *   'server'   as on the website: account, daily limit, every quality and MP3.
   *              Only when the server cannot get the video (private, friends-only)
   *              does the browser save it itself.
   *   'browser'  the browser saves it itself straight away, in HD or SD: no
   *              account, nothing counted. More qualities stay one click away.
   * Photos, and posts with several photos or videos, never involve the server.
   */
  facebookVideos: 'server',
};
