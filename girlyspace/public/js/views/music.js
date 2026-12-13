// MUSIQUE : un vinyle par artiste. La vidéo officielle YouTube se lance toute seule dans GirlySpace,
// puis la chanson suivante de l'artiste s'enchaîne. Aucune parole n'est reproduite.
import { html, mount, icon, state, $$ } from '../ui.js';
import { get } from '../api.js';
import { pageHead } from '../app.js';

const LANGS = [['fr', 'Français'], ['en', 'English'], ['es', 'Español']];
const thumb = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const explicitTag = s => (s.explicit ? html`<span class="mu-e" title="Contenu explicite" aria-label="Contenu explicite">E</span>` : '');

// Pochette + disque qui dépasse (le disque tourne au survol / quand on lit)
export const vinyl = (a, big = false) => html`<span class="vy ${big ? 'big' : ''}" style="--c:${a.color}">
  <span class="vy-disc"><span class="vy-label">${a.name}</span></span>
  <span class="vy-sleeve ${a.image ? 'photo' : ''}">${a.image ? html`<img src="${a.image}" alt="" loading="lazy">` : a.cover ? html`<img src="${thumb(a.cover)}" alt="" loading="lazy">` : ''}<span class="vy-name">${a.name}</span></span></span>`;

export async function home(view) {
  const { artists } = await get('/music');
  mount(view, html`<div class="wrap">
    ${pageHead('Musique', { eyebrow: 'Écoute', sub: 'Un vinyle par artiste. Touche-en un, la musique se lance directement dans GirlySpace.' })}
    ${artists.length ? html`<div class="vy-grid">${artists.map(a => html`<a class="vy-item" href="#/musique/artiste/${a.slug}">${vinyl(a)}
      <b>${a.name}</b><span>${a.count} chanson${a.count > 1 ? 's' : ''}</span></a>`)}</div>`
      : state('empty', { title: 'Bientôt disponible', text: 'Les premiers vinyles arrivent très vite.' })}
  </div>`);
}

export async function artist(view, [slug]) {
  const { artist: a, songs } = await get(`/music/artiste/${slug}`);
  mount(view, html`<div class="wrap narrow">
    <a class="row small" href="#/musique" style="gap:4px;font-weight:500;margin-bottom:14px">${icon('back', 'style="width:16px;height:16px"')} Vinyles</a>
    <div class="vy-hero">${vinyl(a, true)}<div class="stack" style="gap:6px"><span class="eyebrow">Vinyle GirlySpace</span><h1>${a.name}</h1>
      <span class="muted small">${songs.length} chanson${songs.length > 1 ? 's' : ''}</span>
      ${songs.length ? html`<a class="btn" href="#/musique/${songs[0].id}" style="align-self:flex-start">${icon('play')} Tout écouter</a>` : ''}</div></div>
    ${Object.values(a.bio || {}).some(Boolean) ? html`<section class="card pad stack" style="margin-bottom:16px">
      <div class="row between" style="gap:10px;flex-wrap:wrap"><h3 style="margin:0">Biographie</h3>
        <div class="seg" role="tablist" aria-label="Langue">${LANGS.map(([k, l]) => html`<button data-bl="${k}" role="tab">${l}</button>`)}</div></div>
      <div id="bio" class="mu-about"></div></section>` : ''}
    <ol class="card mu-tracks">${songs.map((s, i) => html`<li><a href="#/musique/${s.id}"><span class="n">${i + 1}</span>
      <span class="mu-txt"><b>${s.title} ${explicitTag(s)}</b><span>${[s.album, s.year].filter(Boolean).join(' · ')}</span></span><span class="mu-play sm">${icon('play')}</span></a></li>`)}</ol>
  </div>`);
  const bio = view.querySelector('#bio');
  if (bio) {
    let lang = ['fr', 'en', 'es'].includes(localStorage.getItem('gs-mu-lang')) ? localStorage.getItem('gs-mu-lang') : 'fr';
    const show = () => { mount(bio, html`${(a.bio[lang] || a.bio.fr || '').split(/\n{2,}/).map(p => html`<p>${p}</p>`)}`); $$('[data-bl]', view).forEach(x => { x.classList.toggle('on', x.dataset.bl === lang); x.setAttribute('aria-selected', x.dataset.bl === lang); }); };
    $$('[data-bl]', view).forEach(b => b.onclick = () => { lang = b.dataset.bl; localStorage.setItem('gs-mu-lang', lang); show(); });
    show();
  }
}

// Pilotage du lecteur YouTube par messages (sans script externe) : lecture automatique,
// repli « muet » si le téléphone bloque le son, puis bouton pour l'activer ; fin de vidéo => chanson suivante.
function control(frame, { onEnd, onMutedStart }) {
  const send = (func, args = []) => frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  let st = -1, done = false;
  const onMsg = e => {
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin) || e.source !== frame.contentWindow) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    const s = d?.event === 'onStateChange' ? d.info : d?.info?.playerState;
    if (typeof s !== 'number') return;
    st = s;
    if (s === 0 && !done) { done = true; onEnd(); }
  };
  addEventListener('message', onMsg);
  const hello = () => frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
  frame.addEventListener('load', () => {
    hello(); setTimeout(hello, 400);
    // Si rien ne joue après 2,5 s (son bloqué par le téléphone), on relance en muet et on propose le son
    setTimeout(() => { if (st !== 1 && st !== 3 && frame.isConnected) { send('mute'); send('playVideo'); onMutedStart(); } }, 2500);
  });
  const stop = () => removeEventListener('message', onMsg);
  addEventListener('hashchange', stop, { once: true });
  return { unmute: () => { send('unMute'); send('setVolume', [100]); send('playVideo'); } };
}

export async function song(view, [id]) {
  const { song: s, artist: a, queue } = await get(`/music/${id}`);
  const i = queue.findIndex(q => q.id === s.id);
  const prev = queue[i - 1], next = queue[i + 1];
  let lang = ['fr', 'en', 'es'].includes(localStorage.getItem('gs-mu-lang')) ? localStorage.getItem('gs-mu-lang') : 'fr';
  const src = `https://www.youtube-nocookie.com/embed/${s.youtubeId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}&cc_lang_pref=${lang}&hl=${lang}`;
  const hasAbout = Object.values(s.about).some(Boolean);
  mount(view, html`<div class="wrap narrow">
    <a class="row small" href="#/musique/artiste/${a?.slug || ''}" style="gap:4px;font-weight:500;margin-bottom:12px">${icon('back', 'style="width:16px;height:16px"')} ${s.artist}</a>
    <div class="mu-player">${s.youtubeId
      ? html`<iframe src="${src}" title="${s.title} — ${s.artist}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
        <button class="mu-sound" hidden>🔊 Activer le son</button>`
      : html`<div class="mu-soon">${icon('music')}<b>Vidéo officielle bientôt disponible</b><span>Elle se lira ici, sans quitter GirlySpace.</span></div>`}</div>
    <div class="row between" style="margin-top:16px;gap:12px;align-items:flex-start">
      <div class="stack" style="gap:4px;min-width:0"><h1 style="font-size:30px">${s.title} ${explicitTag(s)}</h1><span class="muted">${s.artist}${s.album ? ` · ${s.album}` : ''}${s.year ? ` · ${s.year}` : ''}</span></div>
      <div class="row" style="gap:8px;flex:0 0 auto">${prev ? html`<a class="iconbtn" href="#/musique/${prev.id}" aria-label="Chanson précédente">${icon('back')}</a>` : ''}${next ? html`<a class="iconbtn" href="#/musique/${next.id}" aria-label="Chanson suivante" style="transform:scaleX(-1)">${icon('back')}</a>` : ''}</div></div>
    ${next ? html`<p class="small muted" style="margin:10px 0 0">À suivre : <a href="#/musique/${next.id}">${next.title}</a></p>` : ''}
    ${hasAbout ? html`<section class="card pad section stack">
      <div class="row between" style="gap:10px;flex-wrap:wrap"><h3 style="margin:0">L'histoire de la chanson</h3>
        <div class="seg" role="tablist" aria-label="Langue">${LANGS.map(([k, l]) => html`<button class="${k === lang ? 'on' : ''}" data-l="${k}" role="tab" aria-selected="${k === lang}">${l}</button>`)}</div></div>
      <div id="about" class="mu-about"></div></section>` : ''}
    <section class="section"><h3 style="margin-bottom:10px">Sur le vinyle ${s.artist}</h3>
      <ol class="card mu-tracks">${queue.map((q, k) => html`<li class="${q.id === s.id ? 'on' : ''}"><a href="#/musique/${q.id}"><span class="n">${q.id === s.id ? '♪' : k + 1}</span><span class="mu-txt"><b>${q.title}</b></span></a></li>`)}</ol></section>
    <p class="tiny muted">Vidéo diffusée par le lecteur officiel YouTube. Les droits de la chanson appartiennent à ses artistes et éditeurs.</p>
  </div>`);
  view.querySelector('.mu-tracks li.on')?.scrollIntoView?.({ block: 'nearest' });
  scrollTo(0, 0);
  const frame = view.querySelector('.mu-player iframe');
  if (frame) {
    const btn = view.querySelector('.mu-sound');
    const ctl = control(frame, { onEnd: () => { if (next) location.hash = `#/musique/${next.id}`; }, onMutedStart: () => { btn.hidden = false; } });
    btn.onclick = () => { ctl.unmute(); btn.hidden = true; };
  }
  if (hasAbout) {
    const about = view.querySelector('#about');
    const show = () => { const t = s.about[lang] || s.about.fr || ''; mount(about, html`${t.split(/\n{2,}/).map(p => html`<p>${p}</p>`)}`); };
    show();
    $$('[data-l]', view).forEach(b => b.onclick = () => {
      lang = b.dataset.l; localStorage.setItem('gs-mu-lang', lang);
      $$('[data-l]', view).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
      show();
    });
  }
}
