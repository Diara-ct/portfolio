// MUSIQUE : la vidéo officielle YouTube se lit directement dans GirlySpace (lecteur intégré, sans quitter l'application).
// Aucune parole n'est reproduite : une présentation de la chanson écrite par GirlySpace, en français, anglais ou espagnol.
import { html, mount, icon, state, $$ } from '../ui.js';
import { get } from '../api.js';
import { pageHead, query } from '../app.js';

const LANGS = [['fr', 'Français'], ['en', 'English'], ['es', 'Español']];
const thumb = s => (s.youtubeId ? `https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg` : '');
const explicitTag = s => (s.explicit ? html`<span class="mu-e" title="Contenu explicite" aria-label="Contenu explicite">E</span>` : '');
const cover = s => html`<div class="mu-cover">${s.youtubeId ? html`<img src="${thumb(s)}" alt="" loading="lazy">` : html`<span>${icon('music')}</span>`}</div>`;

export async function home(view) {
  const { songs } = await get('/music');
  const cats = [...new Set(songs.map(s => s.category || 'Autres'))];
  const cur = query().categorie;
  const shown = cur ? songs.filter(s => (s.category || 'Autres') === cur) : songs;
  mount(view, html`<div class="wrap">
    ${pageHead('Musique', { eyebrow: 'Écoute', sub: 'Les sons GirlySpace, à écouter directement dans l\'application, avec leur histoire en français, en anglais ou en espagnol.' })}
    ${cats.length > 1 ? html`<div class="chips"><a class="chip ${!cur ? 'on' : ''}" href="#/musique">Tout</a>${cats.map(c => html`<a class="chip ${cur === c ? 'on' : ''}" href="#/musique?categorie=${encodeURIComponent(c)}">${c}</a>`)}</div>` : ''}
    <div class="section mu-list">${shown.length ? shown.map(s => html`<a class="card mu-row" href="#/musique/${s.id}">${cover(s)}
      <span class="mu-txt"><b>${s.title} ${explicitTag(s)}</b><span>${s.artist}${s.album ? ` · ${s.album}` : ''}${s.year ? ` · ${s.year}` : ''}</span>${s.category ? html`<small>${s.category}</small>` : ''}</span>
      <span class="mu-play">${icon('play')}</span></a>`) : state('empty', { title: 'Bientôt disponible', text: 'Les premières chansons arrivent très vite.' })}</div>
  </div>`);
}

export async function song(view, [id]) {
  const { song: s } = await get(`/music/${id}`);
  let lang = ['fr', 'en', 'es'].includes(localStorage.getItem('gs-mu-lang')) ? localStorage.getItem('gs-mu-lang') : 'fr';
  const src = l => `https://www.youtube-nocookie.com/embed/${s.youtubeId}?rel=0&playsinline=1&modestbranding=1&cc_load_policy=1&cc_lang_pref=${l}&hl=${l}`;
  mount(view, html`<div class="wrap narrow">
    ${pageHead(s.title, { eyebrow: s.artist, back: '#/musique' })}
    <div class="mu-player">${s.youtubeId
      ? html`<iframe src="${src(lang)}" title="${s.title} — ${s.artist}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`
      : html`<div class="mu-soon">${icon('music')}<b>Vidéo officielle bientôt disponible</b><span>Elle se lira ici, sans quitter GirlySpace.</span></div>`}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:14px">
      ${s.explicit ? html`<span class="tag warn">${explicitTag(s)} Explicite</span>` : ''}
      ${s.album ? html`<span class="tag">Album · ${s.album}${s.year ? ` (${s.year})` : ''}</span>` : ''}
      ${s.category ? html`<span class="tag">${s.category}</span>` : ''}</div>
    <section class="card pad section stack">
      <div class="row between" style="gap:10px;flex-wrap:wrap"><h3 style="margin:0">L'histoire de la chanson</h3>
        <div class="seg" role="tablist" aria-label="Langue">${LANGS.map(([k, l]) => html`<button class="${k === lang ? 'on' : ''}" data-l="${k}" role="tab" aria-selected="${k === lang}">${l}</button>`)}</div></div>
      <div id="about" class="mu-about"></div>
      ${s.youtubeId ? html`<p class="tiny muted" style="margin:0">Sous-titres de la vidéo : bouton CC du lecteur, puis ⚙ pour choisir la langue, quand la vidéo en propose.</p>` : ''}
    </section>
    <p class="tiny muted">Vidéo diffusée par le lecteur officiel YouTube. Les droits de la chanson appartiennent à ses artistes et éditeurs.</p>
  </div>`);
  const about = view.querySelector('#about');
  const show = () => { const t = s.about[lang] || s.about.fr || ''; mount(about, t ? html`${t.split(/\n{2,}/).map(p => html`<p>${p}</p>`)}` : html`<p class="muted">Présentation à venir.</p>`); };
  show();
  $$('[data-l]', view).forEach(b => b.onclick = () => {
    lang = b.dataset.l; localStorage.setItem('gs-mu-lang', lang);
    $$('[data-l]', view).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    show();
  });
}
