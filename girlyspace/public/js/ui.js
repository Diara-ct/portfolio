// Utilitaires d'interface : gabarits échappés, icônes, états, notifications, fenêtres.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(s);
const flat = v => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(flat).join('') : v === false || v == null ? '' : esc(v));
/** Gabarit HTML : toutes les valeurs interpolées sont échappées, sauf celles marquées raw(). */
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => { out += flat(v) + strings[i + 1]; });
  return new Raw(out);
}
/** Vrai dans l'application iOS (Capacitor ajoute « GirlySpaceApp » à l'agent utilisateur). */
export const IN_IOS_APP = /GirlySpaceApp/.test(navigator.userAgent);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function mount(el, tpl) { el.innerHTML = tpl instanceof Raw ? tpl.s : esc(tpl); return el; }

const P = {
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  move: '<path d="M6.5 6.5h11M6.5 17.5h11M4 9v6M20 9v6M2 10.5v3M22 10.5v3M6.5 6.5v11M17.5 6.5v11"/>',
  nourish: '<path d="M4 3v8a3 3 0 0 0 3 3v7M7 3v5M10 3v8a3 3 0 0 1-3 3M17 21V3c-2.5 1-4 4-4 8h4"/>',
  beauty: '<path d="M12 21c-4.4-3.2-8-6.6-8-10.4A4.6 4.6 0 0 1 12 7.5a4.6 4.6 0 0 1 8 3.1c0 3.8-3.6 7.2-8 10.4z"/>',
  connect: '<path d="M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2.3.7 4 2.9 4 6"/>',
  inspo: '<path d="M12 3l2.3 5.7L20 9.3l-4.4 3.9L17 19l-5-3-5 3 1.4-5.8L4 9.3l5.7-.6z"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5zM4 19.5A1.5 1.5 0 0 0 5.5 21H20"/>',
  user: '<path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<path d="M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/>',
  chef: '<path d="M6 13a4 4 0 1 1 2-7.5A4.5 4.5 0 0 1 16 5.5 4 4 0 1 1 18 13v6H6z M6 16h12"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  cart: '<path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.7a1 1 0 0 0 1-.8L20 8H6.2M9 20.5a.5.5 0 1 0 0-1M17 20.5a.5.5 0 1 0 0-1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
  slow: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  flame: '<path d="M12 21c-4 0-7-2.8-7-6.5 0-3.4 2.4-5.3 3.6-8 .9 1.8 1.4 3 3.4 3.5C12 6.5 13 4.4 15 3c.3 3 4 5.8 4 11.5C19 18.2 16 21 12 21z"/>',
  alert: '<path d="M12 3 2 20h20zM12 10v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3z"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  shield: '<path d="M12 3 4 6v6c0 4.4 3.4 8 8 9 4.6-1 8-4.6 8-9V6z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5L5 20"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  gift: '<rect x="3" y="8" width="18" height="13" rx="1.5"/><path d="M12 8v13M3 12h18M12 8S10.5 3 8 3.5 7.5 8 12 8zm0 0s1.5-5 4-4.5S16.5 8 12 8z"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  star: '<path d="M12 2.5 14 9l6.5 1-5 4.5 1.5 6.5-5-3.5-5 3.5L8.5 14.5l-5-4.5L10 9z"/>',
  grip: '<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/>',
  message: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
};
export const icon = (name, extra = '') => raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${P[name] || ''}</svg>`);

const THEME_BG = { bordeaux: ['#581F32', '#fff'], 'rose-poudre': ['#D9AEB9', '#292329'], 'rose-profond': ['#A4325A', '#fff'], lavande: ['#B9A8D6', '#292329'], bleu: ['#2F5D8A', '#fff'], 'vert-sauge': ['#9CAF94', '#292329'], beige: ['#E4D3BE', '#292329'], caramel: ['#A8683A', '#fff'], noir: ['#292329', '#fff'], blanc: ['#FFFFFF', '#581F32'] };
export const themeColors = t => THEME_BG[t] || THEME_BG.bordeaux;
export function avatar(u, size = '') {
  const [bg, fg] = themeColors(u?.theme);
  const initial = (u?.name || u?.username || '?').trim().charAt(0).toUpperCase();
  return html`<span class="avatar ${size}" style="background:${bg};color:${fg};${bg === '#FFFFFF' ? 'border:1px solid #E6DAD3;' : ''}">${u?.photo ? html`<img src="${u.photo}" alt="" loading="lazy">` : initial}</span>`;
}

export function state(kind, { title, text, action } = {}) {
  const map = {
    loading: null,
    empty: ['star', title || 'Rien pour le moment', text || ''],
    error: ['alert', title || 'Une erreur est survenue', text || 'Réessaie dans un instant.'],
    denied: ['lock', title || 'Accès réservé', text || ''],
    login: ['user', title || 'Connexion requise', text || 'Connecte-toi pour accéder à cet espace.'],
  };
  if (kind === 'loading') return html`<div class="state" role="status" aria-live="polite"><div class="spinner"></div><span class="small">${title || 'Chargement…'}</span></div>`;
  const [ic, t, x] = map[kind];
  return html`<div class="state"><div class="ico">${icon(ic)}</div><h3>${t}</h3>${x ? html`<p>${x}</p>` : ''}${action || ''}</div>`;
}

let toastBox;
export function toast(message, kind = '') {
  if (!toastBox) { toastBox = document.createElement('div'); toastBox.className = 'toasts'; toastBox.setAttribute('aria-live', 'polite'); document.body.appendChild(toastBox); }
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.textContent = message;
  toastBox.appendChild(t);
  setTimeout(() => t.remove(), 3800);
}

export function modal(title, body, { onMount, wide, onClose } = {}) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = html`<div class="modal" role="dialog" aria-modal="true" aria-label="${title}" ${wide ? raw('style="width:min(100%,760px)"') : ''}><div class="modal-head"><h3>${title}</h3><button class="iconbtn" data-close aria-label="Fermer">${icon('x')}</button></div><div class="modal-body">${body}</div></div>`.s;
  const close = () => { if (!back.isConnected) return; back.remove(); document.removeEventListener('keydown', onKey); onClose?.(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(back);
  const first = back.querySelector('input, textarea, select');
  if (first) setTimeout(() => first.focus(), 50);
  onMount?.(back.querySelector('.modal-body'), close);
  return close;
}

export function confirmDialog(title, text, { ok = 'Confirmer', danger = false } = {}) {
  return new Promise(resolve => {
    let result = false;
    modal(title, html`<p class="muted">${text}</p><div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn ghost" data-close>Annuler</button><button class="btn ${danger ? 'danger' : ''}" data-ok>${ok}</button></div>`, {
      onMount(el, close) { el.querySelector('[data-ok]').onclick = () => { result = true; close(); }; },
      onClose: () => resolve(result),
    });
  });
}

/** Désactive un bouton pendant une action asynchrone et affiche l'erreur éventuelle. */
export async function busy(btn, fn, { errorEl } = {}) {
  if (btn) { btn.disabled = true; btn.classList.add('loading'); }
  if (errorEl) { errorEl.hidden = true; errorEl.textContent = ''; }
  try { return await fn(); } catch (e) {
    if (errorEl) { errorEl.textContent = e.message; errorEl.hidden = false; } else toast(e.message, 'err');
    return undefined;
  } finally { if (btn) { btn.disabled = false; btn.classList.remove('loading'); } }
}

export const formData = form => Object.fromEntries(new FormData(form).entries());
export const fmtMin = m => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`);
export const fmtDate = (d, opts = { day: 'numeric', month: 'long' }) => (d ? new Date(d.replace(' ', 'T') + (d.length > 10 && !d.endsWith('Z') ? 'Z' : '')).toLocaleDateString('fr-FR', opts) : '');
export const fmtTime = d => (d ? new Date(d.replace(' ', 'T') + 'Z').toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '');
export const fmtMoney = (amount, currency) => (currency === 'XOF' ? `${Number(amount).toLocaleString('fr-FR')} F CFA` : (amount).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }));
