// GirlySpace FX : la couche « couture futuriste » de l'interface.
// Aurore animée en fond, verre dépoli avec reflet qui suit le doigt, cartes en 3D, boutons aimantés,
// apparitions en cascade au défilement, transitions de page, dock flottant à bulle glissante.
// Tout est désactivé automatiquement si l'appareil demande moins d'animations.
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE = matchMedia('(pointer: fine)').matches;
const TILT = '.tile, .ccard, .hero, .uni, [data-tilt]';
const GLOW = '.card, .tile, .ccard, .uni, .opt, .chip, .btn, .story-b .ring';
const REVEAL = '.card, .tile, .ccard, .opt, .person, .chip, .section, .section-head, .stories, .chero, .hero, .grid > *, .stack > h1, .stack > p';

let io;

export function initFx() {
  document.documentElement.classList.add('fx');
  if (REDUCE) document.documentElement.classList.add('fx-calm');

  // Fond : aurore + grain
  const aurora = document.createElement('div');
  aurora.className = 'aurora'; aurora.setAttribute('aria-hidden', 'true');
  aurora.innerHTML = '<i></i><i></i><i></i><i></i><b></b>';
  document.body.prepend(aurora);

  // Barre de progression de lecture (défilement)
  const bar = document.createElement('div');
  bar.className = 'scrollbar-fx'; bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  const topbar = document.querySelector('.topbar');
  const onScroll = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`;
    topbar?.classList.toggle('scrolled', scrollY > 8);
    if (!REDUCE) document.documentElement.style.setProperty('--sy', String(scrollY));
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // Lumière qui suit le pointeur + inclinaison 3D + boutons aimantés
  let tiltEl = null, magEl = null, raf = 0, last = null;
  const frame = () => {
    raf = 0; const e = last; if (!e) return;
    const glow = e.target.closest?.(GLOW);
    if (glow) { const r = glow.getBoundingClientRect(); glow.style.setProperty('--mx', `${e.clientX - r.left}px`); glow.style.setProperty('--my', `${e.clientY - r.top}px`); }
    if (REDUCE) return;
    const t = e.target.closest?.(TILT);
    if (tiltEl && tiltEl !== t) resetTilt(tiltEl);
    tiltEl = t;
    if (t && !t.closest('.modal, .sv')) {
      const r = t.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      const k = t.classList.contains('hero') ? 3 : 7;
      t.style.setProperty('--rx', `${(-py * k).toFixed(2)}deg`); t.style.setProperty('--ry', `${(px * k).toFixed(2)}deg`);
      t.classList.add('tilting');
    }
    if (FINE) {
      const m = e.target.closest?.('.btn, .iconbtn');
      if (magEl && magEl !== m) { magEl.style.removeProperty('--tx'); magEl.style.removeProperty('--ty'); }
      magEl = m;
      if (m) { const r = m.getBoundingClientRect(); m.style.setProperty('--tx', `${((e.clientX - r.left) / r.width - 0.5) * 8}px`); m.style.setProperty('--ty', `${((e.clientY - r.top) / r.height - 0.5) * 6}px`); }
    }
  };
  addEventListener('pointermove', e => { last = e; if (!raf) raf = requestAnimationFrame(frame); }, { passive: true });
  addEventListener('pointerleave', () => { if (tiltEl) resetTilt(tiltEl); tiltEl = null; });
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse' && tiltEl) { resetTilt(tiltEl); tiltEl = null; } }, { passive: true });

  // Onde lumineuse au toucher + micro-vibration (Android)
  addEventListener('pointerdown', e => {
    const el = e.target.closest?.('.btn, .chip, .opt, .tile, .ccard, .bottomnav a, .side a.nav, .iconbtn, .story-b, .menu-list > *');
    if (!el || REDUCE) return;
    const r = el.getBoundingClientRect();
    const s = document.createElement('span');
    s.className = 'ripple-fx';
    const d = Math.max(r.width, r.height) * 2.2;
    s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.appendChild(s); setTimeout(() => s.remove(), 650);
    navigator.vibrate?.(6);
  }, { passive: true });

  // Apparitions en cascade
  io = new IntersectionObserver(entries => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }, { rootMargin: '0px 0px -40px 0px', threshold: 0 });
  const view = document.getElementById('view');
  new MutationObserver(() => scan(view)).observe(view, { childList: true, subtree: true });
  // Transition d'entrée : jouée quand le contenu réel de la nouvelle page remplace l'état de chargement
  new MutationObserver(() => {
    if (!waiting) return;
    const first = view.firstElementChild;
    if (!first || (first.classList.contains('state') && first.querySelector('.spinner'))) return;
    waiting = false; pageIn(view);
  }).observe(view, { childList: true });
}

function resetTilt(el) { el.classList.remove('tilting'); el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); }

let scanQueued = false;
function scan(root) {
  if (scanQueued || REDUCE) return;
  scanQueued = true;
  requestAnimationFrame(() => {
    scanQueued = false;
    const els = [...root.querySelectorAll(REVEAL)].filter(el => !el.dataset.rv && !el.matches('.grid, .stack') && !el.closest('.chat-list, .modal, .sv, .sv-sheet, .reader, .page-text'));
    const groups = new Map();
    for (const el of els) {
      el.dataset.rv = '1';
      const p = el.parentElement; const i = groups.get(p) || 0; groups.set(p, i + 1);
      el.style.setProperty('--d', `${Math.min(i, 10) * 55}ms`);
      el.classList.add('rv');
      io.observe(el);
    }
  });
}

let waiting = false;
/** Le routeur annonce une nouvelle page : la transition se jouera à l'arrivée du contenu. */
export function expectPage() { waiting = true; }
function pageIn(view) {
  if (REDUCE) return;
  view.classList.remove('page-in'); void view.offsetWidth; view.classList.add('page-in');
}

/** Dock flottant : la bulle glisse de l'onglet précédent vers l'onglet actif. */
let prevIdx = null;
export function dock(nav, idx) {
  const ind = nav.querySelector('.dock-ind'); if (!ind) return;
  ind.style.opacity = idx < 0 ? '0' : '1';
  if (idx < 0) return;
  if (prevIdx == null || REDUCE) { nav.style.setProperty('--i', idx); prevIdx = idx; return; }
  ind.style.transition = 'none'; nav.style.setProperty('--i', prevIdx); void ind.offsetWidth;
  ind.style.transition = ''; requestAnimationFrame(() => nav.style.setProperty('--i', idx));
  prevIdx = idx;
}
