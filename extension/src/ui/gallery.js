// gallery.js: the photos and videos of a post or album: choose, look closer, save.

import { t } from '../lib/i18n.js';
import { extensionOf, numberName, sniffExtension, sourceName } from '../lib/names.js';
import { makePdf } from '../lib/pdf.js';
import { SaveError, fetchFile, inParallel, toPdfPage } from '../lib/save.js';
import { ZIP_LIMIT, makeZip } from '../lib/zip.js';
import { button, el, note, openDialog, outLink, progressBar, toast } from './dom.js';
import { bytes, day, duration } from './format.js';
import { icon } from './icons.js';

/** What to tell the user about a failed file, or nothing when the code says nothing useful. */
export function reasonText(code = '') {
  if (code === 'SERVER_FORBIDDEN' || code === 'SERVER_410') return t('reasonExpired');
  if (code === 'FILE_NO_SPACE') return t('reasonNoSpace');
  if (code === 'USER_CANCELED') return t('reasonCanceled');
  return /^(?:NETWORK|SERVER)_/.test(code) ? t('reasonNetwork') : '';
}

/** Opens the browser's Downloads folder at a saved file, where the browser can. */
export function folderButton(api, saved) {
  if (!saved || !api.downloads?.show) return null;
  return button(t('showInFolder'), { name: 'folder-open', kind: 'ghost', onclick: () => api.downloads.show(saved.id) });
}

const isVideo = item => item.type === 'video';

export class GalleryView {
  /**
   * tools: { api, saver, onBusy(isBusy), onAlbum(album) }
   * found: what openFacebook() returned: { source, items, expected, complete, reason, missing, album }
   */
  constructor(tools, found) {
    this.tools = tools;
    this.found = found;
    this.entries = found.items.map((item, index) => ({ item, index }));
    this.picked = new Set(found.items.map(item => item.id));
    this.filter = 'all';
    this.quality = 'hd';
    this.job = null;
    this.outcome = null;
    /** Files already fetched for an archive that is not saved yet, so that a retry doesn't start over. */
    this.fetched = new Map();
    this.node = el('section', { class: 'gallery' });
    this.render();
  }

  destroy() {
    this.job?.controller.abort();
    this.fetched.clear();
    this.viewer?.close();
  }

  get counts() {
    const videos = this.found.items.filter(isVideo).length;
    return { photos: this.found.items.length - videos, videos };
  }

  get title() {
    const { source } = this.found;
    return source.title || source.author || t(this.found.isAlbum ? 'untitledAlbum' : 'untitledPost');
  }

  /** The entries behind the current filter. */
  get shown() {
    return this.entries.filter(({ item }) => this.filter === 'all' || isVideo(item) === (this.filter === 'videos'));
  }

  get chosen() {
    return this.entries.filter(({ item }) => this.picked.has(item.id));
  }

  nameOf({ item, index }) {
    return t(isVideo(item) ? 'itemVideo' : 'itemPhoto', { number: index + 1 });
  }

  fileOf(item) {
    return isVideo(item) ? item[this.quality] ?? item.hd ?? item.sd : item.src;
  }

  // ── Drawing ────────────────────────────────────────────────────────────────

  render() {
    this.tiles = new Map();
    this.grid = el('ul', { class: this.entries.length === 1 ? 'grid is-single' : 'grid' });
    this.toolbar = el('div', { class: 'toolbar' });
    this.bar = el('div', { class: 'action-bar' });
    this.node.replaceChildren(this.heading(), ...(this.entries.length > 1 ? [this.toolbar] : []), this.grid, this.bar);
    this.renderToolbar();
    this.renderGrid();
    this.renderBar();
  }

  heading() {
    const { source, album, complete } = this.found;
    const when = day(source.time);
    return el(
      'header',
      { class: 'card gallery-head' },
      el(
        'div',
        { class: 'gallery-title' },
        el('h2', { tabindex: '-1' }, this.title),
        el('p', { class: 'dim' }, [source.title && source.author, when, t('media', this.counts)].filter(Boolean).join(' · ')),
      ),
      outLink(t('viewPost'), source.url, { name: 'external-link', kind: 'ghost' }),
      source.text && el('p', { class: 'post-text' }, source.text.trim().replace(/\s*\n\s*/g, '\n')),
      this.entries.length > 1 && complete && note('good', t('allFound')),
      !complete && note('warn', this.shortfall()),
      album && el('p', { class: 'album-offer' }, icon('images'), el('span', {}, t('albumOffer')), button(t('albumOpen'), { onclick: () => this.tools.onAlbum(album) })),
    );
  }

  /** Why not everything is here. */
  shortfall() {
    const { items, missing, reason } = this.found;
    const key = { stopped: 'partStopped', blocked: 'partBlocked', limit: 'partLimit', unconfirmed: 'partUnconfirmed', missing: 'partMissing' }[reason] ?? 'partOther';
    return t(key, { found: items.length, total: items.length + missing });
  }

  renderToolbar() {
    const { photos, videos } = this.counts;
    const shown = this.shown;
    const picked = shown.filter(({ item }) => this.picked.has(item.id)).length;
    this.all = el('input', { type: 'checkbox', checked: picked === shown.length, onchange: event => this.pickAll(event.target.checked) });
    this.all.indeterminate = picked > 0 && picked < shown.length;
    this.count = el('span', { class: 'dim', 'aria-live': 'polite' }, this.countText());

    const chip = (key, label, number) =>
      button(`${label} ${number}`, { kind: 'chip', 'aria-pressed': String(this.filter === key), onclick: () => this.setFilter(key) });
    const hasChoice = this.found.items.some(item => item.hd && item.sd);
    this.toolbar.replaceChildren(
      el('label', { class: 'pick-all' }, this.all, el('span', {}, t('selectAll'))),
      this.count,
      photos && videos
        ? el('div', { class: 'chips' }, chip('all', t('filterAll'), photos + videos), chip('photos', t('filterPhotos'), photos), chip('videos', t('filterVideos'), videos))
        : '',
      hasChoice
        ? el(
            'div',
            { class: 'chips', role: 'group', 'aria-label': t('videoQuality') },
            el('span', { class: 'dim' }, t('videoQuality')),
            ['hd', 'sd'].map(quality =>
              button(quality.toUpperCase(), {
                kind: 'chip',
                'aria-pressed': String(this.quality === quality),
                onclick: () => {
                  this.quality = quality;
                  this.renderToolbar();
                },
              }),
            ),
          )
        : '',
    );
  }

  countText() {
    return t('selected', { count: this.picked.size, total: this.entries.length });
  }

  renderGrid() {
    this.tiles.clear();
    this.grid.replaceChildren(...this.shown.map(entry => this.tile(entry)));
  }

  tile(entry) {
    const { item, index } = entry;
    const name = this.nameOf(entry);
    const alone = this.entries.length === 1;
    const picture = item.thumb ?? item.src;
    const empty = () => el('span', { class: 'tile-empty' }, icon(isVideo(item) ? 'video' : 'image'));
    const image = picture
      ? el('img', { src: alone ? item.src ?? picture : picture, alt: item.alt, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: event => event.target.replaceWith(empty()) })
      : empty();
    const time = isVideo(item) && el('span', { class: 'tile-time' }, icon('play'), duration(item.duration));
    const enlarge = button('', { name: isVideo(item) ? 'play' : 'maximize-2', label: t('enlarge', { name }), kind: 'icon', onclick: () => this.openViewer(entry) });
    if (alone) return el('li', { class: 'tile is-picked' }, el('div', { class: 'tile-view' }, image, time, enlarge));

    const box = el('input', { type: 'checkbox', checked: this.picked.has(item.id), 'aria-label': t('choose', { name }), onchange: event => this.pick(item, event.target.checked) });
    const node = el(
      'li',
      { class: `tile ${this.picked.has(item.id) ? 'is-picked' : ''}` },
      el('label', { class: 'tile-view' }, image, box, time),
      el(
        'div',
        { class: 'tile-foot' },
        el('span', {}, String(index + 1)),
        enlarge,
        button('', { name: 'download', label: t('saveOne', { name }), kind: 'icon', onclick: () => this.save('files', [entry]) }),
      ),
    );
    this.tiles.set(item.id, { node, box });
    return node;
  }

  /** The bar at the bottom: what is running or how it went, and the ways to save. */
  renderBar() {
    const { job, outcome } = this;
    if (job) {
      job.bar ??= progressBar(t('packing'));
      job.label = el('span', {}, job.text);
      this.bar.replaceChildren(
        el('div', { class: 'job' }, el('p', { class: 'job-text', role: 'status' }, job.label), job.bar.node),
        button(t('cancel'), { name: 'x', onclick: () => job.controller.abort() }),
      );
      return;
    }
    const alone = this.entries.length === 1;
    const photos = this.chosen.filter(({ item }) => !isVideo(item)).length;
    const none = !this.chosen.length;
    const pdf = this.counts.photos > 0 && button(t('savePdf'), { name: 'file-text', disabled: !photos, onclick: () => this.save('pdf') });
    this.bar.replaceChildren(
      outcome
        ? el('div', { class: 'outcome' }, note(outcome.tone, outcome.text()), el('div', { class: 'outcome-actions' }, folderButton(this.tools.api, outcome.saved), outcome.retry && button(t(outcome.retryLabel), { name: 'refresh-cw', onclick: outcome.retry })))
        : '',
      el(
        'div',
        { class: 'save-buttons' },
        alone ? '' : el('span', { class: 'bar-count' }, this.countText()),
        button(t(!alone ? 'saveSeparate' : photos ? 'savePhoto' : 'download'), { name: 'download', kind: 'primary', disabled: none, onclick: () => this.save('files') }),
        alone ? '' : button(t('saveZip'), { name: 'file-archive', disabled: none, onclick: () => this.save('zip') }),
        pdf,
      ),
    );
  }

  // ── Choosing ───────────────────────────────────────────────────────────────

  setFilter(filter) {
    this.filter = filter;
    this.renderToolbar();
    this.renderGrid();
  }

  pick(item, isPicked) {
    if (isPicked) this.picked.add(item.id);
    else this.picked.delete(item.id);
    this.showPicked();
  }

  pickAll(isPicked) {
    for (const { item } of this.shown) {
      if (isPicked) this.picked.add(item.id);
      else this.picked.delete(item.id);
    }
    this.showPicked();
  }

  showPicked() {
    for (const [id, { node, box }] of this.tiles) {
      box.checked = this.picked.has(id);
      node.classList.toggle('is-picked', box.checked);
    }
    const shown = this.shown;
    const picked = shown.filter(({ item }) => this.picked.has(item.id)).length;
    this.all.checked = picked === shown.length;
    this.all.indeterminate = picked > 0 && picked < shown.length;
    this.count.textContent = this.countText();
    if (!this.job) this.renderBar();
  }

  // ── A closer look ──────────────────────────────────────────────────────────

  openViewer(entry) {
    const list = this.shown;
    let at = list.indexOf(entry);
    const stage = el('div', { class: 'viewer-stage' });
    const foot = el('footer', { class: 'viewer-foot' });
    const show = step => {
      at = (at + step + list.length) % list.length;
      const { item } = list[at];
      const name = this.nameOf(list[at]);
      stage.replaceChildren(
        isVideo(item)
          ? el('video', { src: this.fileOf(item), poster: item.thumb, controls: true, autoplay: true, playsinline: true })
          : el('img', { src: item.src, alt: item.alt || name, referrerpolicy: 'no-referrer' }),
      );
      dialog.querySelector('h2').textContent = list.length > 1 ? `${name} / ${this.entries.length}` : name;
      foot.replaceChildren(
        ...(list.length > 1 ? [button(t('previous'), { name: 'chevron-left', onclick: () => show(-1) }), button(t('next'), { name: 'chevron-right', onclick: () => show(1) })] : []),
        el('span', { class: 'dim' }, item.width && item.height ? `${item.width} × ${item.height}` : ''),
        this.entries.length > 1
          ? el('label', { class: 'pick-all' }, el('input', { type: 'checkbox', checked: this.picked.has(item.id), onchange: event => this.pick(item, event.target.checked) }), el('span', {}, t('pickThis')))
          : '',
        button(t('saveThis'), { name: 'download', kind: 'primary', onclick: () => { dialog.close(); this.save('files', [list[at]]); } }),
      );
    };
    const dialog = openDialog('dialog-viewer', '', stage, foot);
    dialog.addEventListener('keydown', event => {
      // In a playing video the arrow keys belong to the video.
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (step && list.length > 1 && event.target.tagName !== 'VIDEO') show(step);
    });
    dialog.addEventListener('close', () => {
      stage.replaceChildren();
      this.viewer = null;
    });
    this.viewer = dialog;
    show(0);
  }

  // ── Saving ─────────────────────────────────────────────────────────────────

  /** kind: 'files' (one download each), 'zip' or 'pdf'. */
  async save(kind, entries = this.chosen) {
    if (this.job) return toast(t('waitForOther'));
    let wanted = entries;
    if (kind === 'pdf') {
      wanted = entries.filter(({ item }) => !isVideo(item));
      if (wanted.length < entries.length) toast(t('pdfPhotosOnly'));
    }
    if (!wanted.length) return toast(t('chooseSome'), 'warn');

    const job = { kind, total: wanted.length, saved: 0, controller: new AbortController(), text: '' };
    this.job = job;
    this.outcome = null;
    this.tools.onBusy(true);
    this.progress(job, 0);
    this.renderBar();
    try {
      this.outcome = await (kind === 'files' ? this.saveFiles(wanted, job) : this.saveArchive(wanted, job));
      if (this.outcome.tone === 'good') this.fetched.clear();
    } catch (error) {
      this.outcome = this.failure(error, job, () => this.save(kind, wanted));
    }
    this.job = null;
    this.tools.onBusy(false);
    this.renderBar();
    return undefined;
  }

  progress(job, done, extra = '') {
    job.text = t(job.kind === 'files' ? 'savingFiles' : 'fetching', { done, total: job.total }) + extra;
    if (job.label) job.label.textContent = job.text;
    job.bar ??= progressBar(t('packing'));
    job.bar.set(job.total > 1 || done ? (done / job.total) * 100 : null);
  }

  /** What a stopped or broken job leaves on the bar. */
  failure(error, job, retry) {
    if (job.tooLarge || error instanceof RangeError) return { tone: 'bad', text: () => t('tooLargeForZip') };
    if (error.name === 'AbortError') {
      return { tone: 'info', text: () => [t('stopped'), job.saved ? t('savedFiles', { count: job.saved }) : ''].join(' ').trim() };
    }
    if (!(error instanceof SaveError)) console.error(error);
    return { tone: 'bad', text: () => `${t('nothingSaved')} ${reasonText(error.code)}`.trim(), retry, retryLabel: 'retry' };
  }

  /** The outcome when some files could not be fetched or saved. */
  partial(failed, saved, retry) {
    const code = failed.find(entry => reasonText(entry.code))?.code;
    const numbers = failed.map(({ entry }) => entry.index + 1).sort((a, b) => a - b).join(', ');
    return { tone: 'warn', saved, text: () => `${t('someFailed', { numbers })} ${reasonText(code)}`.trim(), retry, retryLabel: 'retryFailed' };
  }

  async saveFiles(entries, job) {
    const base = sourceName(this.found.source);
    const folder = `UniStream/${base}`;
    const alone = entries.length === 1;
    const files = entries.map(entry => {
      const url = this.fileOf(entry.item);
      const number = numberName(entry.index, this.entries.length);
      const name = !alone ? `${folder}/${number}` : this.entries.length > 1 ? `${base} ${number}` : base;
      return { entry, url, name: `${name}.${extensionOf(url, entry.item.type)}` };
    });
    const { saved, failed, last } = await this.tools.saver.saveAll(files, {
      signal: job.controller.signal,
      onProgress: progress => {
        job.saved = progress.saved;
        this.progress(job, progress.saved + progress.failed);
      },
      // One file, perhaps a long video: show how far it is itself.
      onBytes: alone
        ? (_, { received, total }) => {
            job.label.textContent = total ? t('ofTotal', { done: bytes(received), total: bytes(total) }) : bytes(received);
            job.bar.set(total ? (received / total) * 100 : null);
          }
        : undefined,
    });
    const broken = failed.map(({ file, code }) => ({ entry: file.entry, code }));
    const retry = () => this.save('files', broken.map(({ entry }) => entry));
    if (!saved) throw new SaveError(broken.find(({ code }) => reasonText(code))?.code ?? broken[0].code);
    if (broken.length) return this.partial(broken, last, retry);
    return {
      tone: 'good',
      saved: last,
      text: () => (alone ? `${t('savedOne')} ${t('savedDownloads')}` : `${t('savedFiles', { count: saved })} ${t('savedWhere', { folder })}`),
    };
  }

  async saveArchive(entries, job) {
    const { signal } = job.controller;
    const failed = [];
    let done = 0;
    let size = entries.reduce((sum, { item }) => sum + (this.fetched.get(this.fileOf(item))?.size ?? 0), 0);
    await inParallel(entries, 4, async entry => {
      const url = this.fileOf(entry.item);
      if (!this.fetched.has(url)) {
        try {
          const blob = await fetchFile(url, {
            signal,
            onBytes: count => {
              size += count;
              if (job.kind === 'zip' && size > ZIP_LIMIT) {
                job.tooLarge = true;
                job.controller.abort();
              }
              this.progress(job, done, ` · ${bytes(size)}`);
            },
          });
          this.fetched.set(url, blob);
        } catch (error) {
          if (!(error instanceof SaveError)) throw error;
          failed.push({ entry, code: error.code });
        }
      }
      done += 1;
      this.progress(job, done, size ? ` · ${bytes(size)}` : '');
    });

    const got = entries.map(entry => ({ entry, blob: this.fetched.get(this.fileOf(entry.item)) })).filter(({ blob }) => blob);
    if (!got.length) throw new SaveError(failed.find(({ code }) => reasonText(code))?.code ?? failed[0].code);
    job.label.textContent = t('packing');
    job.bar.set(null);
    const base = sourceName(this.found.source);
    let blob;
    let count = got.length;
    if (job.kind === 'zip') {
      const files = await Promise.all(got.map(async ({ entry, blob: file }) => ({ name: `${numberName(entry.index, this.entries.length)}.${await sniffExtension(file)}`, blob: file })));
      blob = await makeZip(files);
    } else {
      const pages = [];
      for (const { entry, blob: file } of got) {
        signal.throwIfAborted();
        const page = await toPdfPage(file).catch(() => null);
        if (page) pages.push(page);
        else failed.push({ entry, code: 'BAD_PICTURE' });
      }
      if (!pages.length) throw new SaveError('BAD_PICTURE');
      count = pages.length;
      blob = makePdf(pages, base);
    }
    const saved = await this.tools.saver.save({ blob, name: `${base}.${job.kind}`, signal });
    if (failed.length) return this.partial(failed, saved, () => this.save(job.kind, entries));
    return { tone: 'good', saved, text: () => `${t(job.kind === 'zip' ? 'savedZip' : 'savedPdf', { count })} ${t('savedDownloads')}` };
  }
}
