# UniStream browser extension

Saves every photo of a Facebook post at once, and videos from Facebook, YouTube and
Instagram. For Chrome, Edge and Firefox, in Bangla and English.

| Link | What you get | UniStream account |
|---|---|---|
| Facebook post with photos, or photos and videos, on a profile, page or in a group | All of them in full size: separate files, one ZIP, or the photos as one PDF | Not needed |
| Facebook album | The same, up to 2000 items | Not needed |
| Facebook video or reel | MP4 in every quality, or MP3 | Needed, counts towards the daily limit |
| Facebook video only you or your friends can see | MP4 in HD or SD, saved by the browser itself | Needed to start, not counted |
| YouTube video or Short, Instagram video or reel | MP4 in every quality, or MP3 | Needed, counts towards the daily limit |

Not supported: Facebook stories, photos on Instagram, playlists and whole channels.

## Install

You need [Node](https://nodejs.org) 22 or newer. There is nothing else to install.

```
cd extension
node build.mjs
```

This makes `dist/chrome`, `dist/edge` and `dist/firefox`, and a ZIP of each for the stores.

- **Chrome:** open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked**
  and choose `dist/chrome`.
- **Edge:** the same at `edge://extensions` with `dist/edge`.
- **Firefox** (142 or newer): open `about:debugging#/runtime/this-firefox`, press **Load
  Temporary Add-on** and choose `dist/firefox/manifest.json`. Firefox forgets it when it closes;
  a lasting installation needs [Mozilla's signature](https://support.mozilla.org/kb/add-on-signing-in-firefox).

After changing the code, build again and press the reload button on the extension's card.

## Use

1. Open a post, photo or video and press the UniStream icon in the toolbar. It sits behind the
   puzzle piece until you pin it.
2. Choose what you want. Everything is selected at first.
3. Save as separate files, ZIP or PDF. The files are in the Downloads folder.

Two other ways in: right-click a photo, a link or the time of a post and choose UniStream, or
copy a link and paste it into the UniStream page.

For posts that only you or your friends can see, be signed in to Facebook in the same browser.

## How it works

**Photos** never involve the UniStream server. The extension asks Facebook for the post's page
from your own browser, so it sees what your account can see, and reads the full-size files from
the data inside that page. It does not read cookies or passwords. If Facebook ever changes that
data, the extension offers to page through Facebook's own photo viewer in a visible tab instead.

**Videos** go through the UniStream server with the same account, limit and qualities as the
website. If the server cannot get a Facebook video, usually because it is private, the browser
saves it straight from Facebook.

Two pages of Facebook are enough for most posts. Past the first 24 photos of a post, or the first
few of an album, each further one needs a page of its own. Those are opened slowly on purpose, two
at a time, so that Facebook does not block the account. 16 photos take about 5 seconds, 40 photos
about 10.

## Settings

All in `src/config.js`:

| Name | Meaning |
|---|---|
| `api` | The UniStream server. For a local one, build with `node build.mjs --api=http://localhost:8000`. |
| `site` | The website, for registration, forgotten passwords and the account page. |
| `contact` | WhatsApp and email for people who need more downloads. |
| `facebookVideos` | `'server'` treats Facebook videos like the website does. `'browser'` saves them straight from Facebook in HD or SD, without an account or limit; more qualities and MP3 stay one click away. |

## Code

```
extension/
├── build.mjs            Makes dist/ and the three manifests
├── src/
│   ├── background.js    Toolbar button and right-click menu
│   ├── app.html/.css/.js  The page: link box, and what is shown below it
│   ├── ui/              Its parts: gallery, one video, account, messages
│   └── lib/
│       ├── links.js     What a pasted link points to
│       ├── reader.js    Fetches Facebook pages, through an open tab or directly
│       ├── facebook.js  Reads posts, photos and videos out of those pages
│       ├── flow.js      From a link to everything behind it
│       ├── collect.js   Finds the photos a page does not list
│       ├── walk.js      The slower way, through Facebook's visible viewer
│       ├── api.js       The UniStream server: sign-in, qualities, progress
│       ├── save.js, zip.js, pdf.js, names.js   Writing the files
│       └── i18n.js, messages.js                Every text, in Bangla and English
└── tests/               npm test (about 4 seconds, no network)
```

When Facebook changes its pages, `facebook.js` is the file to look at. `tests/fake-facebook.mjs`
shows the parts of a page it relies on.

## Permissions

| Permission | Why |
|---|---|
| facebook.com, fbcdn.net, fb.watch | Reading posts, and their photo and video files |
| The UniStream server | Sign-in and video downloads |
| `downloads` | Saving into the Downloads folder |
| `scripting`, `activeTab` | Reading a post through the Facebook tab you came from, and that tab's address |
| `contextMenus` | The right-click menu |
| `storage` | The chosen language and the UniStream session |

## Before publishing it

- **Chrome Web Store:** its rules forbid extensions that
  [enable unauthorized downloads of copyrighted media](https://developer.chrome.com/docs/webstore/program-policies/malicious-and-prohibited).
  Expect a refusal while YouTube is supported.
- **Facebook:** its terms restrict collecting content automatically without permission. Heavy use
  can get an account limited. Save only what you have the right to keep.
- **Firefox for Android** is allowed in the manifest but has never been tried.
- The idea came from [fb-photo-downloader](https://github.com/MdMostafizurRahaman/fb-photo-downloader).
  That project has no licence, so none of its code is used here.
