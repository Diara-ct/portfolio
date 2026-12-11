// Stories éphémères (24 h) : bulles, publication façon « instantané » (photo + selfie), visionneuse plein écran.
// Les images sont dessinées dans un <canvas> à partir d'une réponse non mise en cache : pas d'<img> à enregistrer,
// pas de menu « Enregistrer l'image », flou dès que l'application perd le focus, filigrane au nom de la lectrice.
// Rien ne peut empêcher techniquement une capture d'écran du téléphone : ces mesures la découragent et la rendent traçable.
import { html, mount, icon, toast, modal, busy, confirmDialog, avatar, $$ } from '../ui.js';
import { get, post, del, upload, DEVICE } from '../api.js';
import { store, go } from '../app.js';
import { reportDialog } from './connect.js';

export function ago(d) {
  const t = new Date(d.replace(' ', 'T') + 'Z').getTime();
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'à l\'instant';
  if (m < 60) return `il y a ${m} min`;
  return `il y a ${Math.floor(m / 60)} h`;
}
const left = d => {
  const h = Math.max(0, (new Date(d.replace(' ', 'T') + 'Z').getTime() - Date.now()) / 3600e3);
  return h >= 1 ? `encore ${Math.floor(h)} h` : `encore ${Math.max(1, Math.round(h * 60))} min`;
};

/** Barre de bulles. options.community : filtre ; options.communities : liste pour la publication. */
export async function storyBar(el, options = {}) {
  if (!store.me) { mount(el, ''); return; }
  let data;
  try { data = await get(`/stories${options.community ? `?community=${options.community}` : ''}`); } catch { mount(el, ''); return; }
  const mineGroup = data.groups.find(g => g.mine);
  mount(el, html`<div class="stories" role="list" aria-label="Stories des dernières 24 heures">
    <button class="story-b add" data-add role="listitem" aria-label="Publier une story">
      <span class="ring ${mineGroup ? (mineGroup.allSeen ? 'seen' : '') : 'none'}">${avatar(store.me)}<i>${icon('plus')}</i></span><span class="nm">Ma story</span></button>
    ${data.groups.filter(g => !g.mine).map(g => html`<button class="story-b" data-g="${g.author.id}" role="listitem" aria-label="Story de ${g.author.name}">
      <span class="ring ${g.allSeen ? 'seen' : ''}">${avatar(g.author)}</span><span class="nm">${g.author.name.split(' ')[0]}</span></button>`)}
    ${data.groups.filter(g => !g.mine).length ? '' : html`<div class="story-empty small muted">Aucune story pour le moment.<br>Partage ton quotidien ✦ visible 24 h</div>`}
  </div>`);
  const refresh = () => storyBar(el, options);
  el.querySelector('[data-add]').onclick = () => {
    if (mineGroup) {
      modal('Ma story', html`<div class="menu-list card"><button data-a="see">${icon('eye')} Voir ma story (${mineGroup.stories.length})</button><button data-a="new">${icon('camera')} Ajouter un instantané</button></div>`, {
        onMount(m, close) {
          m.querySelector('[data-a=see]').onclick = () => { close(); viewer(data.groups, data.groups.indexOf(mineGroup), data.reactions, refresh); };
          m.querySelector('[data-a=new]').onclick = () => { close(); composer(options, refresh); };
        },
      });
    } else composer(options, refresh);
  };
  $$('[data-g]', el).forEach(b => b.onclick = () => {
    const others = data.groups.filter(g => !g.mine);
    viewer(others, others.findIndex(g => String(g.author.id) === b.dataset.g), data.reactions, refresh);
  });
}

// ---------- Préparation des photos (redimensionnement + suppression des métadonnées EXIF/GPS) ----------
async function prepare(file, max = 1440) {
  if (!file) return null;
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    bmp = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Image illisible. Essaie une autre photo.')); i.src = URL.createObjectURL(file); });
  }
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', 0.86));
}

function composer(options, done) {
  const communities = (options.communities || []).filter(c => c.joined);
  let photo = null, selfie = null;
  modal('Mon instantané', html`<form class="stack" id="sf">
    <p class="small muted" style="margin:0">Montre ton moment, tel qu'il est ✦ Ta story est visible par toutes les membres pendant 24 h, puis disparaît définitivement. Si quelqu'un fait une capture d'écran depuis l'app iPhone, tu es prévenue.</p>
    <div class="snap" id="snap">
      <label class="snap-main"><input type="file" accept="image/*" capture="environment" name="photo" hidden><span class="snap-ph">${icon('camera')}<b>Ton moment</b><small>Appareil photo arrière</small></span></label>
      <label class="snap-selfie"><input type="file" accept="image/*" capture="user" name="selfie" hidden><span class="snap-ph">${icon('user')}<small>Selfie<br>(facultatif)</small></span></label>
    </div>
    <label class="field">Légende<input class="input" name="caption" maxlength="200" placeholder="Ce que je vis en ce moment…"></label>
    ${communities.length ? html`<label class="field">Communauté<select class="input" name="community"><option value="">Toutes les membres</option>${communities.map(c => html`<option value="${c.id}" ${String(options.community) === String(c.id) ? 'selected' : ''}>${c.flag} ${c.name}</option>`)}</select></label>` : ''}
    <div class="form-error" hidden></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn">${icon('send')} Publier · 24 h</button></div>
  </form>`, {
    onMount(el, close) {
      const f = el.querySelector('#sf');
      const show = async (input, which) => {
        const file = input.files[0]; if (!file) return;
        try {
          const blob = await prepare(file, which === 'selfie' ? 720 : 1440);
          if (which === 'photo') photo = blob; else selfie = blob;
          const span = input.nextElementSibling;
          span.innerHTML = '';
          span.style.backgroundImage = `url(${URL.createObjectURL(blob)})`;
          span.classList.add('filled');
        } catch (e) { toast(e.message, 'err'); }
      };
      f.photo.onchange = () => show(f.photo, 'photo');
      f.selfie.onchange = () => show(f.selfie, 'selfie');
      f.onsubmit = e => {
        e.preventDefault();
        const err = el.querySelector('.form-error');
        if (!photo) { err.textContent = 'Ajoute la photo de ton moment.'; err.hidden = false; return; }
        busy(e.submitter, async () => {
          const fd = new FormData();
          fd.append('photo', photo, 'photo.jpg');
          if (selfie) fd.append('selfie', selfie, 'selfie.jpg');
          fd.append('caption', f.caption.value.trim());
          if (f.community?.value) fd.append('community', f.community.value);
          await upload('/stories', fd);
          close(); toast('Story publiée ✦ visible 24 h', 'ok'); done();
        }, { errorEl: err });
      };
    },
  });
}

// ---------- Visionneuse ----------
async function drawInto(canvas, url) {
  const res = await fetch(url, { headers: { 'X-Device-Id': DEVICE }, credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) throw new Error('Cette story a expiré.');
  const bmp = await createImageBitmap(await res.blob());
  canvas.width = bmp.width; canvas.height = bmp.height;
  canvas.getContext('2d').drawImage(bmp, 0, 0);
  bmp.close?.();
}

const DURATION = 6500;

/** Module natif de l'app iPhone (absent sur le web) : détecte les captures et l'enregistrement de l'écran. */
function screenGuard() {
  const C = window.Capacitor;
  if (!C?.isNativePlatform?.()) return null;
  try { return C.Plugins?.ScreenshotGuard || C.registerPlugin?.('ScreenshotGuard') || null; } catch { return null; }
}

function viewer(groups, gi, reactions, onClose) {
  if (gi < 0 || !groups[gi]) return;
  let si = Math.max(0, groups[gi].stories.findIndex(s => !s.seen));
  let timer = null, start = 0, elapsed = 0, paused = false, raf = 0;
  const root = document.createElement('div');
  root.className = 'sv';
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Story');
  document.body.appendChild(root);
  document.body.classList.add('noscroll');

  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    cancelAnimationFrame(raf); clearTimeout(timer);
    document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('blur', onBlur); window.removeEventListener('focus', onFocus);
    guardHandles.forEach(h => { try { h.remove(); } catch { /* */ } });
    root.remove(); document.body.classList.remove('noscroll'); onClose?.();
  };
  const onKey = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev(); else if (e.key === 'PrintScreen') { root.classList.add('veil'); toast('Les stories ne peuvent pas être capturées.'); } };
  const onHide = () => { if (document.hidden) { root.classList.add('veil'); pause(); } };
  const onBlur = () => { root.classList.add('veil'); pause(); };
  const onFocus = () => { root.classList.remove('veil'); resume(); };
  document.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide);
  window.addEventListener('blur', onBlur); window.addEventListener('focus', onFocus);
  root.addEventListener('contextmenu', e => e.preventDefault());

  // App iPhone : capture d'écran → l'autrice est prévenue ; enregistrement de l'écran → la story est masquée.
  const guardHandles = [];
  const guard = screenGuard();
  const setRec = on => { root.classList.toggle('rec', !!on); if (on) pause(); else resume(); };
  if (guard) {
    Promise.resolve(guard.addListener('screenshot', () => {
      const g = groups[gi], s = g?.stories[si];
      if (!s || g.mine || closed) return;
      post(`/stories/${s.id}/screenshot`).then(() => toast(`${g.author.name} a été prévenue de ta capture d'écran.`)).catch(() => {});
    })).then(h => guardHandles.push(h));
    Promise.resolve(guard.addListener('recording', e => setRec(e?.captured))).then(h => guardHandles.push(h));
    guard.isCaptured?.().then(r => setRec(r?.captured)).catch(() => {});
  }
  root.addEventListener('dragstart', e => e.preventDefault());

  function pause() { if (paused) return; paused = true; elapsed += performance.now() - start; cancelAnimationFrame(raf); }
  function resume() { if (!paused || root.classList.contains('veil') || root.classList.contains('rec') || root.querySelector('.sv-sheet')) return; paused = false; start = performance.now(); tick(); }
  function tick() {
    const p = Math.min(1, (elapsed + performance.now() - start) / DURATION);
    const bar = root.querySelector('.sv-prog .on i'); if (bar) bar.style.width = `${p * 100}%`;
    if (p >= 1) { next(); return; }
    raf = requestAnimationFrame(tick);
  }
  function next() { const g = groups[gi]; if (si < g.stories.length - 1) si++; else if (gi < groups.length - 1) { gi++; si = Math.max(0, groups[gi].stories.findIndex(s => !s.seen)); } else { close(); return; } show(); }
  function prev() { if (si > 0) si--; else if (gi > 0) { gi--; si = groups[gi].stories.length - 1; } else { elapsed = 0; start = performance.now(); return; } show(); }

  async function show() {
    cancelAnimationFrame(raf); elapsed = 0; paused = true;
    const g = groups[gi], s = g.stories[si], a = g.author;
    mount(root, html`<div class="sv-in">
      <div class="sv-prog">${g.stories.map((x, i) => html`<span class="${i < si ? 'done' : i === si ? 'on' : ''}"><i></i></span>`)}</div>
      <div class="sv-head"><a href="#/u/${a.username}" class="sv-who" data-close-go>${avatar(a, 'sm')}<span><b>${g.mine ? 'Ma story' : a.name}</b><small>${ago(s.date)} · ${left(s.expires)}</small></span></a>
        <button class="sv-ic" data-menu aria-label="Options">⋯</button><button class="sv-ic" data-x aria-label="Fermer">${icon('x')}</button></div>
      <div class="sv-stage">
        <canvas class="sv-main" aria-label="Photo de la story"></canvas>
        ${s.selfie ? html`<button class="sv-selfie" data-swap aria-label="Inverser les photos"><canvas></canvas></button>` : ''}
        <div class="sv-wm" aria-hidden="true">${Array.from({ length: 6 }, () => html`<span>@${store.me.username}</span>`)}</div>
        <button class="sv-tap l" data-prev aria-label="Story précédente"></button><button class="sv-tap r" data-next aria-label="Story suivante"></button>
        <div class="sv-load"><div class="spinner"></div></div>
      </div>
      ${s.hidden ? html`<p class="sv-cap" style="opacity:.8">Story masquée après signalements : elle n'est plus visible par les autres.</p>` : ''}
      ${s.caption ? html`<p class="sv-cap">${s.caption}</p>` : ''}
      <div class="sv-foot">${g.mine
        ? html`<button class="sv-pill" data-activity>${icon('eye')} ${s.views} vue${s.views > 1 ? 's' : ''}${s.reactions?.length ? html` · ${s.reactions.map(r => `${r.emoji}${r.n > 1 ? r.n : ''}`).join(' ')}` : ''}${s.screenshots ? html` · 📸 ${s.screenshots}` : ''}</button>`
        : html`<div class="sv-react" role="group" aria-label="Réagir">${reactions.map(e => html`<button data-emo="${e}" class="${s.myReaction === e ? 'on' : ''}" aria-label="Réagir ${e}">${e}</button>`)}</div>
          <div class="sv-rel">${a.relation === 'friends' ? html`<button class="sv-pill" data-dm>${icon('message')} Écrire</button>`
            : a.relation === 'none' ? html`<button class="sv-pill" data-friend>${icon('plus')} Ajouter</button>`
            : a.relation === 'sent' ? html`<span class="sv-pill ghost">Demande envoyée</span>`
            : a.relation === 'received' ? html`<button class="sv-pill" data-accept>Accepter son invitation</button>` : ''}</div>`}</div>
    </div>`);
    try {
      await drawInto(root.querySelector('.sv-main'), s.photo);
      if (s.selfie) await drawInto(root.querySelector('.sv-selfie canvas'), s.selfie);
    } catch (e) { toast(e.message, 'err'); next(); return; }
    root.querySelector('.sv-load')?.remove();
    if (closed) return;
    if (!s.seen && !s.mine) { s.seen = true; post(`/stories/${s.id}/view`).catch(() => {}); }
    g.allSeen = g.stories.every(x => x.seen);
    paused = false; start = performance.now();
    if (root.classList.contains('veil') || root.classList.contains('rec')) paused = true; else tick();
  }

  // Maintenir appuyé pour mettre en pause (comme sur les applications de stories)
  root.addEventListener('pointerdown', e => { if (e.target.closest('.sv-stage')) pause(); });
  root.addEventListener('pointerup', () => resume());
  root.addEventListener('click', async e => {
    const t = e.target.closest('button, a'); if (!t) return;
    const g = groups[gi], s = g.stories[si], a = g.author;
    if (t.matches('[data-x]')) close();
    else if (t.matches('[data-close-go]')) close();
    else if (t.matches('[data-next]')) next();
    else if (t.matches('[data-prev]')) prev();
    else if (t.matches('[data-swap]')) {
      const m = root.querySelector('.sv-main'), sm = root.querySelector('.sv-selfie canvas');
      const tmp = document.createElement('canvas'); tmp.width = m.width; tmp.height = m.height; tmp.getContext('2d').drawImage(m, 0, 0);
      m.width = sm.width; m.height = sm.height; m.getContext('2d').drawImage(sm, 0, 0);
      sm.width = tmp.width; sm.height = tmp.height; sm.getContext('2d').drawImage(tmp, 0, 0);
    } else if (t.dataset.emo) {
      const emoji = t.dataset.emo;
      try {
        const r = s.myReaction === emoji ? await del(`/stories/${s.id}/react`) : await post(`/stories/${s.id}/react`, { emoji });
        s.myReaction = r.emoji;
        $$('[data-emo]', root).forEach(b => b.classList.toggle('on', b.dataset.emo === r.emoji));
        if (r.emoji) { t.classList.add('pop'); setTimeout(() => t.classList.remove('pop'), 500); }
      } catch (er) { toast(er.message, 'err'); }
    } else if (t.matches('[data-dm]')) { close(); go(`/messages/${a.username}`); }
    else if (t.matches('[data-friend]')) {
      try { await post('/friends/request', { userId: a.id }); a.relation = 'sent'; groups.forEach(x => { if (x.author.id === a.id) x.author.relation = 'sent'; }); toast('Demande envoyée ✦ Une fois amies, vous pourrez discuter en privé.', 'ok'); t.outerHTML = '<span class="sv-pill ghost">Demande envoyée</span>'; } catch (er) { toast(er.message, 'err'); }
    } else if (t.matches('[data-accept]')) {
      try { await post(`/friends/${a.id}/accept`); groups.forEach(x => { if (x.author.id === a.id) x.author.relation = 'friends'; }); toast('Vous êtes amies ✦', 'ok'); t.outerHTML = '<button class="sv-pill" data-dm>Écrire</button>'; } catch (er) { toast(er.message, 'err'); }
    } else if (t.matches('[data-activity]')) sheet('Vues et réactions', async el => {
      const { viewers } = await get(`/stories/${s.id}/activity`);
      mount(el, viewers.length ? html`${viewers.map(v => html`<a class="person" href="#/u/${v.username}" data-close-go>${avatar(v)}<span style="flex:1"><span class="n">${v.name}</span><br><span class="u">@${v.username}</span></span><span style="font-size:22px">${v.screenshots ? html`<span title="Capture d'écran" aria-label="A fait une capture d'écran">📸</span>` : ''}${v.emoji || ''}</span></a>`)}` : html`<p class="muted small">Personne n'a encore vu cette story.</p>`);
    });
    else if (t.matches('[data-menu]')) sheet('Story', el => {
      mount(el, html`<div class="menu-list">${g.mine || store.me.role === 'owner' ? html`<button data-a="delete">${icon('trash')} Supprimer cette story</button>` : ''}
        ${g.mine ? '' : html`<button data-a="report">${icon('flag')} Signaler</button><button data-a="block">${icon('ban')} Bloquer ${a.name}</button>`}</div>`);
      el.querySelector('[data-a=delete]')?.addEventListener('click', async () => {
        if (!await confirmDialog('Supprimer la story', 'Elle disparaîtra immédiatement pour tout le monde.', { danger: true, ok: 'Supprimer' })) return;
        await del(`/stories/${s.id}`).catch(er => toast(er.message, 'err'));
        g.stories.splice(si, 1);
        if (!g.stories.length) { groups.splice(gi, 1); if (gi >= groups.length) { close(); return; } si = 0; } else if (si >= g.stories.length) si = g.stories.length - 1;
        closeSheet(); show();
      });
      el.querySelector('[data-a=report]')?.addEventListener('click', () => { closeSheet(); pause(); reportDialog('Signaler la story', reason => post(`/stories/${s.id}/report`, { reason })); });
      el.querySelector('[data-a=block]')?.addEventListener('click', async () => {
        if (!await confirmDialog(`Bloquer ${a.name}`, 'Vous ne verrez plus vos stories ni vos messages respectifs.', { ok: 'Bloquer', danger: true })) return;
        await post('/blocks', { userId: a.id }).catch(er => toast(er.message, 'err'));
        close(); toast('Personne bloquée.');
      });
    });
  });

  function closeSheet() { root.querySelector('.sv-sheet')?.remove(); resume(); }
  function sheet(title, fill) {
    pause();
    const d = document.createElement('div');
    d.className = 'sv-sheet';
    d.innerHTML = html`<div class="sv-sheet-in"><div class="row" style="justify-content:space-between;margin-bottom:8px"><h3 style="margin:0">${title}</h3><button class="iconbtn" data-sclose aria-label="Fermer">${icon('x')}</button></div><div class="body"><div class="spinner"></div></div></div>`.s;
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-sclose]')) { e.stopPropagation(); closeSheet(); } else if (e.target.closest('[data-close-go]')) close(); });
    root.appendChild(d);
    Promise.resolve(fill(d.querySelector('.body'))).catch(er => toast(er.message, 'err'));
  }

  show();
}
