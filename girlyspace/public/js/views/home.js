import { MEDIA } from '../config.js';
import { html, mount, icon } from '../ui.js';
import { get } from '../api.js';
import { store } from '../app.js';
import { mountDemo } from '../anim.js';
import { MOVES } from '../moves.js';
import { shouldSuggest, later } from '../pwa.js';

export default async function home(view) {
  const me = store.me;
  let intro = '';
  try { intro = (await get('/home')).home?.intro || ''; } catch { /* facultatif */ }
  mount(view, html`<div class="wrap">
    <section class="hero">
      <div class="frame"></div>
      <div class="txt">
        <span class="eyebrow" style="color:var(--champagne)">${me ? `Bonjour ${me.firstName}` : 'Bienvenue'}</span>
        <h1>Ton espace pour <em>bouger</em>, <em>savourer</em> et <em>te retrouver</em>.</h1>
        ${intro ? html`<p>${intro}</p>` : html`<p>Programmes sportifs, recettes, beauté, communauté, inspirations et le livre « Ce que le cœur traverse », réunis dans un seul espace.</p>`}
        <div class="row">${me ? html`<a class="btn light" href="#/move">Commencer</a><a class="btn ghost" style="color:#fff;border-color:rgba(255,255,255,.55)" href="#/livre">Lire le livre</a>`
          : html`<a class="btn light" href="#/inscription">Créer mon compte</a><a class="btn ghost" style="color:#fff;border-color:rgba(255,255,255,.55)" href="#/connexion">Se connecter</a>`}</div>
      </div>
      <div class="art"><img src="/img/cover.jpg" alt="GirlySpace"></div>
    </section>
    ${shouldSuggest() ? html`<a class="install-cta" href="#/installer" id="inst">
      <img src="/img/apple-touch-icon.png" alt="">
      <span><b>Installe GirlySpace</b><small>Sur ton écran d'accueil, comme une vraie app</small></span>
      <span class="btn sm light">Installer</span>
      <button class="x" data-later aria-label="Plus tard">${icon('x')}</button></a>` : ''}

    <div class="section-head section"><div><span class="eyebrow">Les univers</span><h2>Explore GirlySpace</h2></div></div>
    <div class="universes">
      <a class="uni plain" href="#/move" style="background:linear-gradient(160deg,#fff,#F3E3E7);color:var(--bordeaux)">
        <div id="uni-demo" style="position:absolute;inset:0 0 50px 30%;z-index:-1"></div>
        <span class="k" style="color:var(--bordeaux-rose)">Move</span><span class="t">Entraîne-toi</span><span class="d" style="opacity:1;color:var(--gris)">Salle gratuite, maison avec MOVE Maison</span>
      </a>
      <a class="uni" href="#/nourish"><img src="/img/recipes/bowl-grec-au-poulet.jpg" alt="" loading="lazy"><span class="k">Nourish</span><span class="t">76 recettes</span><span class="d">Du monde entier, portions ajustables</span></a>
      <a class="uni" href="#/beauty" style="background:linear-gradient(160deg,#B98A73,#6E3B2E)"><img src="${MEDIA}/accueil/beauty.jpg" alt="" loading="lazy" style="object-position:center 35%"><span class="k">Beauty</span><span class="t">Spots, onglerie & coiffures</span><span class="d">Les galeries GirlySpace</span></a>
      <a class="uni" href="#/connect" style="background:linear-gradient(160deg,#A06275,#873F56)"><img src="${MEDIA}/accueil/connect.jpg" alt="" loading="lazy" style="object-position:center 45%"><span class="k">Connect</span><span class="t">Ta communauté</span><span class="d">France, Sénégal, Royaume-Uni, Canada, Espagne</span></a>
      <a class="uni" href="#/inspo" style="background:linear-gradient(160deg,#3B2A2F,#1E1417)"><img src="${MEDIA}/accueil/inspo.jpg" alt="" loading="lazy" style="object-position:center 55%"><span class="k">Inspo</span><span class="t">Moodboards</span><span class="d">Collectionne ce qui t'inspire</span></a>
      <a class="uni" href="#/musique" style="background:radial-gradient(circle at 75% 20%,#C07A90,#873F56 45%,#3a1422)"><span class="uni-ic" aria-hidden="true">${icon('music')}</span><span class="k">Musique</span><span class="t">Écoute</span><span class="d">Les sons GirlySpace et leur histoire</span></a>
      <a class="uni book" href="#/livre"><img src="/img/book-cover.jpg" alt="" loading="lazy" style="object-position:center 30%"><span class="k" style="color:var(--champagne)">Le livre</span><span class="t">Ce que le cœur <em style="font-style:italic;color:var(--champagne)">traverse</em></span><span class="d">Diara Touré</span></a>
    </div>

    ${me ? '' : html`<div class="card pad section row between" style="gap:18px">
      <div class="stack" style="gap:4px"><h3>Rejoins GirlySpace</h3><p class="muted small" style="margin:0">Crée ton compte pour suivre ton programme, sauvegarder tes recettes et rejoindre ta communauté.</p></div>
      <a class="btn" href="#/inscription">${icon('star')} Créer mon compte</a></div>`}
  </div>`);
  view.querySelector('[data-later]')?.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); later(); e.currentTarget.closest('.install-cta').remove(); });
  const demo = mountDemo(document.getElementById('uni-demo'), MOVES.squat, { alt: 'Démonstration de squat' });
  document.querySelector('#uni-demo .demo-cap')?.remove();
  document.getElementById('uni-demo').style.background = 'transparent';
  document.getElementById('uni-demo').style.border = '0';
  return () => demo.destroy();
}
