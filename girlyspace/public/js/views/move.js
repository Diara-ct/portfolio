import { html, raw, mount, icon, state, toast, modal, busy, confirmDialog, fmtDate, $$ } from '../ui.js';
import { get, post, patch, del } from '../api.js';
import { store, pageHead, errorState, requireLogin, go } from '../app.js';
import { mountDemo } from '../anim.js';
import { MOVES } from '../moves.js';

const LEVEL = { debutante: 'Débutante', intermediaire: 'Intermédiaire', avancee: 'Avancée' };
const PLACE = { home: 'Maison', gym: 'Salle', both: 'Maison et salle' };
let metaCache = null;
const meta = async () => (metaCache ||= await get('/move/meta'));

// Démonstration : vidéo réelle si la propriétaire en a ajouté une, sinon animation du mouvement.
function demoSlot(ex, { small = false } = {}) {
  if (ex.video && !small) return html`<video class="exvideo" src="${ex.video}" controls playsinline muted loop preload="metadata" aria-label="Vidéo : ${ex.name}"></video>`;
  return html`<div class="demo" data-move="${ex.move}" data-name="${ex.name}">${small ? '' : html`<span class="demo-badge">Démonstration animée</span>`}</div>`;
}
function startDemos(root) {
  const ctrls = [];
  for (const el of $$('.demo[data-move]', root)) {
    const mv = MOVES[el.dataset.move];
    if (!mv) continue;
    const small = !el.querySelector('.demo-badge');
    const badge = el.querySelector('.demo-badge');
    const c = mountDemo(el, mv, { alt: `Démonstration : ${el.dataset.name}`, force: true });
    if (badge) el.appendChild(badge);
    if (!small) {
      const bar = document.createElement('div');
      bar.className = 'demo-ctrl';
      bar.innerHTML = html`<button data-a="toggle" aria-label="Pause">${icon('pause')}</button><button data-a="slow" aria-label="Ralenti">×0,5</button>`.s;
      bar.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.a === 'toggle') { const p = c.toggle(); b.innerHTML = icon(p ? 'pause' : 'play').s; b.setAttribute('aria-label', p ? 'Pause' : 'Lecture'); }
        else { const slow = b.textContent.includes('0,5'); c.setSpeed(slow ? 0.5 : 1); b.textContent = slow ? '×1' : '×0,5'; }
      });
      el.appendChild(bar);
    }
    ctrls.push(c);
  }
  return () => ctrls.forEach(c => c.destroy());
}

// ---------- Accueil MOVE ----------
export async function home(view) {
  const m = await meta().catch(() => null);
  let program = null;
  if (store.me) program = (await get('/move/programs/current').catch(() => ({ program: null }))).program;
  const next = program?.status === 'active' ? program.days.find(d => d.status === 'planned') : null;
  mount(view, html`<div class="wrap">
    ${pageHead('Move', { eyebrow: 'Sport', sub: 'Les séances à la maison et en salle font partie des offres MOVE Maison et MOVE Salle. Chaque exercice est démontré et expliqué, avec un programme construit selon tes objectifs.' })}
    <div class="grid g2">
      <div class="card pad stack" style="background:linear-gradient(150deg,#fff,#F7EBEE)">
        <span class="eyebrow">Mon programme</span>
        ${!store.me ? html`<h3>Ton programme sur mesure</h3><p class="muted small">Réponds à quelques questions : objectif, niveau, lieu, matériel, fréquence. Tu valides ou modifies avant de l'activer.</p><a class="btn" href="#/connexion?retour=%23%2Fmove%2Fquestionnaire">Se connecter pour commencer</a>`
          : !program ? html`<h3>Crée ton programme</h3><p class="muted small">Quelques questions pour construire un programme de plusieurs semaines adapté à toi.</p><a class="btn" href="#/move/questionnaire">${icon('star')} Commencer le questionnaire</a>`
          : html`<h3>${program.status === 'draft' ? 'Programme à valider' : program.status === 'interrupted' ? 'Programme en pause' : 'Programme en cours'}</h3>
            <div class="progress" aria-label="Progression"><i style="width:${program.stats.percent}%"></i></div>
            <p class="small muted" style="margin:0">${program.stats.done} séance(s) faite(s) sur ${program.stats.total} · ${program.weeks} semaines</p>
            ${next ? html`<div class="notice info">${icon('calendar')}<span>Prochaine séance : <b>${next.session?.name}</b>${next.date ? ` — ${fmtDate(next.date, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}</span></div>` : ''}
            <div class="row"><a class="btn" href="#/move/programme">Voir mon programme</a>${next ? html`<a class="btn soft" href="#/move/jour/${next.id}">Démarrer la séance</a>` : ''}</div>`}
      </div>
      <div class="card pad stack">
        <span class="eyebrow">Bibliothèque</span><h3>Exercices démontrés</h3>
        <p class="muted small">Chaque exercice a sa fiche : démonstration animée, muscles, consignes, erreurs fréquentes et variantes.</p>
        <div class="chips">${Object.entries(m?.groups || {}).slice(0, 6).map(([k, l]) => html`<a class="chip" href="#/move/exercices?groupe=${k}">${l}</a>`)}</div>
        <a class="btn ghost" href="#/move/exercices">Ouvrir la bibliothèque</a>
      </div>
    </div>
    <div class="section-head section"><div><span class="eyebrow">Séances</span><h2>Choisis ton lieu</h2></div></div>
    <div class="grid g2">
      ${['home', 'gym'].map(p => html`<a class="card tile" href="#/move/seances?lieu=${p}">
        <div class="ph" style="aspect-ratio:16/8;background:linear-gradient(160deg,#fff,#F3E3E7)"><div class="demo" data-move="${p === 'home' ? 'bridge' : 'rower'}" data-name="" data-fit="bottom" style="border:0;background:transparent;height:100%"></div>
          ${m && !m.access[p] ? html`<span class="tag lock">${icon('lock', 'style="width:12px;height:12px"')} Offre MOVE ${PLACE[p]}</span>` : ''}</div>
        <div class="body"><span class="title">${p === 'home' ? 'À la maison' : 'En salle'}</span><span class="muted small">${p === 'home' ? '14 séances, avec peu ou pas de matériel · offre MOVE Maison' : '15 séances sur machines et charges libres · offre MOVE Salle'}</span></div></a>`)}
    </div>
    ${store.me ? html`<div class="row section"><a class="btn ghost" href="#/move/historique">${icon('calendar')} Historique et progression</a></div>` : ''}
  </div>`);
  return startDemos(view);
}

// ---------- Bibliothèque ----------
export async function library(view, _p, q) {
  const m = await meta();
  let group = q.groupe || '', place = q.lieu || '', search = '';
  mount(view, html`<div class="wrap">
    ${pageHead('Bibliothèque d\'exercices', { eyebrow: 'Move', back: '#/move' })}
    <div class="stack">
      <div class="searchbar">${icon('search')}<input class="input" id="q" type="search" placeholder="Rechercher un exercice ou un muscle" aria-label="Rechercher"></div>
      <div class="chips" id="groups"><button class="chip ${!group ? 'on' : ''}" data-g="">Tous</button>${Object.entries(m.groups).map(([k, l]) => html`<button class="chip ${group === k ? 'on' : ''}" data-g="${k}">${l}</button>`)}</div>
      <div class="chips" id="places">${[['', 'Partout'], ['home', 'Maison'], ['gym', 'Salle']].map(([k, l]) => html`<button class="chip ${place === k ? 'on' : ''}" data-p="${k}">${l}</button>`)}</div>
    </div>
    <div id="list" class="grid g3 section"></div>
  </div>`);
  let stop = () => {};
  const load = async () => {
    const list = view.querySelector('#list');
    stop();
    mount(list, state('loading'));
    const r = await get(`/move/exercises?group=${group}&place=${place}&q=${encodeURIComponent(search)}`).catch(e => ({ error: e }));
    if (r.error) return mount(list, errorState(r.error));
    if (!r.exercises.length) return mount(list, state('empty', { title: 'Aucun exercice', text: 'Essaie un autre filtre.' }));
    mount(list, html`${r.exercises.map(e => html`<a class="card tile" href="#/move/exercice/${e.id}">
      <div class="ph" style="aspect-ratio:1/0.82">${demoSlot(e, { small: true })}</div>
      <div class="body"><span class="title">${e.name}</span><div class="meta"><span>${m.groups[e.group]}</span><span>${LEVEL[e.level]}</span><span>${PLACE[e.place]}</span></div>
      ${e.locked ? html`<span class="tag lock">${icon('lock', 'style="width:12px;height:12px"')} Offre MOVE ${PLACE[e.place]}</span>` : ''}
      ${e.painful ? html`<span class="tag warn">Signalé douloureux</span>` : ''}</div></a>`)}`);
    stop = startDemos(list);
  };
  view.querySelector('#groups').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; group = b.dataset.g; $$('#groups .chip', view).forEach(c => c.classList.toggle('on', c === b)); load(); });
  view.querySelector('#places').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; place = b.dataset.p; $$('#places .chip', view).forEach(c => c.classList.toggle('on', c === b)); load(); });
  let t; view.querySelector('#q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { search = e.target.value.trim(); load(); }, 250); });
  await load();
  return () => stop();
}

function exerciseBody(e, groups) {
  return html`
    <div class="stack">
      <div class="row" style="gap:6px"><span class="tag">${groups[e.group] || e.group}</span><span class="tag neutral">${LEVEL[e.level]}</span><span class="tag neutral">${PLACE[e.place]}</span>${e.impact === 'high' ? html`<span class="tag warn">Avec impact</span>` : html`<span class="tag ok">Sans impact</span>`}</div>
      <p>${e.description}</p>
      <div class="facts"><div class="fact"><b>${e.reps}</b><span>Volume conseillé</span></div><div class="fact"><b style="font-size:16px">${e.equipment.length ? e.equipment.join(', ') : 'Aucun'}</b><span>Matériel</span></div></div>
      <div><h3 style="margin-bottom:6px">Muscles sollicités</h3><p class="muted">${e.muscles}</p></div>
      <div><h3 style="margin-bottom:8px">Consignes</h3><ol class="steps">${e.cues.map(c => html`<li>${c}</li>`)}</ol></div>
      <div class="info-block"><h3 style="margin-bottom:6px">Erreurs fréquentes</h3><ul style="margin:0;padding-left:18px">${e.mistakes.map(c => html`<li>${c}</li>`)}</ul></div>
      <div class="grid g2"><div class="card pad"><span class="eyebrow">Variante plus facile</span><p style="margin:6px 0 0">${e.easier}</p></div><div class="card pad"><span class="eyebrow">Variante plus difficile</span><p style="margin:6px 0 0">${e.harder}</p></div></div>
      ${e.gymAlt ? html`<p class="small muted">En salle : ${e.gymAlt}</p>` : ''}
      <p class="tiny muted">Ces conseils sont généraux et ne remplacent pas l'avis d'un professionnel de santé. Arrête l'exercice en cas de douleur.</p>
    </div>`;
}

export async function exercise(view, [id]) {
  const [{ exercise: e }, m] = await Promise.all([get(`/move/exercises/${id}`), meta()]);
  mount(view, html`<div class="wrap">
    ${pageHead(e.name, { eyebrow: m.groups[e.group], back: '#/move/exercices' })}
    <div class="two-col"><div class="sticky stack">${demoSlot(e)}
      ${e.video ? '' : html`<p class="tiny muted center" style="margin:0">Animation pédagogique du mouvement. Utilise ×0,5 pour le voir au ralenti.</p>`}
      ${store.me ? html`<button class="btn ${e.painful ? 'soft' : 'ghost'} sm" id="pain">${icon('alert')} ${e.painful ? 'Signalé douloureux — ne plus l\'éviter' : 'Cet exercice me fait mal'}</button>` : ''}
    </div>${exerciseBody(e, m.groups)}</div>
  </div>`);
  view.querySelector('#pain')?.addEventListener('click', ev => painToggle(ev.currentTarget, e, () => go(`/move/exercice/${e.id}?t=${Date.now()}`)));
  return startDemos(view);
}

async function painToggle(btn, e, after) {
  if (e.painful) {
    await busy(btn, () => del(`/move/pain/${e.id}`));
    toast('Exercice de nouveau proposé.');
    return after();
  }
  const ok = await confirmDialog('Signaler une douleur', `« ${e.name} » ne te sera plus proposé et sera remplacé dans tes séances à venir par une alternative adaptée. En cas de douleur persistante, consulte un professionnel de santé.`, { ok: 'Signaler' });
  if (!ok) return;
  const r = await busy(btn, () => post('/move/pain', { exerciseId: e.id }));
  if (r) { toast(r.replacedIn ? `Remplacé dans ${r.replacedIn} séance(s) à venir${r.replacement ? ` par « ${r.replacement} »` : ''}.` : 'Exercice retiré de tes propositions.', 'ok'); after(); }
}

// ---------- Séances ----------
export async function sessions(view, _p, q) {
  let place = q.lieu === 'gym' ? 'gym' : 'home';
  const draw = async () => {
    const r = await get(`/move/sessions?place=${place}`);
    const locked = !r.access[place];
    mount(view, html`<div class="wrap">
      ${pageHead('Séances', { eyebrow: 'Move', back: '#/move' })}
      <div class="chips" id="pl">${['home', 'gym'].map(p => html`<button class="chip ${p === place ? 'on' : ''}" data-p="${p}">${p === 'home' ? 'À la maison' : 'En salle'}</button>`)}</div>
      ${locked ? html`<div class="notice info section">${icon('lock')}<span>Le contenu détaillé de ces séances fait partie de l'offre MOVE ${PLACE[place]}. <a href="#/boutique">Voir les offres</a></span></div>` : ''}
      <div class="grid g3 section">${r.sessions.map(s => html`<a class="card tile" href="#/move/seance/${s.id}">
        <div class="body" style="gap:10px"><div class="row between"><span class="tag">${s.group}</span>${locked ? icon('lock', 'style="width:16px;height:16px;color:var(--gris)"') : ''}</div>
        <span class="title">${s.name}</span><p class="small muted" style="margin:0">${s.goal}</p>
        <div class="meta"><span>${icon('clock')} ${s.duration} min</span><span>${LEVEL[s.level]}</span><span>${s.count} exercices</span></div></div></a>`)}</div>
    </div>`);
    view.querySelector('#pl').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { place = b.dataset.p; window.history.replaceState(null, '', `#/move/seances?lieu=${place}`); draw(); } });
  };
  await draw();
}

function sessionDetail(s, groups, { checkable = false, logs = [] } = {}) {
  const logOf = id => logs.find(l => l.exercise_id === id || l.replaced_by === id);
  const small = list => html`<div class="grid g3">${list.map(it => html`<div class="card ex-row">${it.exercise ? demoSlot(it.exercise, { small: true }) : ''}<div><h4>${it.exercise?.name || it.id}</h4><span class="small muted">${it.dose}</span></div></div>`)}</div>`;
  return html`
    <div class="facts"><div class="fact"><b>${s.duration} min</b><span>Durée</span></div><div class="fact"><b>${LEVEL[s.level]}</b><span>Niveau</span></div><div class="fact"><b style="font-size:16px">${s.group}</b><span>Ciblage</span></div><div class="fact"><b style="font-size:15px">${s.equipment.join(', ')}</b><span>Matériel</span></div></div>
    <p style="margin-top:14px"><b>Objectif :</b> ${s.goal}</p>
    ${s.format ? html`<div class="notice info">${icon('info')}<span>${s.format}</span></div>` : ''}
    <div class="section"><span class="eyebrow">1 · Échauffement</span><p style="margin-top:6px">${s.warmup.text}</p>${s.warmup.items.length ? small(s.warmup.items) : ''}</div>
    ${s.mobility.length ? html`<div class="section"><span class="eyebrow">2 · Mobilité</span>${small(s.mobility)}</div>` : ''}
    <div class="section"><span class="eyebrow">3 · Exercices</span><p class="small muted">${s.loadNote}</p>
      <div class="stack">${s.exercises.map((x, i) => {
        const e = x.exercise; if (!e) return '';
        const lg = logOf(x.id);
        return html`<div class="card" data-ex="${x.id}"><div class="ex-row" style="grid-template-columns:120px 1fr auto">
          ${demoSlot(e, { small: true })}
          <div class="stack" style="gap:4px"><span class="tiny muted">Exercice ${i + 1}</span><h4>${e.name}</h4>
            <div class="dose"><span><b>${x.sets}</b> séries</span><span><b>${x.reps}</b></span><span>repos <b>${x.rest} s</b></span></div>
            ${x.note ? html`<span class="small" style="color:var(--bordeaux-rose)">${x.note}</span>` : ''}
            ${x.progression ? html`<span class="tag ok" style="align-self:flex-start">Progression : +1 série</span>` : ''}
            ${x.replaced ? html`<span class="tag neutral" style="align-self:flex-start">Remplace un exercice non adapté</span>` : ''}
            ${x.painful ? html`<span class="tag warn" style="align-self:flex-start">Signalé douloureux</span>` : ''}
          </div>
          ${checkable ? html`<div class="stack" style="gap:6px;align-items:center">
            <button class="check-ex ${lg?.status === 'done' || lg?.status === 'replaced' ? 'done' : lg?.status === 'not_done' ? 'no' : ''}" data-act="done" aria-label="Marquer comme fait">${icon(lg?.status === 'not_done' ? 'x' : 'check')}</button>
          </div>` : ''}
        </div>
        <details style="padding:0 16px 14px"><summary class="small" style="cursor:pointer;color:var(--bordeaux);font-weight:500">Voir la démonstration et les consignes</summary>
          <div class="two-col" style="margin-top:12px"><div>${demoSlot(e)}</div>${exerciseBody(e, groups)}</div></details>
        ${checkable ? html`<div class="row" style="padding:0 16px 14px;gap:6px">
          <button class="btn sm soft" data-act="not_done">Pas fait</button><button class="btn sm soft" data-act="replace">Remplacer</button><button class="btn sm soft" data-act="pain">${icon('alert')} Douleur</button>
          ${lg ? html`<button class="btn sm ghost" data-act="undo">Annuler</button>` : ''}</div>` : ''}
        </div>`;
      })}</div></div>
    <div class="section"><span class="eyebrow">4 · Retour au calme</span><p style="margin-top:6px">${s.cooldown.text}</p></div>
    ${s.stretches.length ? html`<div class="section"><span class="eyebrow">5 · Étirements</span>${small(s.stretches)}</div>` : ''}`;
}

export async function session(view, [id]) {
  const m = await meta();
  let r;
  try { r = await get(`/move/sessions/${id}`); } catch (e) { mount(view, html`<div class="wrap">${pageHead('Séance', { back: '#/move/seances' })}${errorState(e)}</div>`); return; }
  const s = r.session;
  mount(view, html`<div class="wrap">${pageHead(s.name, { eyebrow: `Move · ${PLACE[s.place]}`, back: `#/move/seances?lieu=${s.place}` })}${sessionDetail(s, m.groups)}</div>`);
  return startDemos(view);
}

// ---------- Questionnaire ----------
export async function questionnaire(view) {
  if (!requireLogin(view)) return;
  const m = await meta();
  const a = { place: '', goal: '', level: '', equipment: [], perWeek: 3, duration: 30, weeks: 6, constraints: [], preferences: '' };
  const steps = [
    { k: 'place', title: 'Où vas-tu t\'entraîner ?', opts: [['home', 'À la maison', 'Peu ou pas de matériel'], ['gym', 'En salle', 'Machines et charges libres']] },
    { k: 'goal', title: 'Quel est ton objectif principal ?', opts: Object.entries(m.goals).map(([k, l]) => [k, l]) },
    { k: 'level', title: 'Quel est ton niveau ?', opts: [['debutante', 'Débutante', 'Je débute ou je reprends après une longue pause'], ['intermediaire', 'Intermédiaire', 'Je m\'entraîne régulièrement'], ['avancee', 'Avancée', 'Je maîtrise les mouvements avec charge']] },
    { k: 'equipment', multi: true, title: 'Quel matériel as-tu ?', when: () => a.place === 'home', opts: Object.entries(m.equipmentHome).map(([k, l]) => [k, l]), note: 'Laisse vide si tu n\'as aucun matériel.' },
    { k: 'perWeek', title: 'Combien de séances par semaine ?', opts: [[2, '2 séances'], [3, '3 séances'], [4, '4 séances'], [5, '5 séances']] },
    { k: 'duration', title: 'Combien de temps par séance ?', opts: [[20, '20 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '60 minutes']] },
    { k: 'weeks', title: 'Sur combien de semaines ?', opts: [[4, '4 semaines'], [6, '6 semaines'], [8, '8 semaines']] },
    { k: 'constraints', multi: true, title: 'As-tu des contraintes ?', opts: Object.entries(m.constraints).map(([k, l]) => [k, l]), note: 'Les exercices concernés seront remplacés. En cas de douleur ou de problème de santé, demande l\'avis d\'un professionnel.' },
    { k: 'preferences', text: true, title: 'Des préférences à préciser ?', note: 'Facultatif : exercices que tu aimes, horaires, etc.' },
  ];
  let i = 0;
  const visible = () => steps.filter(s => !s.when || s.when());
  const draw = () => {
    const vs = visible(); const s = vs[i];
    const val = a[s.k];
    mount(view, html`<div class="wrap narrow">
      ${pageHead('Ton programme', { eyebrow: `Question ${i + 1} sur ${vs.length}`, back: '#/move' })}
      <div class="dots" style="margin-bottom:18px">${vs.map((_, j) => html`<i class="${j === i ? 'on' : ''}"></i>`)}</div>
      <div class="card pad stack"><h2>${s.title}</h2>${s.note ? html`<p class="muted small" style="margin:0">${s.note}</p>` : ''}
        ${s.text ? html`<textarea class="input" id="pref" maxlength="500">${val}</textarea>` : html`<div class="qstep">${s.opts.map(([k, l, sub]) => {
          const on = s.multi ? val.includes(k) : String(val) === String(k);
          return html`<button class="opt ${on ? 'on' : ''}" data-v="${k}">${s.multi ? html`<span class="check-ex ${on ? 'done' : ''}" style="width:24px;height:24px;flex:0 0 24px">${icon('check')}</span>` : ''}<span>${l}${sub ? html`<small>${sub}</small>` : ''}</span></button>`;
        })}</div>`}
        <div class="form-error" hidden></div>
        <div class="row between"><button class="btn ghost" id="prev" ${i === 0 ? 'disabled' : ''}>Précédent</button><button class="btn" id="next">${i === vs.length - 1 ? 'Voir ma proposition' : 'Suivant'}</button></div>
      </div></div>`);
    view.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => {
      const raw0 = b.dataset.v; const v = isNaN(Number(raw0)) ? raw0 : Number(raw0);
      if (s.multi) { a[s.k] = val.includes(v) ? val.filter(x => x !== v) : [...val, v]; draw(); }
      else { a[s.k] = v; draw(); setTimeout(() => view.querySelector('#next')?.click(), 120); }
    }));
    view.querySelector('#prev').onclick = () => { i--; draw(); };
    view.querySelector('#next').onclick = async e => {
      if (s.text) a.preferences = view.querySelector('#pref').value;
      if (!s.multi && !s.text && (a[s.k] === '' || a[s.k] == null)) { const er = view.querySelector('.form-error'); er.textContent = 'Choisis une réponse pour continuer.'; er.hidden = false; return; }
      if (i < vs.length - 1) { i++; draw(); return; }
      const r = await busy(e.currentTarget, () => post('/move/programs/draft', a), { errorEl: view.querySelector('.form-error') });
      if (r) go('/move/programme');
    };
  };
  draw();
}

// ---------- Programme ----------
function calendar(days) {
  const dated = days.filter(d => d.date);
  if (!dated.length) return '';
  const first = new Date(dated[0].date + 'T12:00:00'); const last = new Date(dated[dated.length - 1].date + 'T12:00:00');
  const start = new Date(first); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const cells = []; const byDate = Object.fromEntries(dated.map(d => [d.date, d]));
  const today = new Date().toISOString().slice(0, 10);
  for (let d = new Date(start); d <= last || cells.length % 7; d.setDate(d.getDate() + 1)) {
    const k = d.toISOString().slice(0, 10); const day = byDate[k];
    cells.push(html`<${day ? 'a' : 'div'} class="d ${day ? 'has' : ''} ${day?.status === 'done' ? 'done' : ''} ${day?.late ? 'late' : ''} ${k === today ? 'today' : ''}" ${day ? raw(`href="#/move/jour/${day.id}"`) : ''} title="${day?.session?.name || ''}">${d.getDate()}${day ? html`<span class="tiny" style="font-weight:400">${day.status === 'done' ? '✓' : ''}</span>` : ''}</${day ? 'a' : 'div'}>`);
    if (cells.length > 120) break;
  }
  return html`<div class="cal">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => html`<div class="h">${x}</div>`)}${cells}</div>`;
}

export async function program(view) {
  if (!requireLogin(view)) return;
  const draw = async () => {
    const { program: p } = await get('/move/programs/current');
    if (!p) { mount(view, html`<div class="wrap">${pageHead('Mon programme', { back: '#/move' })}${state('empty', { title: 'Aucun programme', text: 'Réponds au questionnaire pour recevoir une proposition.', action: html`<a class="btn" href="#/move/questionnaire">Commencer</a>` })}</div>`); return; }
    const a = p.answers;
    const late = p.days.filter(d => d.late);
    const weeks = [...new Set(p.days.map(d => d.week))];
    mount(view, html`<div class="wrap">
      ${pageHead('Mon programme', { eyebrow: `${p.weeks} semaines · ${a.perWeek} séances / semaine · ${PLACE[a.place]}`, back: '#/move' })}
      ${p.status === 'draft' ? html`<div class="card pad stack" style="background:var(--poudre-soft)">
        <h3>Ta proposition est prête</h3><p class="small" style="margin:0">Relis les séances ci-dessous, modifie ce que tu veux, puis choisis ta date de début pour activer le programme.</p>
        ${p.notes.length ? html`<ul class="small" style="margin:0;padding-left:18px">${p.notes.map(n => html`<li>${n}</li>`)}</ul>` : ''}
        <div class="row"><label class="field" style="flex:1;min-width:180px">Date de début<input class="input" type="date" id="start" value="${new Date().toISOString().slice(0, 10)}" min="${new Date().toISOString().slice(0, 10)}"></label></div>
        <div class="row"><button class="btn" id="activate">Activer mon programme</button><a class="btn ghost" href="#/move/questionnaire">Refaire le questionnaire</a></div></div>` : ''}
      ${p.status === 'interrupted' ? html`<div class="notice warn">${icon('pause')}<span>Programme en pause. Les séances non faites restent en attente.</span><button class="btn sm" id="resume">Reprendre</button></div>` : ''}
      ${p.status === 'completed' ? html`<div class="notice info">${icon('star')}<span>Programme terminé, bravo ! Tu peux en créer un nouveau.</span><a class="btn sm" href="#/move/questionnaire">Nouveau programme</a></div>` : ''}
      ${late.length ? html`<div class="card pad stack section" style="border-color:#EBD3AE;background:#FBF3E7"><h3 style="color:var(--warn)">${late.length} séance(s) non faite(s)</h3>
        <p class="small" style="margin:0">Rien n'a été déplacé automatiquement. Pour chaque séance, choisis ce que tu préfères.</p>
        ${late.map(d => html`<div class="row between" style="border-top:1px solid #EBD3AE;padding-top:10px"><span><b>${d.session?.name}</b><br><span class="small muted">prévue le ${fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span></span>
          <div class="row" style="gap:6px"><button class="btn sm" data-resolve="today" data-id="${d.id}">Faire aujourd'hui</button><button class="btn sm soft" data-resolve="shift" data-id="${d.id}">Décaler la suite</button><button class="btn sm ghost" data-resolve="skip" data-id="${d.id}">Passer</button></div></div>`)}
      </div>` : ''}
      ${p.status !== 'draft' ? html`<div class="grid g2 section">
        <div class="card pad stack"><span class="eyebrow">Progression</span><div class="row between"><b style="font:500 34px var(--serif);color:var(--bordeaux)">${p.stats.percent} %</b><span class="small muted">${p.stats.done}/${p.stats.total} séances</span></div><div class="progress"><i style="width:${p.stats.percent}%"></i></div>
          <div class="row between" style="margin-top:6px"><span class="small">Rappels</span><label class="toggle"><input type="checkbox" id="rem" ${p.reminders.enabled ? 'checked' : ''}><span></span></label></div>
          <div class="row" id="remtime" ${p.reminders.enabled ? '' : 'hidden'}><input class="input" type="time" id="time" value="${p.reminders.time || '18:00'}" style="max-width:140px"><span class="tiny muted">Rappel affiché dans l'application les jours de séance${'Notification' in window ? ' et notification du navigateur si tu l\'autorises' : ''}.</span></div>
          ${p.status === 'active' ? html`<button class="btn ghost sm" id="interrupt" style="align-self:flex-start">${icon('pause')} Mettre en pause</button>` : ''}</div>
        <div class="card pad"><span class="eyebrow">Calendrier</span><div style="margin-top:10px">${calendar(p.days)}</div></div></div>` : ''}
      ${weeks.map(w => html`<div class="section"><h3 style="margin-bottom:10px">Semaine ${w}</h3><div class="stack">${p.days.filter(d => d.week === w).map(d => html`
        <div class="card pad stack" style="gap:8px"><div class="row between"><div><b style="font:500 20px var(--serif);color:var(--bordeaux)">${d.session?.name}</b>
          <div class="small muted">${d.date ? fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' }) : `Séance ${d.slot + 1}`} · ${d.session?.duration} min</div></div>
          <span class="tag ${d.status === 'done' ? 'ok' : d.late ? 'warn' : d.status === 'planned' ? 'neutral' : 'err'}">${d.status === 'done' ? 'Faite' : d.late ? 'En retard' : d.status === 'planned' ? 'Prévue' : d.status === 'skipped' ? 'Passée' : d.status === 'interrupted' ? 'Interrompue' : 'Manquée'}</span></div>
          <div class="small">${d.exercises.map((x, j) => html`${j ? ' · ' : ''}${x.name} <span class="muted">${x.sets}×${x.reps}</span>`)}</div>
          <div class="row" style="gap:6px">${d.status === 'planned' ? html`<button class="btn sm soft" data-edit="${d.id}">${icon('edit')} Modifier</button>` : ''}${p.status === 'active' && d.status === 'planned' ? html`<a class="btn sm" href="#/move/jour/${d.id}">Démarrer</a>` : ''}${d.status !== 'planned' ? html`<a class="btn sm ghost" href="#/move/jour/${d.id}">Détails</a>` : ''}</div>
        </div>`)}</div></div>`)}
      <div class="row section"><button class="btn ghost sm" id="delete">${icon('trash')} Supprimer ce programme</button></div>
    </div>`);
    const today = new Date().toISOString().slice(0, 10);
    view.querySelector('#activate')?.addEventListener('click', e => busy(e.currentTarget, async () => { await post(`/move/programs/${p.id}/activate`, { startDate: view.querySelector('#start').value }); toast('Programme activé ✦', 'ok'); draw(); }));
    view.querySelector('#resume')?.addEventListener('click', e => busy(e.currentTarget, async () => { await post(`/move/programs/${p.id}/activate`, {}); draw(); }));
    view.querySelector('#interrupt')?.addEventListener('click', async e => { if (await confirmDialog('Mettre en pause', 'Ton programme sera interrompu. Tu pourras le reprendre plus tard.')) busy(e.target, async () => { await post(`/move/programs/${p.id}/interrupt`); draw(); }); });
    view.querySelector('#delete').addEventListener('click', async e => { if (await confirmDialog('Supprimer le programme', 'Le programme et son suivi seront supprimés.', { danger: true, ok: 'Supprimer' })) busy(e.target, async () => { await del(`/move/programs/${p.id}`); go('/move'); }); });
    const rem = view.querySelector('#rem');
    const saveRem = () => patch(`/move/programs/${p.id}/reminders`, { enabled: rem.checked, time: view.querySelector('#time').value }).then(() => toast('Rappels enregistrés.')).catch(er => toast(er.message, 'err'));
    rem?.addEventListener('change', async () => { view.querySelector('#remtime').hidden = !rem.checked; if (rem.checked && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); saveRem(); });
    view.querySelector('#time')?.addEventListener('change', saveRem);
    view.querySelectorAll('[data-resolve]').forEach(b => b.addEventListener('click', () => busy(b, async () => {
      const id = b.dataset.id;
      if (b.dataset.resolve === 'today') await post(`/move/days/${id}/resolve`, { action: 'reschedule', date: today });
      else if (b.dataset.resolve === 'skip') await post(`/move/days/${id}/resolve`, { action: 'skip' });
      else await post(`/move/days/${id}/resolve`, { action: 'shift', days: Math.max(1, Math.round((Date.parse(today) - Date.parse(p.days.find(x => String(x.id) === id).date)) / 864e5)) });
      draw();
    })));
    view.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => editDay(p, p.days.find(d => String(d.id) === b.dataset.edit), draw)));
  };
  await draw();
}

async function editDay(p, d, done) {
  let list = d.exercises.map(x => ({ id: x.id, name: x.name, sets: x.sets, reps: x.reps, rest: x.rest }));
  const all = (await get(`/move/exercises?place=${p.answers.place}`)).exercises.filter(e => !e.painful);
  modal(`Modifier : ${d.session?.name}`, html`<div id="ed"></div>`, {
    wide: true,
    onMount(el, close) {
      const draw = () => {
        mount(el, html`<div class="stack">${list.map((x, i) => html`<div class="card" style="padding:12px"><div class="row between"><b>${x.name}</b><div class="row" style="gap:4px">
            <button class="iconbtn" data-up="${i}" aria-label="Monter" ${i ? '' : 'disabled'}>↑</button><button class="iconbtn" data-down="${i}" aria-label="Descendre" ${i < list.length - 1 ? '' : 'disabled'}>↓</button><button class="iconbtn" data-rm="${i}" aria-label="Retirer">${icon('trash')}</button></div></div>
            <div class="grid" style="grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px"><label class="field">Séries<input class="input" type="number" min="1" max="6" value="${x.sets}" data-f="sets" data-i="${i}"></label><label class="field">Répétitions / durée<input class="input" value="${x.reps}" data-f="reps" data-i="${i}" maxlength="40"></label><label class="field">Repos (s)<input class="input" type="number" min="0" max="300" value="${x.rest}" data-f="rest" data-i="${i}"></label></div></div>`)}
          <div class="row"><select class="input" id="add" style="flex:1"><option value="">Ajouter un exercice…</option>${all.map(e => html`<option value="${e.id}">${e.name}</option>`)}</select></div>
          <div class="form-error" hidden></div><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Annuler</button><button class="btn" id="save">Enregistrer</button></div></div>`);
        el.querySelectorAll('[data-f]').forEach(inp => inp.addEventListener('change', () => { list[inp.dataset.i][inp.dataset.f] = inp.type === 'number' ? Number(inp.value) : inp.value; }));
        el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { list.splice(Number(b.dataset.rm), 1); draw(); });
        el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = Number(b.dataset.up); [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); });
        el.querySelectorAll('[data-down]').forEach(b => b.onclick = () => { const i = Number(b.dataset.down); [list[i + 1], list[i]] = [list[i], list[i + 1]]; draw(); });
        el.querySelector('#add').onchange = ev => { const e = all.find(x => x.id === ev.target.value); if (e) { list.push({ id: e.id, name: e.name, sets: 3, reps: e.reps, rest: 60 }); draw(); } };
        el.querySelector('#save').onclick = ev => busy(ev.currentTarget, async () => { await patch(`/move/days/${d.id}`, { exercises: list }); close(); toast('Séance modifiée.', 'ok'); done(); }, { errorEl: el.querySelector('.form-error') });
      };
      draw();
    },
  });
}

// ---------- Séance du jour (suivi) ----------
export async function day(view, [id]) {
  if (!requireLogin(view)) return;
  const m = await meta();
  let stop = () => {};
  const draw = async () => {
    let r;
    try { r = await get(`/move/days/${id}`); } catch (e) { mount(view, html`<div class="wrap">${errorState(e)}</div>`); return; }
    const s = r.session; const d = r.day;
    const doneCount = r.logs.filter(l => l.status !== 'not_done').length;
    const total = s.exercises.length;
    stop();
    mount(view, html`<div class="wrap">
      ${pageHead(s.name, { eyebrow: `Semaine ${d.week}${d.date ? ' · ' + fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' }) : ''}`, back: '#/move/programme' })}
      <div class="card pad stack" style="position:sticky;top:70px;z-index:5"><div class="row between"><span class="small"><b>${doneCount}</b> / ${total} exercices cochés</span><span class="tag ${d.status === 'done' ? 'ok' : 'neutral'}">${d.status === 'done' ? 'Séance terminée' : d.status === 'interrupted' ? 'Interrompue' : 'En cours'}</span></div><div class="progress"><i style="width:${Math.round(100 * doneCount / Math.max(1, total))}%"></i></div></div>
      <div class="section">${sessionDetail(s, m.groups, { checkable: d.status === 'planned', logs: r.logs })}</div>
      ${d.status === 'planned' ? html`<div class="card pad stack section"><h3>Terminer la séance</h3><label class="field">Ton ressenti (facultatif)<textarea class="input" id="fb" maxlength="500" placeholder="Fatigue, difficulté, sensations…"></textarea></label>
        <div class="row"><button class="btn" id="finish">${icon('check')} Séance terminée</button><button class="btn ghost" id="stop">Interrompre la séance</button></div></div>` : ''}
    </div>`);
    stop = startDemos(view);
    const log = (exerciseId, status, extra = {}) => post(`/move/days/${d.id}/log`, { exerciseId, status, ...extra });
    view.querySelectorAll('[data-ex]').forEach(card => {
      const exId = card.dataset.ex;
      const ex = s.exercises.find(x => x.id === exId).exercise;
      card.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', async () => {
        const act = b.dataset.act;
        if (act === 'done') await busy(b, () => log(exId, 'done'));
        else if (act === 'not_done') await busy(b, () => log(exId, 'not_done'));
        else if (act === 'undo') await busy(b, () => del(`/move/days/${d.id}/log/${exId}`));
        else if (act === 'pain') { await painToggle(b, { ...ex, painful: false }, () => {}); }
        else if (act === 'replace') {
          const alts = (await get(`/move/alternatives/${exId}?day=${d.id}`)).alternatives;
          if (!alts.length) { toast('Aucune alternative adaptée pour cet exercice.'); return; }
          await new Promise(res => modal('Remplacer l\'exercice', html`<p class="small muted">Alternatives du même groupe musculaire, adaptées à ton niveau, ton lieu et tes contraintes.</p><div class="stack">${alts.map(a => html`<button class="opt" data-alt="${a.id}"><span>${a.name}<small>${a.reps}</small></span></button>`)}</div>`, {
            onMount(el, close) { el.querySelectorAll('[data-alt]').forEach(o => o.onclick = () => busy(o, async () => { await log(exId, 'replaced', { replacedBy: o.dataset.alt }); close(); toast('Exercice remplacé.', 'ok'); })); },
            onClose: res,
          }));
        }
        draw();
      }));
    });
    view.querySelector('#finish')?.addEventListener('click', e => busy(e.currentTarget, async () => { await post(`/move/days/${d.id}/complete`, { feedback: view.querySelector('#fb').value }); toast('Bravo, séance enregistrée ✦', 'ok'); go('/move/programme'); }));
    view.querySelector('#stop')?.addEventListener('click', async e => { if (await confirmDialog('Interrompre la séance', 'La séance sera enregistrée comme interrompue.')) busy(e.target, async () => { await post(`/move/days/${d.id}/complete`, { interrupted: true, feedback: view.querySelector('#fb').value }); go('/move/programme'); }); });
  };
  await draw();
  return () => stop();
}

export async function history(view) {
  if (!requireLogin(view)) return;
  const [h, pain] = await Promise.all([get('/move/history'), get('/move/pain')]);
  const L = { done: ['Faite', 'ok'], interrupted: ['Interrompue', 'warn'], missed: ['Manquée', 'err'], skipped: ['Passée', 'neutral'] };
  mount(view, html`<div class="wrap">
    ${pageHead('Historique', { eyebrow: 'Move', back: '#/move' })}
    <div class="kpis"><div class="card kpi"><b>${h.totals.sessions}</b><span>séances terminées</span></div><div class="card kpi"><b>${h.totals.exercises}</b><span>exercices réalisés</span></div></div>
    <div class="section">${h.history.length ? html`<div class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Séance</th><th>Statut</th><th>Exercices</th><th>Ressenti</th></tr></thead><tbody>
      ${h.history.map(x => html`<tr><td>${fmtDate(x.date)}</td><td>${x.name}</td><td><span class="tag ${L[x.status][1]}">${L[x.status][0]}</span></td><td class="small">${x.logs.done || 0} faits${x.logs.replaced ? `, ${x.logs.replaced} remplacés` : ''}${x.logs.not_done ? `, ${x.logs.not_done} non faits` : ''}</td><td class="small muted">${x.feedback || ''}</td></tr>`)}
    </tbody></table></div></div>` : state('empty', { title: 'Pas encore d\'historique', text: 'Tes séances terminées apparaîtront ici.' })}</div>
    ${pain.flags.length ? html`<div class="section"><h3 style="margin-bottom:10px">Exercices signalés douloureux</h3><div class="card">${pain.flags.map(f => html`<div class="person" style="justify-content:space-between"><span>${f.name}</span><button class="btn sm ghost" data-unpain="${f.id}">Ne plus l'éviter</button></div>`)}</div></div>` : ''}
  </div>`);
  view.querySelectorAll('[data-unpain]').forEach(b => b.addEventListener('click', () => busy(b, async () => { await del(`/move/pain/${b.dataset.unpain}`); history(view); })));
}
