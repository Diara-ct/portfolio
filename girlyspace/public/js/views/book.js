import { html, raw, esc, mount, icon, state, busy } from '../ui.js';
import { get, put, download } from '../api.js';
import { store, pageHead, paywall } from '../app.js';

// Rendu fidèle du manuscrit : aucun texte n'est modifié, seule la mise en forme est appliquée.
//   texte → paragraphe · "> " épigraphe · "## " intertitre · "@@ " lettre « À toi qui lis ces mots » · "~ " signature · *italique*
function renderPage(text) {
  const inline = t => esc(t).replace(/\*([^*\n]+)\*/g, '<em>$1</em>').replace(/\n/g, '<br>');
  let out = '', letter = [];
  const flush = () => { if (letter.length) { out += `<div class="lettre">${letter.map(l => `<p>${inline(l)}</p>`).join('')}</div>`; letter = []; } };
  for (const block of String(text).split(/\n{2,}/)) {
    if (block.startsWith('@@ ')) { letter.push(block.slice(3)); continue; }
    flush();
    if (block.startsWith('> ')) out += `<blockquote class="epi">${inline(block.slice(2))}</blockquote>`;
    else if (block.startsWith('## ')) out += `<h3>${inline(block.slice(3))}</h3>`;
    else if (block.startsWith('~ ')) out += `<p class="sign">${inline(block.slice(2))}</p>`;
    else out += `<p>${inline(block)}</p>`;
  }
  flush();
  return raw(out);
}

function cover(book) {
  return html`<div class="book-cover">${book.coverImage ? html`<img src="${book.coverImage}" alt="Couverture : ${book.title}">` : html`<div class="bt">Ce que le<em>cœur traverse</em></div><div class="ba">${(book.author || '').toUpperCase()}</div>`}</div>`;
}

export async function home(view) {
  const { book, chapters, access, progress } = await get('/book');
  const free = chapters.filter(c => c.free);
  const has = access === true;
  const total = book.chapterCount || chapters.length;
  const byPart = [];
  for (const c of chapters) { const last = byPart[byPart.length - 1]; if (!last || last.part !== c.part) byPart.push({ part: c.part, items: [c] }); else last.items.push(c); }
  mount(view, html`<div class="wrap">
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:34px;align-items:center">
      <div>${cover(book)}</div>
      <div class="stack" style="gap:14px">
        <span class="eyebrow">Le livre</span>
        <h1 style="font-size:clamp(38px,6vw,58px);line-height:1">${book.title}</h1>
        <p class="muted" style="margin:0">${book.author}</p>
        <p style="font:400 20px/1.5 var(--serif);margin:0">${book.tagline}</p>
        <div class="row">
          ${progress ? html`<a class="btn" href="#/livre/lire">${icon('book')} Reprendre la lecture · ${Math.round(progress.percent)} %</a>` : html`<a class="btn" href="#/livre/lire">${icon('book')} ${has ? 'Lire le livre' : 'Lire l\'extrait gratuit'}</a>`}
          ${!has ? html`<a class="btn ghost" href="#/boutique">Obtenir le livre</a>` : ''}
          ${has && book.pdf ? html`<button class="btn ghost" id="pdf">${icon('download')} Version PDF</button>` : ''}
        </div>
        ${!has ? html`<p class="small muted" style="margin:0">${free.length} chapitre${free.length > 1 ? 's' : ''} offert${free.length > 1 ? 's' : ''} à la lecture.</p>` : ''}
      </div>
    </div>
    <div class="grid g2 section" style="align-items:start">
      <div class="card pad stack"><span class="eyebrow">Présentation</span><h2>${book.presentationTitle}</h2><p style="margin:0">${book.presentation}</p>
        ${book.quote ? html`<blockquote style="margin:6px 0 0;padding-left:16px;border-left:2px solid var(--poudre);font:italic 400 21px/1.45 var(--serif);color:var(--bordeaux)">${book.quote}</blockquote>` : ''}</div>
      <div class="card pad"><span class="eyebrow">Sommaire</span>
        <div class="toc">${byPart.map(g => html`${g.part ? html`<div class="toc-part"><span>${g.part.split(' — ')[0]}</span>${g.part.split(' — ')[1] || ''}</div>` : ''}${g.items.map(c => html`<a href="#/livre/lire?chapitre=${c.id}"><span>${c.kicker ? html`<small>${c.kicker}</small>` : ''}${c.title}</span><span class="small muted">${c.free ? html`<span class="tag ok">Offert</span>` : has ? '' : raw(icon('lock', 'style="width:14px;height:14px"').s)}</span></a>`)}`)}</div>
        ${chapters.length < total ? html`<p class="tiny muted" style="margin-top:12px">${has ? 'Les chapitres suivants sont ajoutés au fur et à mesure de leur mise en ligne.' : 'L\'intégralité du livre est accessible avec l\'offre dédiée.'}</p>` : ''}
      </div>
    </div>
  </div>`);
  view.querySelector('#pdf')?.addEventListener('click', e => busy(e.currentTarget, async () => {
    const { url } = await get('/book/pdf');
    await download(url, 'Ce-que-le-coeur-traverse.pdf');
  }));
}

export async function reader(view, _p, q) {
  const { book, chapters, access, progress } = await get('/book');
  if (!chapters.length) { mount(view, html`<div class="wrap">${state('empty', { title: 'Le livre arrive bientôt' })}</div>`); return; }
  const has = access === true;
  const totalPages = chapters.reduce((n, c) => n + c.pages, 0);
  let ci = Math.max(0, chapters.findIndex(c => String(c.id) === (q.chapitre || String(progress?.chapterId || ''))));
  let page = !q.chapitre && progress && chapters[ci]?.id === progress.chapterId ? progress.page : 0;
  const cache = {};
  let saveT;
  const save = () => {
    if (!store.me) return;
    clearTimeout(saveT);
    const before = chapters.slice(0, ci).reduce((n, c) => n + c.pages, 0);
    const percent = Math.round(1000 * (before + page + 1) / totalPages) / 10;
    saveT = setTimeout(() => put('/book/progress', { chapterId: chapters[ci].id, page, percent }).catch(() => {}), 600);
  };
  const onKey = e => { if (e.key === 'ArrowRight') view.querySelector('#next')?.click(); if (e.key === 'ArrowLeft') view.querySelector('#prev')?.click(); };
  document.addEventListener('keydown', onKey);
  const draw = async () => {
    const meta = chapters[ci];
    let ch = cache[meta.id];
    if (!ch) {
      try { ch = cache[meta.id] = (await get(`/book/chapters/${meta.id}`)).chapter; }
      catch (e) {
        if (e.code === 'payment_required' || e.code === 'login_required' || e.code === 'other_device') {
          mount(view, html`<div class="wrap narrow">${pageHead(meta.title, { eyebrow: book.title, back: '#/livre' })}
            ${e.code === 'other_device' ? state('denied', { title: 'Accès lié à un autre appareil', text: e.message }) : paywall('book')}
            ${ci > 0 ? html`<div class="row section"><button class="btn ghost" id="prev">${icon('back')} Chapitre précédent</button></div>` : ''}</div>`);
          view.querySelector('#prev')?.addEventListener('click', () => { ci--; page = (chapters[ci].pages || 1) - 1; draw(); });
          return;
        }
        throw e;
      }
    }
    page = Math.min(page, ch.pages.length - 1);
    const before = chapters.slice(0, ci).reduce((n, c) => n + c.pages, 0);
    const pct = Math.round(100 * (before + page + 1) / totalPages);
    const lastPage = page === ch.pages.length - 1, lastChap = ci === chapters.length - 1;
    mount(view, html`<div class="wrap narrow">
      <div class="row between" style="margin-bottom:14px"><a class="row small" href="#/livre" style="gap:4px;font-weight:500">${icon('back', 'style="width:16px;height:16px"')} ${book.title}</a>
        <select class="input" id="toc" aria-label="Chapitres" style="max-width:220px;min-height:38px;padding:6px 12px">${chapters.map((c, i) => html`<option value="${i}" ${i === ci ? 'selected' : ''}>${c.kicker ? c.kicker.replace('Chapitre ', '') + '. ' : ''}${c.title}${!c.free && !has ? ' 🔒' : ''}</option>`)}</select></div>
      <article class="reader">
        ${page === 0 ? html`<header class="chh">${ch.part && (ci === 0 || chapters[ci - 1].part !== ch.part) ? html`<p class="eyebrow">${ch.part}</p>` : ''}${ch.kicker ? html`<small>${ch.kicker}</small>` : ''}<h2>${ch.title}</h2><span class="orn" aria-hidden="true">✦</span></header>` : html`<p class="tiny muted center" style="margin:0 0 18px">${ch.kicker ? ch.kicker + ' · ' : ''}${ch.title}</p>`}
        <div class="page">${renderPage(ch.pages[page])}</div>
        <div class="reader-nav">
          <button class="btn ghost sm" id="prev" ${ci === 0 && page === 0 ? 'disabled' : ''} aria-label="Page précédente">${icon('back')}</button>
          <span class="tiny muted">Page ${page + 1} / ${ch.pages.length} · ${pct} % du livre</span>
          ${lastPage && lastChap ? html`<span></span>` : html`<button class="btn sm" id="next" aria-label="Page suivante">${icon('next')}</button>`}
        </div>
      </article>
      <div class="progress" style="margin-top:14px" aria-label="Progression de lecture"><i style="width:${pct}%"></i></div>
      ${lastPage && lastChap ? html`<p class="small muted center section">${!has ? 'Fin de l\'extrait gratuit.' : chapters.filter(c => c.kicker).length >= (book.chapterCount || 24) ? 'Tu as terminé le livre. Merci de l\'avoir lu ✦' : 'Tu as atteint la fin des chapitres disponibles.'}</p>${!has ? html`<div class="center"><a class="btn" href="#/boutique">Obtenir le livre</a></div>` : ''}` : ''}
      ${!store.me ? html`<p class="tiny muted center section"><a href="#/connexion?retour=%23%2Flivre%2Flire">Connecte-toi</a> pour que ta progression soit enregistrée.</p>` : ''}
    </div>`);
    view.querySelector('#prev').onclick = () => { if (page > 0) page--; else if (ci > 0) { ci--; page = 999; } window.scrollTo(0, 0); draw(); };
    view.querySelector('#next')?.addEventListener('click', () => { if (page < ch.pages.length - 1) page++; else { ci++; page = 0; } window.scrollTo(0, 0); draw(); });
    view.querySelector('#toc').onchange = e => { ci = Number(e.target.value); page = 0; draw(); };
    // Glisser horizontalement pour tourner les pages sur mobile
    const art = view.querySelector('.reader'); let x0 = null;
    art.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    art.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) view.querySelector(dx < 0 ? '#next' : '#prev')?.click(); });
    save();
  };
  await draw();
  return () => { document.removeEventListener('keydown', onKey); clearTimeout(saveT); };
}

