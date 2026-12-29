// background.js: the toolbar button and the right-click menu. Both only open the
// UniStream page with the link; everything else happens there.

const api = globalThis.browser ?? globalThis.chrome;
const toolbar = api.action ?? api.browserAction;
const MENU = 'unistream';
const MENU_TEXT = { bn: 'UniStream দিয়ে সেভ করুন', en: 'Save with UniStream' };
const SITE = /^https?:\/\/(?:[\w-]+\.)*(?:facebook\.com|fb\.watch|youtube\.com|youtu\.be|instagram\.com)\//i;
const SITES = ['*://*.facebook.com/*', '*://fb.watch/*', '*://*.youtube.com/*', '*://youtu.be/*', '*://*.instagram.com/*'];

async function openPage({ link, page, tab } = {}) {
  const query = new URLSearchParams();
  if (link) query.set('u', link);
  if (page && page !== link) query.set('p', page);
  // The tab the user is looking at: Facebook pages are read the way it sees them.
  if (tab?.id > 0) query.set('tab', tab.id);
  const url = api.runtime.getURL(`app.html${query.size ? `?${query}` : ''}`);
  try {
    await api.tabs.create({ url, ...(tab ? { index: tab.index + 1, windowId: tab.windowId, openerTabId: tab.id } : {}) });
  } catch {
    // Windows that take no such tab, private ones for example.
    await api.tabs.create({ url });
  }
}

const menuTitle = async () => MENU_TEXT[(await api.storage.local.get('language')).language] ?? MENU_TEXT.bn;

api.runtime.onInstalled.addListener(async ({ reason }) => {
  // Phones have no such menu.
  if (api.contextMenus) {
    await api.contextMenus.removeAll();
    api.contextMenus.create({ id: MENU, title: await menuTitle(), contexts: ['page', 'link', 'image', 'video'], documentUrlPatterns: SITES });
  }
  if (reason === 'install') await openPage();
});

api.storage.onChanged.addListener(async (changes, area) => {
  if (area === 'local' && changes.language) await api.contextMenus?.update(MENU, { title: await menuTitle() });
});

api.contextMenus?.onClicked.addListener((info, tab) => openPage({ link: info.linkUrl ?? info.pageUrl, page: info.pageUrl, tab }));

// Anywhere else the address is nobody's business, and the page opens empty.
toolbar.onClicked.addListener(tab => openPage({ link: SITE.test(tab.url ?? '') ? tab.url : null, tab }));
