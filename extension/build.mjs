// build.mjs: makes the installable copies in dist/: a folder for each browser
// ("Load unpacked") and a ZIP of it (for the stores). Needs only Node.
//
//   node build.mjs                                the real thing
//   node build.mjs --api=http://localhost:8000    against another UniStream server
//   node build.mjs --out=C:/temp/test             somewhere other than dist/

import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CONFIG } from './src/config.js';
import { makeZip } from './src/lib/zip.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const source = join(here, 'src');
const { version } = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'));
const { values: options } = parseArgs({ options: { api: { type: 'string' }, out: { type: 'string' } } });

const api = (options.api ?? CONFIG.api).replace(/\/+$/, '');
const { protocol, hostname } = new URL(api);
if (protocol !== 'https:' && !/^(?:localhost|127\.0\.0\.1)$/.test(hostname)) {
  throw new Error(`The server must use https (passwords go there): ${api}`);
}

// ── Manifests ────────────────────────────────────────────────────────────────

const icons = Object.fromEntries([16, 32, 48, 128].map(size => [size, `icons/${size}.png`]));
const common = {
  name: 'UniStream Downloader',
  short_name: 'UniStream',
  version,
  description: 'Save every photo of a Facebook post at once, and videos from Facebook, YouTube and Instagram.',
  homepage_url: CONFIG.site,
  icons,
};
const button = { default_title: 'UniStream', default_icon: icons };
const permissions = ['storage', 'downloads', 'contextMenus', 'scripting', 'activeTab'];
/** Facebook's pages and files, and the UniStream server. Nothing else. */
const hosts = ['https://*.facebook.com/*', 'https://*.fbcdn.net/*', 'https://fb.watch/*', `${protocol}//${hostname}/*`];

const policy = Object.entries({
  'default-src': "'none'",
  'script-src': "'self'",
  'style-src': "'self'",
  'font-src': "'self'",
  'img-src': "'self' https: data: blob:",
  'media-src': 'https: blob:',
  'connect-src': `${api} https://*.facebook.com https://*.fbcdn.net https://fb.watch`,
  'object-src': "'none'",
  'base-uri': "'none'",
  'form-action': "'none'",
  'frame-ancestors': "'none'",
})
  .map(([name, value]) => `${name} ${value}`)
  .join('; ');

const chromium = {
  manifest_version: 3,
  ...common,
  minimum_chrome_version: '116',
  action: button,
  background: { service_worker: 'background.js' },
  permissions,
  host_permissions: hosts,
  content_security_policy: { extension_pages: policy },
};

// Version 2 on purpose: in version 3 Firefox leaves the site permissions
// switched off until the user finds them in the add-on's settings.
const firefox = {
  manifest_version: 2,
  ...common,
  browser_action: button,
  background: { scripts: ['background.js'], persistent: false },
  permissions: [...permissions, ...hosts],
  content_security_policy: policy,
  browser_specific_settings: {
    gecko: {
      id: 'downloader@unistream-downloader.vercel.app',
      strict_min_version: '142.0',
      // What the UniStream server receives when someone signs in and asks for a video.
      data_collection_permissions: { required: ['authenticationInfo', 'personallyIdentifyingInfo', 'browsingActivity'] },
    },
    gecko_android: { strict_min_version: '142.0' },
  },
};

// ── Writing ──────────────────────────────────────────────────────────────────

const out = resolve(here, options.out ?? 'dist');

for (const [browser, manifest] of Object.entries({ chrome: chromium, edge: chromium, firefox })) {
  const folder = join(out, browser);
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  mkdirSync(folder, { recursive: true });
  cpSync(source, folder, { recursive: true });
  writeFileSync(join(folder, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const config = join(folder, 'config.js');
  const text = readFileSync(config, 'utf8');
  if (!text.includes(`api: '${CONFIG.api}'`)) throw new Error('config.js: the api line is not where it was');
  writeFileSync(config, text.replace(`api: '${CONFIG.api}'`, `api: '${api}'`));

  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .sort();
  const zip = await makeZip(files.map(file => ({ name: relative(folder, file).replaceAll('\\', '/'), blob: new Blob([readFileSync(file)]) })));
  const archive = join(out, `unistream-${browser}-${version}.zip`);
  writeFileSync(archive, Buffer.from(await zip.arrayBuffer()));
  console.log(`${browser.padEnd(8)} ${files.length} files, ZIP ${(zip.size / 1024).toFixed(0)} KB  →  ${relative(process.cwd(), folder) || folder}`);
}
console.log(`Server: ${api}`);
