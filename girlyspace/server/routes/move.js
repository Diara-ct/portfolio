'use strict';
const express = require('express');
const { db } = require('../db');
const { fail, str, intId } = require('../util');
const { requireAuth } = require('../auth');
const { checkAccess } = require('../access');
const { GROUPS } = require('../content/exercises');

const router = express.Router();

// ---------- Lecture du contenu (base de données, modifiable par l'administration) ----------
function exercises(includeHidden = false) {
  return db.prepare(`SELECT * FROM exercises ${includeHidden ? '' : 'WHERE published = 1'} ORDER BY position`).all()
    .map(r => ({ ...JSON.parse(r.data), video: r.video_upload_id ? `/api/media/${r.video_upload_id}` : null, published: !!r.published }));
}
const exById = () => Object.fromEntries(exercises(true).map(e => [e.id, e]));
function sessions(includeHidden = false) {
  return db.prepare(`SELECT * FROM workout_sessions ${includeHidden ? '' : 'WHERE published = 1'} ORDER BY position`).all()
    .map(r => ({ ...JSON.parse(r.data), published: !!r.published }));
}
const areaFor = place => (place === 'gym' ? 'move_gym' : 'move_home');
function needAccess(req, place) {
  const a = checkAccess(req.user, areaFor(place), req.deviceId);
  if (!a.ok) throw Object.assign(new Error(a.message), { status: a.status, code: a.code, area: areaFor(place) });
}

const LEVELS = { debutante: 'Débutante', intermediaire: 'Intermédiaire', avancee: 'Avancée' };

router.get('/meta', (req, res) => {
  res.json({
    groups: Object.fromEntries(GROUPS), levels: LEVELS,
    goals: GOALS, constraints: CONSTRAINTS, equipmentHome: EQUIPMENT_HOME,
    access: { home: checkAccess(req.user, 'move_home', req.deviceId).ok, gym: checkAccess(req.user, 'move_gym', req.deviceId).ok },
  });
});

// Bibliothèque d'exercices : fiches et démonstrations consultables librement.
router.get('/exercises', (req, res) => {
  let list = exercises();
  if (req.query.group) list = list.filter(e => e.group === req.query.group);
  if (req.query.place) list = list.filter(e => e.place === 'both' || e.place === req.query.place);
  if (req.query.level) list = list.filter(e => e.level === req.query.level);
  const q = String(req.query.q || '').toLowerCase().trim();
  if (q) list = list.filter(e => (e.name + ' ' + e.muscles).toLowerCase().includes(q));
  let pains = new Set();
  if (req.user) pains = new Set(db.prepare('SELECT exercise_id FROM pain_flags WHERE user_id = ?').all(req.user.id).map(p => p.exercise_id));
  // Exercices propres à un lieu : fiche détaillée incluse dans l'offre MOVE Maison ou MOVE Salle
  const can = { home: checkAccess(req.user, 'move_home', req.deviceId).ok, gym: checkAccess(req.user, 'move_gym', req.deviceId).ok };
  res.json({ exercises: list.map(e => ((e.place === 'home' || e.place === 'gym') && !can[e.place]
    ? { id: e.id, name: e.name, group: e.group, move: e.move, place: e.place, level: e.level, muscles: e.muscles, locked: true }
    : { ...e, painful: pains.has(e.id) })) });
});
router.get('/exercises/:id', (req, res) => {
  const e = exById()[req.params.id];
  if (!e || (!e.published && req.user?.role !== 'owner')) fail(404, 'Exercice introuvable.');
  if (e.place === 'home' || e.place === 'gym') needAccess(req, e.place);
  const painful = req.user ? !!db.prepare('SELECT 1 FROM pain_flags WHERE user_id = ? AND exercise_id = ?').get(req.user.id, e.id) : false;
  res.json({ exercise: { ...e, painful } });
});

// Séances : la liste est visible, le contenu détaillé est réservé aux personnes ayant l'accès.
router.get('/sessions', (req, res) => {
  let list = sessions();
  if (req.query.place) list = list.filter(s => s.place === req.query.place);
  res.json({
    sessions: list.map(s => ({ id: s.id, name: s.name, place: s.place, level: s.level, group: s.group, duration: s.duration, goal: s.goal, equipment: s.equipment, count: s.exercises.length })),
    access: { home: checkAccess(req.user, 'move_home', req.deviceId).ok, gym: checkAccess(req.user, 'move_gym', req.deviceId).ok },
  });
});
router.get('/sessions/:id', (req, res) => {
  const s = sessions(true).find(x => x.id === req.params.id);
  if (!s || (!s.published && req.user?.role !== 'owner')) fail(404, 'Séance introuvable.');
  needAccess(req, s.place);
  res.json({ session: hydrateSession(s, req.user) });
});

function hydrateSession(s, user, customExercises) {
  const ex = exById();
  const pains = user ? new Set(db.prepare('SELECT exercise_id FROM pain_flags WHERE user_id = ?').all(user.id).map(p => p.exercise_id)) : new Set();
  const list = (customExercises || s.exercises).map(x => ({ ...x, exercise: ex[x.id] || null, painful: pains.has(x.id) }));
  const items = arr => (arr || []).map(([id, dose]) => ({ id, dose, exercise: ex[id] || null }));
  return { ...s, exercises: list, mobility: items(s.mobility), stretches: items(s.stretches), warmup: { ...s.warmup, items: items(s.warmup.items) } };
}

// ---------- Programme personnalisé ----------
const GOALS = {
  tonifier: 'Tonifier et renforcer', fessiers: 'Développer les fessiers', jambes: 'Renforcer les jambes', haut: 'Renforcer le haut du corps',
  cardio: 'Améliorer le cardio et l\'endurance', reprise: 'Reprendre le sport en douceur', mobilite: 'Gagner en mobilité',
};
const CONSTRAINTS = { genoux: 'Genoux sensibles', dos: 'Dos sensible', poignets: 'Poignets sensibles', epaules: 'Épaules sensibles', nuque: 'Nuque sensible', sauts: 'Pas de sauts' };
const EQUIPMENT_HOME = { 'tapis': 'Tapis', 'haltères': 'Haltères', 'haltère': 'Un haltère', 'élastique': 'Élastique', 'kettlebell': 'Kettlebell', 'banc ou chaise': 'Banc ou chaise stable', 'marche ou banc stable': 'Marche ou step', 'mur': 'Mur libre' };

const PREFERRED = {
  home: {
    tonifier: ['home-full-body-debutante', 'home-full-body-intermediaire', 'home-glutes-legs', 'home-upper-body', 'home-abs-core', 'home-full-body-avancee'],
    fessiers: ['home-glutes-focus', 'home-upper-body', 'home-glutes-legs', 'home-abs-core', 'home-legs-focus'],
    jambes: ['home-legs-focus', 'home-upper-body', 'home-glutes-legs', 'home-abs-core', 'home-glutes-focus'],
    haut: ['home-upper-body', 'home-legs-focus', 'home-full-body-express', 'home-abs-core', 'home-upper-body'],
    cardio: ['home-cardio', 'home-full-body-intermediaire', 'home-low-impact', 'home-cardio', 'home-waist-core'],
    reprise: ['home-full-body-debutante', 'home-stretching-mobility', 'home-low-impact', 'home-active-recovery'],
    mobilite: ['home-stretching-mobility', 'home-low-impact', 'home-active-recovery', 'home-abs-core'],
  },
  gym: {
    tonifier: ['gym-full-body-debutante', 'gym-full-body-intermediaire', 'gym-lower-body', 'gym-upper-body', 'gym-full-body-avancee'],
    fessiers: ['gym-glutes-focus', 'gym-upper-body', 'gym-glutes-hamstrings', 'gym-abs-core', 'gym-lower-body'],
    jambes: ['gym-legs-focus', 'gym-upper-body', 'gym-quadriceps-focus', 'gym-abs-core', 'gym-glutes-hamstrings'],
    haut: ['gym-upper-body', 'gym-lower-body', 'gym-back-biceps', 'gym-chest-shoulders-triceps', 'gym-abs-core'],
    cardio: ['gym-cardio-conditioning', 'gym-full-body-intermediaire', 'gym-cardio-conditioning', 'gym-abs-core', 'gym-full-body-express'],
    reprise: ['gym-full-body-debutante', 'gym-mobility-recovery', 'gym-full-body-express', 'gym-mobility-recovery'],
    mobilite: ['gym-mobility-recovery', 'gym-full-body-debutante', 'gym-mobility-recovery', 'gym-abs-core'],
  },
};
const FULL_BODY_BY_LEVEL = {
  home: { debutante: 'home-full-body-debutante', intermediaire: 'home-full-body-intermediaire', avancee: 'home-full-body-avancee' },
  gym: { debutante: 'gym-full-body-debutante', intermediaire: 'gym-full-body-intermediaire', avancee: 'gym-full-body-avancee' },
};
const DAY_PATTERNS = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5] };
const LEVEL_RANK = { debutante: 0, intermediaire: 1, avancee: 2 };

function parseAnswers(b) {
  const place = b.place === 'gym' ? 'gym' : 'home';
  const goal = GOALS[b.goal] ? b.goal : fail(400, 'Choisis un objectif.');
  const level = LEVELS[b.level] ? b.level : fail(400, 'Choisis ton niveau.');
  const perWeek = Math.round(Number(b.perWeek));
  if (!DAY_PATTERNS[perWeek]) fail(400, 'Choisis entre 2 et 5 séances par semaine.');
  const duration = Math.round(Number(b.duration));
  if (![20, 30, 45, 60].includes(duration)) fail(400, 'Choisis une durée de séance.');
  const weeks = Math.round(Number(b.weeks));
  if (![4, 6, 8].includes(weeks)) fail(400, 'Choisis une durée de programme.');
  const equipment = Array.isArray(b.equipment) ? b.equipment.filter(e => EQUIPMENT_HOME[e]) : [];
  const constraints = Array.isArray(b.constraints) ? b.constraints.filter(c => CONSTRAINTS[c]) : [];
  const preferences = str(b.preferences, { max: 500, name: 'Les préférences', optional: true });
  return { place, goal, level, perWeek, duration, weeks, equipment, constraints, preferences };
}

/** Un exercice est-il compatible avec les réponses et les douleurs signalées ? */
function compatible(e, a, pains) {
  if (!e || !e.published) return false;
  if (pains.has(e.id)) return false;
  if (e.place !== 'both' && e.place !== a.place) return false;
  if (a.constraints.includes('sauts') && e.impact === 'high') return false;
  if (e.risk.some(r => a.constraints.includes(r))) return false;
  if (LEVEL_RANK[e.level] > LEVEL_RANK[a.level]) return false;
  if (a.place === 'home') {
    const have = new Set(a.equipment.concat(['mur']));
    if (have.has('haltères')) have.add('haltère');
    if (!e.equipment.every(q => have.has(q) || q === 'tapis' || q === 'chaise' || q === 'banc ou chaise stable' && have.has('banc ou chaise'))) return false;
  }
  return true;
}
function alternativesFor(id, a, pains, exclude = new Set()) {
  const ex = exById();
  const base = ex[id];
  if (!base) return [];
  return Object.values(ex).filter(e => e.id !== id && e.group === base.group && !exclude.has(e.id) && compatible(e, a, pains));
}

function adaptExercises(list, a, pains, notes) {
  const ex = exById();
  const used = new Set(list.map(x => x.id));
  const out = [];
  for (const x of list) {
    const e = ex[x.id];
    if (compatible(e, a, pains)) { out.push({ ...x }); continue; }
    const alt = alternativesFor(x.id, a, pains, used)[0];
    if (alt) { used.add(alt.id); out.push({ ...x, id: alt.id, replaced: x.id }); notes.add(`${e?.name || x.id} → ${alt.name}`); }
    else notes.add(`${e?.name || x.id} retiré (aucune alternative adaptée)`);
  }
  return out;
}

function generate(a, userId) {
  const pains = new Set(db.prepare('SELECT exercise_id FROM pain_flags WHERE user_id = ?').all(userId).map(p => p.exercise_id));
  const all = Object.fromEntries(sessions().map(s => [s.id, s]));
  let ids = PREFERRED[a.place][a.goal].slice();
  // Pour une débutante, on remplace les séances « avancées » par le full body de son niveau.
  ids = ids.map(id => (all[id] && LEVEL_RANK[all[id].level] > LEVEL_RANK[a.level] ? FULL_BODY_BY_LEVEL[a.place][a.level] : id)).filter(id => all[id]);
  const notes = new Set();
  let perWeek = a.perWeek;
  if (a.level === 'debutante' && perWeek > 4) { perWeek = 4; notes.add('5 séances par semaine ramenées à 4 pour laisser le temps de récupérer en débutant.'); }
  const days = [];
  for (let w = 1; w <= a.weeks; w++) {
    for (let k = 0; k < perWeek; k++) {
      const s = all[ids[k % ids.length]];
      let list = adaptExercises(s.exercises, a, pains, notes);
      // Durée : on retire les derniers exercices si la séance dépasse nettement la durée souhaitée
      if (s.duration > a.duration + 10) {
        const keep = Math.max(3, Math.round(list.length * a.duration / s.duration));
        if (keep < list.length) { list = list.slice(0, keep); notes.add(`Séances raccourcies pour tenir en environ ${a.duration} minutes.`); }
      }
      // Progression douce : une série de plus sur les 2 premiers exercices dans la seconde moitié du programme
      if (w > Math.ceil(a.weeks / 2) && s.id.indexOf('mobility') < 0 && s.id.indexOf('recovery') < 0) {
        list = list.map((x, i) => (i < 2 && x.sets < 5 ? { ...x, sets: x.sets + 1, progression: true } : x));
      }
      days.push({ week: w, slot: k, session_id: s.id, exercises: list });
    }
  }
  return { days, notes: [...notes], perWeek };
}

function iso(d) { return d.toISOString().slice(0, 10); }
function addDays(dateStr, n) { const d = new Date(dateStr + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
const today = () => iso(new Date());

function programPayload(p, user) {
  if (!p) return null;
  const all = Object.fromEntries(sessions(true).map(s => [s.id, s]));
  const ex = exById();
  const days = db.prepare('SELECT * FROM program_days WHERE program_id = ? ORDER BY week, slot').all(p.id).map(d => {
    const s = all[d.session_id];
    const late = p.status === 'active' && d.status === 'planned' && d.scheduled_date && d.scheduled_date < today();
    return {
      id: d.id, week: d.week, slot: d.slot, date: d.scheduled_date, status: d.status, late, completedAt: d.completed_at,
      session: s ? { id: s.id, name: s.name, place: s.place, group: s.group, duration: s.duration, level: s.level } : null,
      exercises: JSON.parse(d.exercises).map(x => ({ ...x, name: ex[x.id]?.name || x.id, move: ex[x.id]?.move, group: ex[x.id]?.group })),
    };
  });
  const done = days.filter(d => d.status === 'done').length;
  const answers = JSON.parse(p.answers);
  return {
    id: p.id, status: p.status, weeks: p.weeks, startDate: p.start_date, answers, reminders: JSON.parse(p.reminders), notes: answers.notes || [],
    days, stats: { total: days.length, done, missed: days.filter(d => d.status === 'missed' || d.late).length, percent: days.length ? Math.round(100 * done / days.length) : 0 },
  };
}

function ownProgram(req, id) {
  const p = db.prepare('SELECT * FROM programs WHERE id = ? AND user_id = ?').get(intId(id), req.user.id);
  if (!p) fail(404, 'Programme introuvable.');
  return p;
}
function ownDay(req, dayId) {
  const d = db.prepare('SELECT d.*, p.user_id, p.status AS pstatus, p.answers FROM program_days d JOIN programs p ON p.id = d.program_id WHERE d.id = ?').get(intId(dayId));
  if (!d || d.user_id !== req.user.id) fail(404, 'Séance introuvable.');
  return d;
}

router.get('/programs/current', requireAuth, (req, res) => {
  const p = db.prepare("SELECT * FROM programs WHERE user_id = ? AND status IN ('active','draft','interrupted') ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, id DESC LIMIT 1").get(req.user.id);
  res.json({ program: programPayload(p, req.user) });
});

router.post('/programs/draft', requireAuth, (req, res) => {
  const a = parseAnswers(req.body || {});
  needAccess(req, a.place);
  const g = generate(a, req.user.id);
  const answers = { ...a, perWeek: g.perWeek, notes: g.notes };
  const id = db.transaction(() => {
    db.prepare("DELETE FROM programs WHERE user_id = ? AND status = 'draft'").run(req.user.id);
    const r = db.prepare("INSERT INTO programs (user_id, status, answers, weeks) VALUES (?, 'draft', ?, ?)").run(req.user.id, JSON.stringify(answers), a.weeks);
    const ins = db.prepare('INSERT INTO program_days (program_id, week, slot, session_id, exercises) VALUES (?, ?, ?, ?, ?)');
    for (const d of g.days) ins.run(r.lastInsertRowid, d.week, d.slot, d.session_id, JSON.stringify(d.exercises));
    return r.lastInsertRowid;
  })();
  res.status(201).json({ program: programPayload(db.prepare('SELECT * FROM programs WHERE id = ?').get(id), req.user) });
});

// Modifier une séance du programme avant ou pendant son déroulement (séances à venir uniquement)
router.patch('/days/:id', requireAuth, (req, res) => {
  const d = ownDay(req, req.params.id);
  if (d.status !== 'planned') fail(400, 'Cette séance est déjà terminée.');
  const a = JSON.parse(d.answers);
  const pains = new Set(db.prepare('SELECT exercise_id FROM pain_flags WHERE user_id = ?').all(req.user.id).map(p => p.exercise_id));
  const ex = exById();
  const list = Array.isArray(req.body?.exercises) ? req.body.exercises : fail(400, 'Liste d\'exercices invalide.');
  if (!list.length || list.length > 12) fail(400, 'Une séance contient entre 1 et 12 exercices.');
  const clean = list.map(x => {
    const e = ex[x.id];
    if (!e || !e.published) fail(400, 'Exercice inconnu.');
    if (pains.has(e.id)) fail(400, `« ${e.name} » est signalé comme douloureux : il ne peut pas être ajouté.`);
    if (e.place !== 'both' && e.place !== a.place) fail(400, `« ${e.name} » n'est pas adapté à ce lieu d'entraînement.`);
    const sets = Math.min(Math.max(1, Math.round(Number(x.sets) || 3)), 6);
    const rest = Math.min(Math.max(0, Math.round(Number(x.rest) || 60)), 300);
    return { id: e.id, sets, reps: str(String(x.reps ?? e.reps), { max: 40, name: 'Les répétitions' }), rest };
  });
  db.prepare('UPDATE program_days SET exercises = ? WHERE id = ?').run(JSON.stringify(clean), d.id);
  res.json({ program: programPayload(db.prepare('SELECT * FROM programs WHERE id = ?').get(d.program_id), req.user) });
});

router.get('/days/:id', requireAuth, (req, res) => {
  const d = ownDay(req, req.params.id);
  const s = sessions(true).find(x => x.id === d.session_id);
  needAccess(req, s.place);
  const logs = db.prepare('SELECT * FROM exercise_logs WHERE program_day_id = ? ORDER BY id').all(d.id);
  res.json({ day: { id: d.id, week: d.week, date: d.scheduled_date, status: d.status, programStatus: d.pstatus }, session: hydrateSession(s, req.user, JSON.parse(d.exercises)), logs });
});

router.get('/alternatives/:exerciseId', requireAuth, (req, res) => {
  const place = req.query.place === 'gym' ? 'gym' : 'home';
  let a = { place, level: 'avancee', constraints: [], equipment: Object.keys(EQUIPMENT_HOME) };
  if (req.query.day) { const d = ownDay(req, req.query.day); a = JSON.parse(d.answers); }
  const pains = new Set(db.prepare('SELECT exercise_id FROM pain_flags WHERE user_id = ?').all(req.user.id).map(p => p.exercise_id));
  res.json({ alternatives: alternativesFor(req.params.exerciseId, a, pains).map(e => ({ id: e.id, name: e.name, move: e.move, level: e.level, equipment: e.equipment, reps: e.reps })) });
});

router.post('/programs/:id/activate', requireAuth, (req, res) => {
  const p = ownProgram(req, req.params.id);
  if (p.status !== 'draft' && p.status !== 'interrupted') fail(400, 'Ce programme ne peut pas être activé.');
  const a = JSON.parse(p.answers);
  needAccess(req, a.place);
  db.transaction(() => {
    db.prepare("UPDATE programs SET status = 'interrupted', updated_at = datetime('now') WHERE user_id = ? AND status = 'active' AND id <> ?").run(req.user.id, p.id);
    if (p.status === 'draft') {
      const start = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.startDate || '') ? req.body.startDate : today();
      if (start < today()) fail(400, 'La date de début ne peut pas être passée.');
      const pattern = DAY_PATTERNS[a.perWeek];
      const st = db.prepare('UPDATE program_days SET scheduled_date = ? WHERE id = ?');
      for (const d of db.prepare('SELECT * FROM program_days WHERE program_id = ?').all(p.id)) st.run(addDays(start, (d.week - 1) * 7 + pattern[d.slot]), d.id);
      db.prepare("UPDATE programs SET status = 'active', start_date = ?, updated_at = datetime('now') WHERE id = ?").run(start, p.id);
    } else db.prepare("UPDATE programs SET status = 'active', updated_at = datetime('now') WHERE id = ?").run(p.id);
  })();
  res.json({ program: programPayload(db.prepare('SELECT * FROM programs WHERE id = ?').get(p.id), req.user) });
});

router.post('/programs/:id/interrupt', requireAuth, (req, res) => {
  const p = ownProgram(req, req.params.id);
  if (p.status !== 'active') fail(400, 'Ce programme n\'est pas en cours.');
  db.prepare("UPDATE programs SET status = 'interrupted', updated_at = datetime('now') WHERE id = ?").run(p.id);
  res.json({ program: programPayload(db.prepare('SELECT * FROM programs WHERE id = ?').get(p.id), req.user) });
});
router.delete('/programs/:id', requireAuth, (req, res) => {
  const p = ownProgram(req, req.params.id);
  db.prepare('DELETE FROM programs WHERE id = ?').run(p.id);
  res.json({ ok: true });
});
router.patch('/programs/:id/reminders', requireAuth, (req, res) => {
  const p = ownProgram(req, req.params.id);
  const enabled = !!req.body?.enabled;
  const time = /^\d{2}:\d{2}$/.test(req.body?.time || '') ? req.body.time : '18:00';
  db.prepare('UPDATE programs SET reminders = ? WHERE id = ?').run(JSON.stringify({ enabled, time }), p.id);
  res.json({ program: programPayload(db.prepare('SELECT * FROM programs WHERE id = ?').get(p.id), req.user) });
});

// Séance manquée : rien n'est déplacé automatiquement. L'utilisatrice choisit.
router.post('/days/:id/resolve', requireAuth, (req, res) => {
  const d = ownDay(req, req.params.id);
  if (d.status !== 'planned') fail(400, 'Cette séance est déjà traitée.');
  const action = req.body?.action;
  if (action === 'reschedule') {
    const date = req.body?.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date < today()) fail(400, 'Choisis une date à partir d\'aujourd\'hui.');
    db.prepare('UPDATE program_days SET scheduled_date = ? WHERE id = ?').run(date, d.id);
  } else if (action === 'skip') {
    db.prepare("UPDATE program_days SET status = 'skipped' WHERE id = ?").run(d.id);
  } else if (action === 'missed') {
    db.prepare("UPDATE program_days SET status = 'missed' WHERE id = ?").run(d.id);
  } else if (action === 'shift') {
    // Décaler cette séance et toutes les suivantes du même nombre de jours
    const n = Math.round(Number(req.body?.days));
    if (!(n >= 1 && n <= 14)) fail(400, 'Décalage invalide.');
    const rows = db.prepare("SELECT * FROM program_days WHERE program_id = ? AND status = 'planned' AND scheduled_date >= ?").all(d.program_id, d.scheduled_date);
    const st = db.prepare('UPDATE program_days SET scheduled_date = ? WHERE id = ?');
    db.transaction(() => rows.forEach(r => st.run(addDays(r.scheduled_date, n), r.id)))();
  } else fail(400, 'Action inconnue.');
  res.json({ program: programPayload(db.prepare('SELECT * FROM programs WHERE id = ?').get(d.program_id), req.user) });
});

router.post('/days/:id/log', requireAuth, (req, res) => {
  const d = ownDay(req, req.params.id);
  const exerciseId = str(req.body?.exerciseId, { max: 80, name: 'L\'exercice' });
  const list = JSON.parse(d.exercises);
  const idx = list.findIndex(x => x.id === exerciseId);
  if (idx < 0) fail(400, 'Cet exercice ne fait pas partie de la séance.');
  const status = ['done', 'not_done', 'replaced'].includes(req.body?.status) ? req.body.status : fail(400, 'Statut invalide.');
  let replacedBy = null;
  if (status === 'replaced') {
    const a = JSON.parse(d.answers);
    const pains = new Set(db.prepare('SELECT exercise_id FROM pain_flags WHERE user_id = ?').all(req.user.id).map(p => p.exercise_id));
    replacedBy = String(req.body?.replacedBy || '');
    if (!alternativesFor(exerciseId, a, pains).some(e => e.id === replacedBy)) fail(400, 'Remplacement non adapté.');
    list[idx] = { ...list[idx], id: replacedBy, replaced: exerciseId };
    db.prepare('UPDATE program_days SET exercises = ? WHERE id = ?').run(JSON.stringify(list), d.id);
  }
  db.prepare('DELETE FROM exercise_logs WHERE program_day_id = ? AND exercise_id = ?').run(d.id, exerciseId);
  db.prepare('INSERT INTO exercise_logs (user_id, program_day_id, session_id, exercise_id, status, replaced_by, sets_done, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(req.user.id, d.id, d.session_id, exerciseId, status, replacedBy, Number.isInteger(req.body?.setsDone) ? req.body.setsDone : null, str(req.body?.note, { max: 300, optional: true, name: 'La note' }));
  res.json({ ok: true, exercises: list });
});
router.delete('/days/:id/log/:exerciseId', requireAuth, (req, res) => {
  const d = ownDay(req, req.params.id);
  db.prepare('DELETE FROM exercise_logs WHERE program_day_id = ? AND exercise_id = ?').run(d.id, String(req.params.exerciseId));
  res.json({ ok: true });
});

router.post('/days/:id/complete', requireAuth, (req, res) => {
  const d = ownDay(req, req.params.id);
  if (d.status === 'done') fail(400, 'Séance déjà terminée.');
  const status = req.body?.interrupted ? 'interrupted' : 'done';
  db.prepare("UPDATE program_days SET status = ?, completed_at = datetime('now'), feedback = ? WHERE id = ?")
    .run(status, str(req.body?.feedback, { max: 500, optional: true, name: 'Le ressenti' }), d.id);
  const left = db.prepare("SELECT COUNT(*) n FROM program_days WHERE program_id = ? AND status = 'planned'").get(d.program_id).n;
  if (!left) db.prepare("UPDATE programs SET status = 'completed', updated_at = datetime('now') WHERE id = ?").run(d.program_id);
  res.json({ program: programPayload(db.prepare('SELECT * FROM programs WHERE id = ?').get(d.program_id), req.user) });
});

// Douleur : l'exercice n'est plus jamais reproposé ; il est remplacé dans les séances à venir.
router.post('/pain', requireAuth, (req, res) => {
  const id = str(req.body?.exerciseId, { max: 80, name: 'L\'exercice' });
  const ex = exById();
  if (!ex[id]) fail(404, 'Exercice introuvable.');
  db.prepare('INSERT OR REPLACE INTO pain_flags (user_id, exercise_id, note) VALUES (?, ?, ?)').run(req.user.id, id, str(req.body?.note, { max: 300, optional: true, name: 'La note' }));
  const changes = [];
  const pains = new Set(db.prepare('SELECT exercise_id FROM pain_flags WHERE user_id = ?').all(req.user.id).map(p => p.exercise_id));
  const rows = db.prepare("SELECT d.*, p.answers FROM program_days d JOIN programs p ON p.id = d.program_id WHERE p.user_id = ? AND p.status IN ('draft','active','interrupted') AND d.status = 'planned'").all(req.user.id);
  const st = db.prepare('UPDATE program_days SET exercises = ? WHERE id = ?');
  for (const r of rows) {
    const list = JSON.parse(r.exercises);
    if (!list.some(x => x.id === id)) continue;
    const a = JSON.parse(r.answers);
    const used = new Set(list.map(x => x.id));
    const alt = alternativesFor(id, a, pains, used)[0];
    const next = alt ? list.map(x => (x.id === id ? { ...x, id: alt.id, replaced: id } : x)) : list.filter(x => x.id !== id);
    st.run(JSON.stringify(next), r.id);
    changes.push(alt ? alt.name : null);
  }
  res.json({ ok: true, replacedIn: changes.length, replacement: changes.find(Boolean) || null });
});
router.delete('/pain/:exerciseId', requireAuth, (req, res) => {
  db.prepare('DELETE FROM pain_flags WHERE user_id = ? AND exercise_id = ?').run(req.user.id, String(req.params.exerciseId));
  res.json({ ok: true });
});
router.get('/pain', requireAuth, (req, res) => {
  const ex = exById();
  res.json({ flags: db.prepare('SELECT * FROM pain_flags WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id).map(f => ({ id: f.exercise_id, name: ex[f.exercise_id]?.name || f.exercise_id, note: f.note, date: f.created_at })) });
});

router.get('/history', requireAuth, (req, res) => {
  const all = Object.fromEntries(sessions(true).map(s => [s.id, s]));
  const rows = db.prepare(`SELECT d.*, p.id AS pid FROM program_days d JOIN programs p ON p.id = d.program_id
    WHERE p.user_id = ? AND d.status IN ('done','interrupted','missed','skipped') ORDER BY COALESCE(d.completed_at, d.scheduled_date) DESC LIMIT 200`).all(req.user.id);
  const logs = db.prepare('SELECT program_day_id, status, COUNT(*) n FROM exercise_logs WHERE user_id = ? GROUP BY program_day_id, status').all(req.user.id);
  const byDay = {};
  for (const l of logs) (byDay[l.program_day_id] ||= {})[l.status] = l.n;
  const done = rows.filter(r => r.status === 'done');
  const weeks = {};
  for (const r of done) { const k = (r.completed_at || r.scheduled_date || '').slice(0, 10); weeks[k] = (weeks[k] || 0) + 1; }
  res.json({
    history: rows.map(r => ({ id: r.id, date: (r.completed_at || r.scheduled_date || '').slice(0, 10), status: r.status, name: all[r.session_id]?.name || r.session_id, place: all[r.session_id]?.place, feedback: r.feedback, logs: byDay[r.id] || {} })),
    totals: { sessions: done.length, exercises: db.prepare("SELECT COUNT(*) n FROM exercise_logs WHERE user_id = ? AND status <> 'not_done'").get(req.user.id).n },
  });
});

module.exports = { router, exercises, sessions };
