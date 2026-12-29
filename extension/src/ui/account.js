// account.js: the UniStream account: who is signed in, today's limit, and the
// parts of the page that show them.

import { CONFIG } from '../config.js';
import { ApiError, normalizeLogin } from '../lib/api.js';
import { getLanguage, t } from '../lib/i18n.js';
import { errorText } from '../lib/messages.js';
import { button, el, note, openDialog, outLink, toast } from './dom.js';
import { resetTime, timeUntil } from './format.js';
import { icon } from './icons.js';

const REFRESH_EVERY_MS = 60_000;

const countOf = user => `${user?.usage?.used} of ${user?.usage?.limit}`;

/**
 * The session, kept in the extension's own storage and shared by all its tabs.
 * Fires 'change' whenever the user, the limit or being signed in changes.
 */
export class Account extends EventTarget {
  constructor({ api, server }) {
    super();
    this.store = api.storage.local;
    this.server = server;
    this.token = null;
    this.user = null;
    this.checkedAt = 0;
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.session) return;
      const session = changes.session.newValue;
      // Signed in or out in another tab, or a download there changed the count.
      if (session?.token !== (this.token ?? undefined)) this.use(session);
      else if (session && countOf(session.user) !== countOf(this.user)) {
        this.user = session.user;
        this.changed();
      }
    });
  }

  get signedIn() {
    return Boolean(this.token);
  }

  /** { used, limit, remaining, resets_at, timezone } or null. `limit` null means unlimited. */
  get usage() {
    return this.user?.usage ?? null;
  }

  /** True when the server would refuse another download today. */
  get isUsedUp() {
    const { usage } = this;
    return Boolean(usage && usage.limit !== null && this.left <= 0);
  }

  get left() {
    const { usage } = this;
    if (!usage || usage.limit === null) return Infinity;
    // Past the reset time the old count no longer holds.
    if (Date.parse(usage.resets_at) <= Date.now()) return usage.limit;
    return Math.max(0, usage.remaining ?? usage.limit - usage.used);
  }

  use(session) {
    this.token = session?.token ?? null;
    this.user = this.token ? session.user ?? null : null;
    this.checkedAt = 0;
    this.changed();
  }

  changed() {
    clearTimeout(this.resetTimer);
    const wait = Date.parse(this.usage?.resets_at) - Date.now();
    if (wait > 0 && wait < 2 ** 31) this.resetTimer = setTimeout(() => this.refresh({ force: true }), wait + 1500);
    this.dispatchEvent(new Event('change'));
  }

  async load() {
    const { session } = await this.store.get('session');
    if (session?.token) this.use(session);
  }

  save() {
    return this.store.set({ session: { token: this.token, user: this.user } });
  }

  /** Rejects with an ApiError when the server says no. */
  async signIn(login, password) {
    const { token, user } = await this.server.login(login, password);
    this.use({ token, user });
    await this.save();
    this.refresh({ force: true });
  }

  async signOut() {
    this.use(null);
    await this.store.remove('session');
  }

  /** Asks the server for the current limit, at most once a minute unless forced. */
  async refresh({ force = false } = {}) {
    if (!this.token || (!force && Date.now() - this.checkedAt < REFRESH_EVERY_MS)) return;
    this.checkedAt = Date.now();
    const { token } = this;
    try {
      const { user } = await this.server.me(token);
      if (this.token !== token) return;
      this.user = user;
      this.changed();
      await this.save();
    } catch (error) {
      if (this.token === token) await this.check(error);
    }
  }

  /** Signs out when the server no longer accepts the session. True when it did. */
  async check(error) {
    if (!(error instanceof ApiError) || error.status !== 401) return false;
    await this.signOut();
    return true;
  }

  async setUsage(usage) {
    if (!usage || !this.user) return;
    this.user = { ...this.user, usage };
    this.changed();
    await this.save();
  }
}

// ── Signing in ───────────────────────────────────────────────────────────────

let forms = 0;

/** `message`: why signing in is needed again. `onDone` runs after signing in. */
export function signInForm(account, { message = '', onDone = () => {} } = {}) {
  forms += 1;
  const id = name => `sign-in-${forms}-${name}`;
  const login = el('input', { id: id('login'), class: 'input', name: 'username', type: 'text', inputmode: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', placeholder: 'you@example.com / 01XXXXXXXXX' });
  const password = el('input', { id: id('password'), class: 'input', name: 'password', type: 'password', autocomplete: 'current-password' });
  const show = button('', {
    name: 'eye',
    label: t('showPassword'),
    kind: 'icon',
    onclick: () => {
      const hidden = password.type === 'password';
      password.type = hidden ? 'text' : 'password';
      const label = t(hidden ? 'hidePassword' : 'showPassword');
      show.setAttribute('aria-label', label);
      show.title = label;
      show.replaceChildren(icon(hidden ? 'eye-off' : 'eye'));
      password.focus();
    },
  });
  const submit = button(t('signIn'), { name: 'log-in', kind: 'primary', type: 'submit' });
  const answer = el('div', { class: 'form-answer' }, message && note('warn', message));

  const mark = field => {
    for (const input of [login, password]) input.setAttribute('aria-invalid', String(input === field));
    field?.focus();
  };
  const fail = (text, field) => {
    answer.replaceChildren(note('bad', text));
    mark(field);
  };

  return el(
    'form',
    {
      class: 'sign-in',
      novalidate: true,
      onsubmit: async event => {
        event.preventDefault();
        if (submit.disabled) return;
        const name = normalizeLogin(login.value);
        if (!name) return fail(t('loginInvalid'), login);
        if (!password.value) return fail(t('passwordMissing'), password);
        answer.replaceChildren();
        mark(null);
        submit.disabled = true;
        submit.lastChild.textContent = t('signingIn');
        try {
          await account.signIn(name, password.value);
          onDone();
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;
          fail(errorText(error, getLanguage()), error.status === 401 ? password : null);
        } finally {
          submit.disabled = false;
          submit.lastChild.textContent = t('signIn');
        }
        return undefined;
      },
    },
    el('label', { for: login.id }, t('loginLabel')),
    login,
    el('div', { class: 'label-row' }, el('label', { for: password.id }, t('passwordLabel')), outLink(t('forgot'), `${CONFIG.site}/forgot-password`)),
    el('div', { class: 'with-button' }, password, show),
    answer,
    submit,
    el('p', { class: 'form-foot' }, outLink(t('register'), `${CONFIG.site}/`)),
  );
}

export function openSignIn(account) {
  const dialog = openDialog('dialog-narrow', t('signInTitle'), el('p', { class: 'dim' }, t('signInWhy')), signInForm(account, { onDone: () => dialog.close() }));
  dialog.querySelector('input').focus();
}

// ── Today's limit ────────────────────────────────────────────────────────────

/** How many downloads are left today, as text, a row of segments and the reset time. */
export function quotaBlock(account) {
  const { usage, left } = account;
  if (!usage) return null;
  if (usage.limit === null) return el('div', { class: 'quota' }, el('p', { class: 'quota-title' }, icon('infinity'), t('quotaUnlimited')));

  const { limit } = usage;
  const title = limit === 0 ? t('quotaOff') : left === 0 ? t('quotaNone') : t('quotaLeft', { left, limit });
  const used = limit - left;
  const meter = limit > 0 && limit <= 10
    ? el('div', { class: 'segments', 'aria-hidden': 'true' }, Array.from({ length: limit }, (_, i) => el('span', { class: i < used ? 'is-used' : '' })))
    : null;
  const time = limit > 0 && used > 0 ? resetTime(usage) : '';
  return el(
    'div',
    { class: `quota ${left === 0 ? 'is-empty' : ''}` },
    el('p', { class: 'quota-title' }, icon('download'), title),
    meter,
    time && el('p', { class: 'dim small' }, t('quotaReset', { time, left: timeUntil(usage.resets_at) })),
    left === 0 && button(t('moreDownloads'), { kind: 'primary', onclick: () => openMoreDownloads(account) }),
  );
}

export function openMoreDownloads(account) {
  const { user } = account;
  const message = t('moreMessage', { account: [user?.name, user?.email || user?.phone].filter(Boolean).join(', ') });
  const { whatsapp, whatsappLink, email } = CONFIG.contact;
  openDialog(
    'dialog-narrow',
    t('moreDownloads'),
    el('p', {}, t('moreText')),
    el(
      'div',
      { class: 'stack' },
      outLink(`WhatsApp: ${whatsapp}`, `${whatsappLink}?text=${encodeURIComponent(message)}`, { name: 'whatsapp', kind: 'whatsapp' }),
      outLink(email, `mailto:${email}?subject=${encodeURIComponent(t('moreSubject'))}&body=${encodeURIComponent(message)}`, { name: 'mail', kind: 'outline' }),
    ),
  );
}

// ── The header button ────────────────────────────────────────────────────────

const initials = name => {
  const words = String(name ?? '').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  return [words[0], words.length > 1 ? words.at(-1) : null].filter(Boolean).map(word => Array.from(word)[0].toUpperCase()).join('') || '?';
};

/** What the header shows for the account right now. */
export function accountButton(account) {
  if (!account.signedIn) return button(t('signIn'), { name: 'log-in', onclick: () => openSignIn(account) });
  const { user, usage, left } = account;
  const state = !usage ? '' : usage.limit === null ? t('unlimited') : left === 0 ? t('quotaNone') : t('leftShort', { count: left });
  return el(
    'button',
    { type: 'button', class: 'btn btn-outline account-button', 'aria-haspopup': 'dialog', title: t('account'), onclick: () => openAccount(account) },
    el('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(user?.name)),
    el('span', { class: `account-state ${left === 0 ? 'is-empty' : ''}` }, state || t('account')),
  );
}

function openAccount(account) {
  const { user } = account;
  const dialog = openDialog(
    'dialog-narrow',
    user?.name || t('account'),
    el('p', { class: 'dim' }, user?.email || user?.phone || ''),
    user?.temp_password && note('warn', t('tempPassword'), ' ', outLink(t('changePassword'), `${CONFIG.site}/account`)),
    quotaBlock(account),
    el(
      'div',
      { class: 'dialog-actions' },
      outLink(t('account'), `${CONFIG.site}/account`, { name: 'external-link', kind: 'outline' }),
      button(t('signOut'), {
        name: 'log-out',
        onclick: async () => {
          dialog.close();
          await account.signOut();
          toast(t('signedOut'), 'good');
        },
      }),
    ),
  );
}
