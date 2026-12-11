import { html, mount, icon, state, toast, modal, busy, confirmDialog, formData, avatar, $$ } from '../ui.js';
import { get, post, patch, del, upload } from '../api.js';
import { store, pageHead, go } from '../app.js';

const VIS = { private: ['Privé', 'lock'], public: ['Public', 'users'] };

function boardForm(b = {}) {
  return html`<form class="stack" id="bf">
    <label class="field">Titre<input class="input" name="title" required maxlength="80" value="${b.title || ''}"></label>
    <label class="field">Description <span class="hint">facultatif</span><textarea class="input" name="description" maxlength="500">${b.description || ''}</textarea></label>
    <div class="field">Visibilité<div class="grid g2">${Object.entries(VIS).map(([k, [l, ic]]) => html`<label class="opt ${(b.visibility || 'private') === k ? 'on' : ''}" style="cursor:pointer"><input type="radio" name="visibility" value="${k}" ${(b.visibility || 'private') === k ? 'checked' : ''} class="sr-only">${icon(ic, 'style="width:20px;height:20px"')}<span>${l}<small>${k === 'private' ? 'Visible par toi seule' : 'Visible sur ton profil par les membres'}</small></span></label>`)}</div></div>
    <div class="form-error" hidden></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn">${b.id ? 'Enregistrer' : 'Créer le moodboard'}</button></div></form>`;
}
function bindVisOpts(el) {
  $$('input[name=visibility]', el).forEach(r => r.addEventListener('change', () => $$('label.opt', el).forEach(l => l.classList.toggle('on', l.querySelector('input').checked))));
}

export async function home(view, _p, q) {
  const tab = q.onglet === 'moodboards' ? 'moodboards' : 'inspirations';
  const { items } = await get('/inspo');
  const boards = store.me ? (await get('/moodboards')).boards : [];
  mount(view, html`<div class="wrap">
    ${pageHead('Inspo', { eyebrow: 'Inspiration', sub: 'La bibliothèque d\'inspirations GirlySpace et tes moodboards personnels.' })}
    <div class="chips"><a class="chip ${tab === 'inspirations' ? 'on' : ''}" href="#/inspo">Inspirations</a><a class="chip ${tab === 'moodboards' ? 'on' : ''}" href="#/inspo?onglet=moodboards">Mes moodboards${boards.length ? ` (${boards.length})` : ''}</a></div>
    <div class="section" id="body"></div></div>`);
  const body = view.querySelector('#body');
  if (tab === 'inspirations') {
    if (!items.length) { mount(body, state('empty', { title: 'Bientôt disponible', text: 'Les premières inspirations arrivent très vite.' })); return; }
    const themes = [...new Set(items.map(i => i.theme).filter(Boolean))];
    const theme = q.theme && themes.includes(q.theme) ? q.theme : '';
    const shown = theme ? items.filter(i => i.theme === theme) : items;
    mount(body, html`${themes.length > 1 ? html`<div class="chips" style="margin-bottom:14px"><a class="chip ${!theme ? 'on' : ''}" href="#/inspo">Tout</a>${themes.map(t => html`<a class="chip ${t === theme ? 'on' : ''}" href="#/inspo?theme=${encodeURIComponent(t)}">${t}</a>`)}</div>` : ''}<div class="masonry">${shown.map(i => html`<article class="pin">${i.image ? html`<img src="${i.image}" alt="${i.title}" loading="lazy">` : ''}
      ${store.me ? html`<div class="tools"><button data-save="${i.id}" aria-label="Ajouter à un moodboard">${icon('plus')}</button></div>` : ''}
      <div class="cap"><b>${i.title}</b>${i.theme ? html`<span class="tiny muted">${i.theme}</span>` : ''}${i.description ? html`<p class="small" style="margin:6px 0 0">${i.description}</p>` : ''}${i.credit ? html`<p class="tiny muted" style="margin:6px 0 0">© ${i.credit}</p>` : ''}</div></article>`)}</div>`);
    $$('[data-save]', body).forEach(b => b.addEventListener('click', () => saveToBoard(Number(b.dataset.save), boards)));
    return;
  }
  if (!store.me) { mount(body, state('login', { text: 'Connecte-toi pour créer tes moodboards.', action: html`<a class="btn" href="#/connexion?retour=%23%2Finspo%3Fonglet%3Dmoodboards">Se connecter</a>` })); return; }
  mount(body, html`<div class="row between" style="margin-bottom:14px"><span class="small muted">${boards.length} moodboard${boards.length > 1 ? 's' : ''}</span><button class="btn sm" id="new">${icon('plus')} Nouveau moodboard</button></div>
    ${boards.length ? html`<div class="grid g3">${boards.map(b => html`<a class="card tile" href="#/inspo/moodboard/${b.id}">
      <div class="ph" style="aspect-ratio:4/3;background:linear-gradient(160deg,#F7EBEE,#EAD3DA)">${b.cover ? html`<img src="${b.cover}" alt="" loading="lazy">` : html`<div style="display:grid;place-items:center;height:100%;color:var(--bordeaux-rose)">${icon('image', 'style="width:44px;height:44px;stroke-width:1.2"')}</div>`}
        <span class="tag ${b.visibility === 'public' ? 'ok' : 'neutral'} lock">${icon(VIS[b.visibility][1], 'style="width:12px;height:12px"')} ${VIS[b.visibility][0]}</span></div>
      <div class="body"><span class="title">${b.title}</span><span class="small muted">${b.count} image${b.count > 1 ? 's' : ''}</span></div></a>`)}</div>`
      : state('empty', { title: 'Aucun moodboard', text: 'Crée ton premier moodboard et ajoute tes photos ou les inspirations GirlySpace.' })}`);
  body.querySelector('#new').onclick = () => modal('Nouveau moodboard', boardForm(), {
    onMount(el, close) {
      bindVisOpts(el);
      el.querySelector('form').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => { const r = await post('/moodboards', formData(e.target)); close(); go(`/inspo/moodboard/${r.board.id}`); }, { errorEl: el.querySelector('.form-error') }); };
    },
  });
}

async function saveToBoard(inspoId, boards) {
  modal('Ajouter à un moodboard', html`<div class="stack">${boards.length ? boards.map(b => html`<button class="opt" data-b="${b.id}">${icon(VIS[b.visibility][1], 'style="width:18px;height:18px"')}<span>${b.title}<small>${b.count} image(s) · ${VIS[b.visibility][0]}</small></span></button>`) : html`<p class="muted small">Tu n'as pas encore de moodboard.</p>`}
    <a class="btn ghost" href="#/inspo?onglet=moodboards" data-close>${icon('plus')} Créer un moodboard</a></div>`, {
    onMount(el, close) {
      $$('[data-b]', el).forEach(b => b.onclick = () => busy(b, async () => { await post(`/moodboards/${b.dataset.b}/inspo`, { inspoId }); close(); toast('Ajoutée à ton moodboard ✦', 'ok'); }));
    },
  });
}

export async function board(view, [id]) {
  let b = (await get(`/moodboards/${id}`)).board;
  let dragId = null;
  const draw = () => {
    mount(view, html`<div class="wrap">
      ${pageHead(b.title, { eyebrow: b.mine ? `Moodboard · ${VIS[b.visibility][0]}` : 'Moodboard', back: b.mine ? '#/inspo?onglet=moodboards' : `#/u/${b.owner.username}`,
        actions: b.mine ? html`<div class="row" style="gap:6px"><button class="btn soft sm" id="edit">${icon('edit')} Modifier</button><button class="iconbtn" id="del" aria-label="Supprimer le moodboard">${icon('trash')}</button></div>` : '' })}
      ${!b.mine ? html`<a class="person card" href="#/u/${b.owner.username}" style="max-width:320px;margin-bottom:12px">${avatar(b.owner)}<span><span class="n">${b.owner.name}</span><br><span class="u">@${b.owner.username}</span></span></a>` : ''}
      ${b.description ? html`<p class="muted" style="max-width:640px">${b.description}</p>` : ''}
      ${b.mine ? html`<div class="row" style="margin-bottom:14px">
        <label class="btn sm">${icon('image')} Ajouter des photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden id="files"></label>
        <a class="btn ghost sm" href="#/inspo">${icon('star')} Ajouter des inspirations</a>
        <span class="tiny muted">${b.visibility === 'private' ? 'Ce moodboard est privé : ses images ne sont accessibles qu\'à toi.' : 'Ce moodboard est public : visible par les membres sur ton profil.'}</span></div>` : ''}
      ${b.items.length ? html`<div class="masonry" id="grid">${b.items.map(i => html`<article class="pin" data-id="${i.id}" ${b.mine ? 'draggable="true"' : ''}>
          ${i.image ? html`<img src="${i.image}" alt="${i.caption || ''}" loading="lazy" draggable="false">` : ''}
          ${b.mine ? html`<div class="tools">
            <button data-up="${i.id}" aria-label="Déplacer avant">←</button><button data-down="${i.id}" aria-label="Déplacer après">→</button>
            <button data-cover="${i.id}" aria-label="Choisir comme couverture" title="Couverture" style="${b.coverItemId === i.id ? 'background:var(--bordeaux);color:#fff' : ''}">${icon('star')}</button>
            <button data-rm="${i.id}" aria-label="Retirer">${icon('trash')}</button></div>` : ''}
          ${i.caption ? html`<div class="cap">${i.caption}</div>` : ''}</article>`)}</div>
        ${b.mine && b.items.length > 1 ? html`<p class="tiny muted">Astuce : glisse-dépose les images ou utilise les flèches pour les réorganiser.</p>` : ''}`
        : state('empty', { title: 'Moodboard vide', text: b.mine ? 'Ajoute tes photos ou des inspirations GirlySpace.' : 'Aucune image pour le moment.' })}
    </div>`);
    if (!b.mine) return;
    const set = r => { b = { ...r.board, mine: true, owner: b.owner }; draw(); };
    view.querySelector('#edit').onclick = () => modal('Modifier le moodboard', boardForm(b), {
      onMount(el, close) { bindVisOpts(el); el.querySelector('form').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => { set(await patch(`/moodboards/${b.id}`, formData(e.target))); close(); toast('Moodboard enregistré.', 'ok'); }, { errorEl: el.querySelector('.form-error') }); }; },
    });
    view.querySelector('#del').onclick = async e => { if (await confirmDialog('Supprimer le moodboard', 'Le moodboard et les photos que tu y as ajoutées seront définitivement supprimés.', { danger: true, ok: 'Supprimer' })) busy(e.target, async () => { await del(`/moodboards/${b.id}`); toast('Moodboard supprimé.'); go('/inspo?onglet=moodboards'); }); };
    view.querySelector('#files').onchange = async e => {
      const files = [...e.target.files];
      for (const [k, f] of files.entries()) {
        if (f.size > 5 * 1024 * 1024) { toast(`« ${f.name} » dépasse 5 Mo.`, 'err'); continue; }
        toast(`Envoi ${k + 1}/${files.length}…`);
        const fd = new FormData(); fd.append('file', f);
        try { b = { ...(await upload(`/moodboards/${b.id}/photos`, fd)).board, mine: true, owner: b.owner }; } catch (er) { toast(er.message, 'err'); }
      }
      draw();
    };
    const order = async ids => set(await patch(`/moodboards/${b.id}/order`, { itemIds: ids }));
    const ids = () => b.items.map(i => i.id);
    const move = (id, d) => { const a = ids(); const i = a.indexOf(id); const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; order(a).catch(er => toast(er.message, 'err')); };
    $$('[data-up]', view).forEach(x => x.onclick = () => move(Number(x.dataset.up), -1));
    $$('[data-down]', view).forEach(x => x.onclick = () => move(Number(x.dataset.down), 1));
    $$('[data-cover]', view).forEach(x => x.onclick = () => busy(x, async () => { const cid = Number(x.dataset.cover); set(await patch(`/moodboards/${b.id}`, { coverItemId: b.coverItemId === cid ? null : cid })); toast('Couverture mise à jour.'); }));
    $$('[data-rm]', view).forEach(x => x.onclick = async () => { if (await confirmDialog('Retirer l\'image', 'Cette image sera retirée du moodboard.', { ok: 'Retirer' })) busy(x, async () => set(await del(`/moodboards/${b.id}/items/${x.dataset.rm}`))); });
    $$('.pin[draggable]', view).forEach(p => {
      p.addEventListener('dragstart', () => { dragId = Number(p.dataset.id); p.classList.add('dragging'); });
      p.addEventListener('dragend', () => p.classList.remove('dragging'));
      p.addEventListener('dragover', e => e.preventDefault());
      p.addEventListener('drop', e => {
        e.preventDefault();
        const target = Number(p.dataset.id); if (!dragId || dragId === target) return;
        const a = ids().filter(x => x !== dragId); a.splice(a.indexOf(target), 0, dragId);
        order(a).catch(er => toast(er.message, 'err'));
      });
    });
  };
  draw();
}

