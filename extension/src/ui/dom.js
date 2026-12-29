// dom.js: small helpers for building the page. Texts always go in as text,
// never as HTML, so nothing from a post or video title can run or restyle anything.

import { t } from '../lib/i18n.js';
import { icon } from './icons.js';

/**
 * el('button', { class: 'btn', onclick: start }, 'Go')
 * Values that are false, null or undefined are left out, in attributes and children.
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === false || value === null || value === undefined) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'class') node.className = value;
    else if (name === 'checked' || name === 'value' || name === 'muted') node[name] = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter(child => child !== false && child !== null && child !== undefined && child !== ''));
  return node;
}

/** A button with an icon. `label` is for buttons whose text alone doesn't say enough. */
export function button(text, { name, label, kind = 'outline', type = 'button', ...props } = {}) {
  return el('button', { type, class: `btn btn-${kind}`, 'aria-label': label, title: text ? props.title : label, ...props }, name && icon(name), text && el('span', {}, text));
}

/** A link to a page outside the extension, in a new tab. */
export function outLink(text, href, { name, kind, ...props } = {}) {
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: kind ? `btn btn-${kind}` : 'link', ...props }, name && icon(name), el('span', {}, text));
}

const NOTE_ICONS = { info: 'info', good: 'circle-check', warn: 'triangle-alert', bad: 'circle-alert' };

/** A line of information with an icon. tone: 'info', 'good', 'warn' or 'bad'. */
export function note(tone, ...content) {
  return el('p', { class: `note note-${tone}`, role: tone === 'bad' ? 'alert' : null }, icon(NOTE_ICONS[tone]), el('span', {}, content));
}

/** A progress bar. `set(null)` shows that something runs without saying how far it is. */
export function progressBar(label) {
  const fill = el('div', { class: 'bar-fill' });
  const node = el('div', { class: 'bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill);
  return {
    node,
    set(percent) {
      const known = typeof percent === 'number' && Number.isFinite(percent);
      node.classList.toggle('is-unknown', !known);
      if (!known) return node.removeAttribute('aria-valuenow');
      const value = Math.max(0, Math.min(100, percent));
      fill.style.width = `${value}%`;
      return node.setAttribute('aria-valuenow', String(Math.round(value)));
    },
  };
}

/** Small messages at the bottom of the page. */
export function toast(text, tone = 'info') {
  const box = document.getElementById('toasts');
  const item = el('div', { class: `toast toast-${tone}` }, icon(NOTE_ICONS[tone]), el('span', {}, text));
  box.append(item);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => item.remove(), 5000);
}

/**
 * Shows a modal window and takes it off the page once closed. Escape, the ✕
 * and a click beside it all close it.
 */
export function openDialog(className, title, ...content) {
  const heading = el('h2', { id: 'dialog-title' }, title);
  const close = button('', { name: 'x', label: t('close'), kind: 'icon', onclick: () => dialog.close() });
  const dialog = el('dialog', { class: `dialog ${className}`, 'aria-labelledby': 'dialog-title' }, el('div', { class: 'dialog-box' }, el('header', {}, heading, close), content));
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** Writes the current language into everything marked with data-t, data-t-label or data-t-placeholder. */
export function translatePage(root = document) {
  for (const node of root.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t);
  for (const node of root.querySelectorAll('[data-t-label]')) {
    node.setAttribute('aria-label', t(node.dataset.tLabel));
    if (node.matches('button')) node.title = t(node.dataset.tLabel);
  }
}
