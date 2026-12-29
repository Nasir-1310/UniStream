// status.js: what the page shows while Facebook is being read, and when that fails.

import { t } from '../lib/i18n.js';
import { button, el, outLink, progressBar } from './dom.js';
import { icon } from './icons.js';

/** Reading a post, video or album. `title` is a text key. */
export class LoadingView {
  constructor({ title, hint = null, onStop }) {
    this.title = title;
    this.hint = hint;
    this.onStop = onStop;
    this.progress = { found: 0, ready: 0, expected: null };
    this.node = el('section', { class: 'card status', 'aria-busy': 'true' });
    this.render();
  }

  render() {
    this.count = el('p', { class: 'dim', role: 'status' });
    this.bar = progressBar(t(this.title));
    this.stop = button(t('cancel'), { name: 'x', onclick: () => this.onStop() });
    this.node.replaceChildren(el('h2', {}, t(this.title)), this.count, this.bar.node, this.hint ? el('p', { class: 'dim small' }, t(this.hint)) : '', this.stop);
    this.update(this.progress);
  }

  /** Once something is found, stopping shows it instead of throwing it away. */
  update(progress) {
    this.progress = progress;
    const { ready, expected } = progress;
    const total = expected && expected > 1 ? expected : null;
    this.count.textContent = ready ? t('collected', { ready, expected: total }) : '';
    this.bar.set(total ? (ready / total) * 100 : null);
    this.stop.lastChild.textContent = t(ready > 1 ? 'stopAndShow' : 'cancel');
  }

  destroy() {}
}

/** Problems for which looking at the post on Facebook itself helps. */
const OPENABLE = new Set(['login', 'checkpoint', 'hidden', 'nodata', 'unspecific']);

/** Why nothing can be shown, and what to do about it. `kind` is a FacebookProblem's. */
export class ProblemView {
  constructor({ kind, link, onRetry, onWalk = null }) {
    Object.assign(this, { kind, link, onRetry, onWalk });
    this.node = el('section', { class: 'card status', role: 'alert' });
    this.render();
  }

  render() {
    const { kind } = this;
    const key = `problem${kind[0].toUpperCase()}${kind.slice(1)}`;
    const text = kind === 'unspecific' ? t('openPostFirst') : kind === 'nodata' && !this.onWalk ? t('problemNodataShort') : t(key);
    const isLogin = kind === 'login' || kind === 'checkpoint';
    this.node.replaceChildren(
      icon('circle-alert', 'status-icon'),
      el('h2', { tabindex: '-1' }, t(`${key}Title`)),
      el('p', {}, text),
      el(
        'div',
        { class: 'status-actions' },
        this.onWalk && kind === 'nodata' ? button(t('walkInTab'), { name: 'images', kind: 'primary', onclick: this.onWalk }) : '',
        OPENABLE.has(kind) ? outLink(t('openOnFacebook'), this.link, { name: 'external-link', kind: isLogin ? 'primary' : 'outline' }) : '',
        kind === 'empty' || kind === 'unspecific' ? '' : button(t('retry'), { name: 'refresh-cw', onclick: this.onRetry }),
      ),
    );
  }

  destroy() {}
}
