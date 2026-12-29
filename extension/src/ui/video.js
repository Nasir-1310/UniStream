// video.js: one video. Normally the UniStream server lists its qualities and
// downloads the chosen one, exactly as on the website. A Facebook video the
// server cannot get is saved straight from Facebook by the browser instead.

import { ApiError } from '../lib/api.js';
import { FacebookProblem } from '../lib/collect.js';
import { getLanguage, t } from '../lib/i18n.js';
import { PLATFORM_NAMES } from '../lib/links.js';
import { errorText, serverText } from '../lib/messages.js';
import { safeName } from '../lib/names.js';
import { SaveError } from '../lib/save.js';
import { openMoreDownloads, quotaBlock, signInForm } from './account.js';
import { button, el, note, progressBar, toast } from './dom.js';
import { bytes, duration } from './format.js';
import { folderButton, reasonText } from './gallery.js';
import { icon } from './icons.js';

// ── What the server's formats are called ─────────────────────────────────────

const VIDEO_TYPES = ['mp4', 'webm', 'mkv', 'mov', 'avi'];
const isAudio = format => format.type === 'audio' || !VIDEO_TYPES.includes(format.ext.toLowerCase());
const heightOf = format => (isAudio(format) ? 0 : parseInt(format.resolution, 10) || 0);

/** "1080p Full HD", or "Audio only (MP3)": the server's label without the codec, which helps nobody choose. */
export function formatName(format) {
  if (isAudio(format)) return t('audioOnly', { ext: format.ext.toUpperCase() });
  let label = String(format.label ?? '').replace(/\s*·\s*(?:H\.?26[45]|HEVC|VP0?9|AV0?1)\s*$/i, '').trim();
  if (getLanguage() === 'bn') {
    label = label
      .replace(/\bOriginal\b/, 'অরিজিনাল')
      .replace(/\bVery Low\b/, 'খুব কম')
      .replace(/\bMinimum\b/, 'সবচেয়ে কম')
      .replace(/\bMedium\b/, 'মাঝারি')
      .replace(/\bLow\b/, 'কম');
  }
  return label || format.resolution || format.ext.toUpperCase();
}

/** format_id → text key: the sharpest, 720p as the balanced one, and the smallest when there is a real choice. */
export function formatBadges(formats) {
  const videos = formats.filter(heightOf).sort((a, b) => heightOf(b) - heightOf(a));
  const badges = new Map();
  if (!videos.length) return badges;
  badges.set(videos[0].format_id, 'badgeBest');
  const middle = videos.find(format => heightOf(format) === 720);
  if (middle && middle !== videos[0]) badges.set(middle.format_id, 'badgeAdvised');
  const last = videos.at(-1);
  if (videos.length >= 3 && heightOf(last) <= 360) badges.set(last.format_id, 'badgeSmall');
  return badges;
}

/**
 * The title without what Facebook puts around it: "44K views · 429 reactions |
 * What it is about | Page name" → "What it is about".
 */
export function plainTitle({ title, uploader }) {
  const parts = String(title ?? '').split(/\s+\|\s+/).map(part => part.trim()).filter(Boolean);
  if (parts.length > 1 && /^[\d.,]+\s?[KMB]?\s+(?:views|reactions|likes|comments|shares)\b/i.test(parts[0])) parts.shift();
  if (parts.length > 1 && parts.at(-1) === uploader?.trim()) parts.pop();
  return parts.join(' | ');
}

const fileName = (title, extension) => `${safeName(title, { max: 80, fallback: 'video' })}.${extension}`;

/** Seconds a lookup usually takes; the server itself reports no progress. */
const USUAL_SECONDS = { youtube: 25, facebook: 6, instagram: 6 };
/** A finished file stays on the server for ten minutes; a little less, to be safe. */
const FILE_LIFE_MS = 9 * 60_000;

export class VideoView {
  /**
   * tools: { api, server, saver, account, onBusy(isBusy), onTitle(text),
   *          readDirect(signal) → what openFacebook() returns, onGallery(found), onProblem(problem) }
   * link: { url, platform }
   * direct: the video as read from Facebook's own page, when that has happened already
   * preferDirect: offer Facebook's own files first and the server second
   */
  constructor(tools, { link, direct = null, preferDirect = false }) {
    this.tools = tools;
    this.link = link;
    this.direct = direct;
    this.preferDirect = preferDirect;
    this.info = null;
    this.rows = [];
    this.running = null;
    this.message = null;
    this.note = null;
    this.node = el('section', { class: 'video' });
  }

  start() {
    if (this.preferDirect) this.goDirect();
    else this.goServer();
  }

  destroy() {
    this.controller?.abort();
    this.running?.controller.abort();
  }

  show(phase) {
    this.phase = phase;
    this.render();
  }

  render() {
    this.quota = null;
    const parts = { signIn: this.signInPart, lookup: this.lookupPart, list: this.listPart, reading: this.readingPart, direct: this.directPart, error: this.errorPart }[this.phase];
    this.node.replaceChildren(...[parts?.call(this)].flat().filter(Boolean));
  }

  /** Signed in or out, or a new count: here, in the header, or in another tab. */
  accountChanged() {
    const { account } = this.tools;
    if (this.phase === 'signIn' && account.signedIn) this.goServer();
    else if (this.phase === 'list' && !account.signedIn && !this.running) this.show('signIn');
    else if (this.quota) {
      this.quota.replaceChildren(...[quotaBlock(account)].filter(Boolean));
      if (this.rows.length && !this.running) this.renderRows();
    }
  }

  // ── Asking the server ──────────────────────────────────────────────────────

  async goServer() {
    const { account, server } = this.tools;
    if (!account.signedIn) return this.show('signIn');
    this.message = null;
    this.controller?.abort();
    const { signal } = (this.controller = new AbortController());
    this.lookup = { started: Date.now(), usual: USUAL_SECONDS[this.link.platform] ?? 15 };
    this.show('lookup');
    this.tick();
    const timer = setInterval(() => this.tick(), 200);
    try {
      this.info = await server.videoInfo(this.link.url, { token: account.token, signal });
    } catch (error) {
      clearInterval(timer);
      if (signal.aborted) return undefined;
      if (!(error instanceof ApiError)) throw error;
      return this.lookupFailed(error);
    }
    clearInterval(timer);
    if (signal.aborted) return undefined;
    this.title = plainTitle(this.info);
    this.rows = this.serverRows(this.info.formats ?? []);
    this.tools.onTitle(this.title);
    this.show('list');
    return undefined;
  }

  async lookupFailed(error) {
    const text = () => errorText(error, getLanguage());
    if (await this.tools.account.check(error)) {
      this.message = text;
      return this.show('signIn');
    }
    // About the account or the pace, not about this video: another way in would not be fair.
    const isRefused = [403, 429].includes(error.status) || ['offline', 'network'].includes(error.code);
    if (this.link.platform === 'facebook' && !isRefused) return this.goDirect({ serverFailed: true });
    this.message = text;
    return this.show('error');
  }

  tick() {
    if (this.phase !== 'lookup') return;
    const { started, usual } = this.lookup;
    const seconds = (Date.now() - started) / 1000;
    const percent = Math.floor(95 * (1 - Math.exp((-1.6 * seconds) / usual)));
    const stage = percent >= 80 ? 'lookup3' : percent >= 45 ? 'lookup2' : percent >= 15 ? 'lookup1' : 'lookup0';
    this.live.bar.set(percent);
    this.live.percent.textContent = `${percent}%`;
    if (this.live.stage.dataset.key !== stage) {
      this.live.stage.dataset.key = stage;
      this.live.stage.textContent = t(stage);
    }
    this.live.hint.textContent = t(seconds > usual * 2 ? 'lookupSlow' : this.link.platform === 'youtube' ? 'lookupYoutube' : 'lookupOther');
  }

  lookupPart() {
    this.live = { bar: progressBar(t('readingVideo')), percent: el('span', { class: 'lookup-percent' }), stage: el('span', { role: 'status' }), hint: el('p', { class: 'dim small' }) };
    return el(
      'div',
      { class: 'card status', 'aria-busy': 'true' },
      el('h2', {}, this.live.percent, ' ', this.live.stage),
      this.live.bar.node,
      this.live.hint,
      button(t('cancel'), { name: 'x', onclick: () => { this.controller.abort(); this.tools.onCancel(); } }),
    );
  }

  signInPart() {
    return el(
      'div',
      { class: 'card sign-in-card' },
      el('h2', {}, t('signInTitle')),
      el('p', { class: 'dim' }, t('signInWhy')),
      signInForm(this.tools.account, { message: this.message?.() }),
    );
  }

  errorPart() {
    return el(
      'div',
      { class: 'card status', role: 'alert' },
      icon('circle-alert', 'status-icon'),
      el('p', {}, this.message()),
      el('div', { class: 'status-actions' }, button(t('retry'), { name: 'refresh-cw', kind: 'primary', onclick: () => this.goServer() })),
    );
  }

  // ── The list of qualities ──────────────────────────────────────────────────

  serverRows(formats) {
    const badges = formatBadges(formats);
    const videos = formats.filter(format => !isAudio(format)).sort((a, b) => heightOf(b) - heightOf(a));
    return [...videos, ...formats.filter(isAudio)].map(format => {
      const size = String(format.filesize_human ?? '').trim();
      return {
        icon: isAudio(format) ? 'music' : 'video',
        name: () => formatName(format),
        badge: badges.get(format.format_id),
        details: () => [format.ext.toUpperCase(), !isAudio(format) && format.resolution, size && !/^unknown$/i.test(size) ? size : t('sizeUnknown')],
        run: row => this.runServer(row, format),
        state: { status: 'idle' },
      };
    });
  }

  summary({ thumbnail, title, owner, seconds }) {
    const broken = event => event.target.replaceWith(el('span', { class: 'tile-empty' }, icon('video')));
    return el(
      'div',
      { class: 'card summary' },
      el(
        'div',
        { class: 'summary-picture' },
        thumbnail && /^https:/i.test(thumbnail) ? el('img', { src: thumbnail, alt: '', referrerpolicy: 'no-referrer', onerror: broken }) : el('span', { class: 'tile-empty' }, icon('video')),
        duration(seconds) && el('span', { class: 'tile-time' }, duration(seconds)),
      ),
      el('div', {}, el('h2', { tabindex: '-1' }, title || t('untitledVideo')), el('p', { class: 'dim' }, [owner, PLATFORM_NAMES[this.link.platform]].filter(Boolean).join(' · '))),
    );
  }

  /** The heading and rows, shared by the server's list and Facebook's own files. */
  choices(...notes) {
    this.list = el('ul', { class: 'rows' });
    this.renderRows();
    return el('div', { class: 'card choices' }, el('h3', {}, t('chooseQuality')), notes, this.list);
  }

  listPart() {
    const { account } = this.tools;
    const { info } = this;
    this.quota = el('div', { class: 'card quota-card' }, quotaBlock(account));
    const main = this.rows.length
      ? this.choices(info.notice ? note('warn', serverText(info.notice, getLanguage())) : '')
      : el('div', { class: 'card status' }, icon('circle-alert', 'status-icon'), el('p', {}, t('noFormats')));
    return el(
      'div',
      { class: 'video-layout' },
      el('div', { class: 'video-side' }, this.summary({ thumbnail: info.thumbnail, title: this.title, owner: info.uploader, seconds: info.duration }), this.quota),
      el('div', {}, main, el('p', { class: 'dim small list-note' }, t('sizesNote'))),
    );
  }

  renderRows() {
    this.list.replaceChildren(...this.rows.map(row => this.rowNode(row)));
  }

  rowNode(row) {
    const { state } = row;
    const name = row.name();
    const isActive = state.status === 'active';
    let action;
    if (isActive) action = button(t('cancel'), { name: 'x', onclick: () => this.running.controller.abort() });
    else if (state.status === 'done') action = folderButton(this.tools.api, state.saved);
    else if (state.status === 'failed' && !state.canRetry) action = null;
    else {
      const again = state.status === 'failed';
      const isLocked = this.phase === 'list' && !row.file && this.tools.account.isUsedUp;
      action = button(t(again ? row.file ? 'saveAgain' : 'retry' : 'download'), {
        name: isLocked ? 'lock' : again ? 'refresh-cw' : 'download',
        kind: again ? 'outline' : 'primary',
        label: t('downloadOf', { name }),
        disabled: Boolean(this.running),
        title: this.running ? t('waitForOther') : null,
        onclick: () => row.run(row),
      });
    }
    if (isActive) {
      row.live = { bar: progressBar(name), text: el('p', { class: 'dim small', role: 'status' }) };
      this.drawProgress(row);
    }
    return el(
      'li',
      { class: `row is-${state.status}` },
      el('span', { class: `row-icon is-${row.icon}`, 'aria-hidden': 'true' }, icon(row.icon)),
      el(
        'div',
        { class: 'row-text' },
        el('p', { class: 'row-name' }, name, row.badge && el('span', { class: `badge ${row.badge}` }, t(row.badge))),
        el('p', { class: 'dim small' }, row.details().filter(Boolean).join(' · ')),
      ),
      el('div', { class: 'row-action' }, action),
      isActive && el('div', { class: 'row-below' }, row.live.bar.node, row.live.text),
      state.status === 'done' && el('div', { class: 'row-below' }, note('good', t('videoSaved'))),
      state.status === 'failed' && el('div', { class: 'row-below' }, note('bad', state.text())),
    );
  }

  drawProgress(row) {
    const { text, percent } = row.progress ?? { text: t('stageStarting'), percent: null };
    row.live.bar.set(percent);
    if (row.live.text.textContent !== text) row.live.text.textContent = text;
  }

  setProgress(row, text, percent = null) {
    row.progress = { text, percent };
    if (row.live) this.drawProgress(row);
  }

  /** Runs one row at a time and turns whatever happens into the row's state. */
  async run(row, work) {
    if (this.running) return;
    const controller = new AbortController();
    this.running = { row, controller };
    row.progress = null;
    row.state = { status: 'active' };
    this.tools.onBusy(true);
    this.renderRows();
    try {
      row.state = { status: 'done', saved: await work(controller.signal) };
    } catch (error) {
      row.state = await this.failure(row, error);
    }
    this.running = null;
    row.live = null;
    this.tools.onBusy(false);
    if (this.phase === 'list' && !this.tools.account.signedIn) this.show('signIn');
    else if (this.list.isConnected) this.renderRows();
  }

  async failure(row, error) {
    if (error.name === 'AbortError') {
      toast(t('stopped'));
      return { status: 'idle' };
    }
    if (error instanceof SaveError) return { status: 'failed', canRetry: true, text: () => `${t('nothingSaved')} ${reasonText(error.code)}`.trim() };
    if (!(error instanceof ApiError)) {
      console.error(error);
      return { status: 'failed', canRetry: true, text: () => t('unexpected') };
    }
    const text = () => errorText(error, getLanguage());
    if (await this.tools.account.check(error)) this.message = text;
    else if (error.isDailyLimit || error.code === 'auth') await this.tools.account.refresh({ force: true });
    return { status: 'failed', canRetry: !error.isDailyLimit && ![400, 403, 422].includes(error.status), text };
  }

  runServer(row, format) {
    const { account, server, saver } = this.tools;
    const isReady = row.file && Date.now() - row.file.since < FILE_LIFE_MS;
    if (!isReady && account.isUsedUp) return openMoreDownloads(account);
    return this.run(row, async signal => {
      if (!isReady) {
        row.file = null;
        const { token, usage } = await server.download({
          url: this.link.url,
          format,
          source: this.info.source,
          token: account.token,
          signal,
          onProgress: event => this.setProgress(row, ...this.describe(event, isAudio(format))),
        });
        // Kept until it is on disk: saving again needs no second download.
        row.file = { token, since: Date.now() };
        await account.setUsage(usage);
      }
      this.setProgress(row, t('stageWriting'));
      const name = fileName(this.title, format.ext.toLowerCase());
      const saved = await saver.save({ url: server.fileUrl(row.file.token), name, signal, onProgress: progress => this.showWriting(row, progress) });
      row.file = null;
      return saved;
    });
  }

  showWriting(row, { received, total }) {
    const text = received && total ? `${t('stageWriting')} ${t('ofTotal', { done: bytes(received), total: bytes(total) })}` : t('stageWriting');
    this.setProgress(row, text, total ? (received / total) * 100 : null);
  }

  /** A progress event of the server as [text, percent]. */
  describe(event, audio) {
    if (event.status === 'queued') return [t('stageQueued', { position: event.position ?? 1 })];
    if (event.status === 'starting') return [t('stageStarting')];
    if (event.status === 'merging') return [t(audio ? 'stageConverting' : 'stageMerging')];
    const percent = Math.max(0, Math.min(100, Math.round(event.percent ?? 0)));
    const parts = [
      `${percent}%`,
      event.speed,
      event.eta && event.eta !== '--:--' && t('timeLeft', { time: event.eta }),
      event.total_fmt && event.total_fmt !== '?' && t('ofTotal', { done: event.downloaded_fmt, total: event.total_fmt }),
    ];
    return [parts.filter(Boolean).join(' · '), percent];
  }

  // ── Straight from Facebook ─────────────────────────────────────────────────

  /** `serverFailed`: the server was asked for this video and could not get it. */
  async goDirect({ serverFailed = false } = {}) {
    // Who only opened a link gets the video either way: nothing went wrong for them,
    // so nothing is said. Who pressed "More qualities" has to hear that there are none.
    this.note = this.preferDirect ? (serverFailed ? 'directFallback' : 'directNote') : null;
    if (!this.direct) {
      this.controller?.abort();
      const { signal } = (this.controller = new AbortController());
      this.show('reading');
      let found;
      try {
        found = await this.tools.readDirect(signal);
      } catch (error) {
        if (signal.aborted) return undefined;
        if (!(error instanceof FacebookProblem)) throw error;
        // Facebook's own reason ("sign in to Facebook") says more than the server's.
        return this.tools.onProblem(error);
      }
      if (signal.aborted) return undefined;
      if (found.kind === 'gallery') return this.tools.onGallery(found);
      this.direct = found.item;
    }
    this.rows = this.directRows();
    this.tools.onTitle(this.direct.title || this.direct.owner);
    this.show('direct');
    return this.measure();
  }

  directRows() {
    const { hd, sd } = this.direct;
    return [hd && ['qualityHd', hd], sd && ['qualitySd', sd]].filter(Boolean).map(([key, url]) => ({
      icon: 'video',
      url,
      size: null,
      name: () => t(key),
      details() {
        return ['MP4', this.size ? bytes(this.size) : t('sizeUnknown')];
      },
      run: row => this.runDirect(row),
      state: { status: 'idle' },
    }));
  }

  /** Asks Facebook's file server how large the files are. Without an answer the size stays unknown. */
  async measure() {
    await Promise.all(
      this.rows.map(async row => {
        try {
          const response = await fetch(row.url, { method: 'HEAD', credentials: 'omit', signal: AbortSignal.timeout(10_000) });
          row.size = response.ok ? Number(response.headers.get('content-length')) || null : null;
        } catch {
          row.size = null;
        }
      }),
    );
    if (this.phase === 'direct' && !this.running) this.renderRows();
  }

  runDirect(row) {
    const name = fileName(this.direct.title || this.direct.owner, 'mp4');
    return this.run(row, signal => {
      this.setProgress(row, t('stageWriting'));
      return this.tools.saver.save({ url: row.url, name, signal, onProgress: progress => this.showWriting(row, progress) });
    });
  }

  readingPart() {
    const bar = progressBar(t('readingVideo'));
    bar.set(null);
    return el(
      'div',
      { class: 'card status', 'aria-busy': 'true' },
      el('h2', { role: 'status' }, t('readingVideo')),
      bar.node,
      button(t('cancel'), { name: 'x', onclick: () => { this.controller.abort(); this.tools.onCancel(); } }),
    );
  }

  directPart() {
    const { thumb, title, owner, duration: seconds } = this.direct;
    return el(
      'div',
      { class: 'video-layout' },
      el('div', { class: 'video-side' }, this.summary({ thumbnail: thumb, title, owner, seconds })),
      el(
        'div',
        {},
        this.choices(this.note && note(this.note === 'directFallback' ? 'warn' : 'info', t(this.note))),
        this.preferDirect && el('div', { class: 'card more-qualities' }, button(t('moreQualities'), { name: 'video', onclick: () => this.goServer() }), el('p', { class: 'dim small' }, t('viaServer'))),
      ),
    );
  }
}
