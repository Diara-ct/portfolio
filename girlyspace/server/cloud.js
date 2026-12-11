'use strict';
// Sauvegarde continue dans le stockage Supabase (bucket privé « donnees »), pour les hébergements sans disque
// permanent (offre gratuite de Render) :
//  - au démarrage, la dernière copie de la base est restaurée AVANT d'ouvrir la base ;
//  - ensuite, chaque modification est recopiée dans les secondes qui suivent (et à l'arrêt du serveur) ;
//  - les fichiers envoyés par les membres (photos de stories, de moodboards, avatars…) y sont aussi copiés,
//    et re-téléchargés à la demande après un redémarrage ;
//  - une copie datée est gardée chaque jour (14 jours glissants).
// Inactif tant que SUPABASE_SECRET_KEY n'est pas défini (développement, tests).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const URL_BASE = (process.env.SUPABASE_URL || 'https://fytfnplyyihjmjsgllsw.supabase.co').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SECRET_KEY || '';
const BUCKET = process.env.SUPABASE_DATA_BUCKET || 'donnees';
const PREFIX = (process.env.SUPABASE_DATA_PREFIX || 'girlyspace').replace(/\/+$/, '');
const ENABLED = !!KEY;
const INSTANCE = crypto.randomBytes(9).toString('base64url');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'girlyspace.db');

// Clé « legacy » (JWT) : en-têtes apikey + Authorization. Nouvelle clé secrète (sb_secret_…) : apikey seul, la passerelle
// Supabase s'occupe du reste ; si le stockage réclame quand même Authorization, on bascule automatiquement.
let bearer = KEY.startsWith('eyJ');
const headers = extra => ({ apikey: KEY, ...(bearer ? { Authorization: `Bearer ${KEY}` } : {}), ...extra });
const authIssue = (status, text) => [400, 401, 403].includes(status) && /authorization|jwt|signature/i.test(text);
async function call(url, opts) {
  let r = await fetch(url, { ...opts, headers: headers(opts.extra) });
  if (!r.ok) {
    const t = await r.clone().text();
    if (authIssue(r.status, t)) { bearer = !bearer; r = await fetch(url, { ...opts, headers: headers(opts.extra) }); }
  }
  return r;
}
const objUrl = p => `${URL_BASE}/storage/v1/object/${BUCKET}/${p.split('/').map(encodeURIComponent).join('/')}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function put(p, body, type = 'application/octet-stream') {
  const r = await call(objUrl(p), { method: 'POST', extra: { 'Content-Type': type, 'x-upsert': 'true', 'Cache-Control': 'no-store' }, body });
  if (!r.ok) throw new Error(`stockage ${r.status} ${(await r.text()).slice(0, 200)}`);
}
/** null si l'objet n'existe pas ; erreur pour tout autre problème (pour ne jamais repartir d'une base vide par erreur). */
async function getObj(p) {
  const r = await call(objUrl(p).replace('/object/', '/object/authenticated/'), {});
  if (r.ok) return Buffer.from(await r.arrayBuffer());
  const t = await r.text();
  if (r.status === 404 || (r.status === 400 && /not.?found/i.test(t))) return null;
  throw new Error(`stockage ${r.status} ${t.slice(0, 200)}`);
}
async function remove(paths) {
  const r = await call(`${URL_BASE}/storage/v1/object/${BUCKET}`, { method: 'DELETE', extra: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) });
  if (!r.ok) throw new Error(`stockage ${r.status}`);
}
async function retry(fn, tries = 4) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) { if (i >= tries - 1) throw e; await sleep(800 * 2 ** i); }
  }
}

// ---------- Base de données ----------
/** À appeler avant d'ouvrir la base. */
async function restore() {
  if (!ENABLED) return { restored: false, reason: 'désactivé' };
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const buf = await retry(() => getObj(`${PREFIX}/girlyspace.db`));
  if (!buf) { console.log('[sauvegarde] aucune copie distante : nouvelle base'); return { restored: false, reason: 'vide' }; }
  for (const f of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) { try { fs.unlinkSync(f); } catch { /* absent */ } }
  fs.writeFileSync(DB_FILE, buf, { mode: 0o600 });
  console.log(`[sauvegarde] base restaurée (${Math.round(buf.length / 1024)} Ko)`);
  return { restored: true, size: buf.length };
}

let db = null;
let lastChanges = -1;
let busy = null;
let stopped = false;
let lastDaily = '';

async function ownsLease() {
  const b = await getObj(`${PREFIX}/instance.json`);
  return !b || JSON.parse(b.toString()).id === INSTANCE;
}

async function snapshot(force = false) {
  if (!ENABLED || !db || stopped) return;
  if (busy) return busy;
  busy = (async () => {
    const changes = db.prepare('SELECT total_changes() n').get().n;
    if (!force && changes === lastChanges) return;
    // Une autre instance (nouveau déploiement) a pris le relais : on n'écrase plus sa copie.
    if (!(await ownsLease())) { stopped = true; console.warn('[sauvegarde] une instance plus récente a pris le relais'); return; }
    await pending();
    const tmp = path.join(path.dirname(DB_FILE), `.snapshot-${INSTANCE}.db`);
    await db.backup(tmp);
    const buf = fs.readFileSync(tmp);
    fs.unlinkSync(tmp);
    await retry(() => put(`${PREFIX}/girlyspace.db`, buf));
    lastChanges = changes;
    const day = new Date().toISOString().slice(0, 10);
    if (day !== lastDaily) {
      lastDaily = day;
      await put(`${PREFIX}/sauvegardes/${day}.db`, buf).catch(e => console.error('[sauvegarde] copie du jour', e.message));
      const old = new Date(Date.now() - 15 * 864e5).toISOString().slice(0, 10);
      remove([`${PREFIX}/sauvegardes/${old}.db`]).catch(() => {});
    }
  })().catch(e => console.error('[sauvegarde] échec', e.message)).finally(() => { busy = null; });
  return busy;
}

/** Démarre la recopie automatique (après ouverture de la base). */
async function startSync(database, { every = 5000 } = {}) {
  if (!ENABLED) return;
  db = database;
  await retry(() => put(`${PREFIX}/instance.json`, JSON.stringify({ id: INSTANCE, at: new Date().toISOString() }), 'application/json'));
  await snapshot(true);
  const t = setInterval(() => snapshot(), every);
  t.unref();
  let quitting = false;
  const quit = async sig => {
    if (quitting) return; quitting = true;
    console.log(`[sauvegarde] arrêt (${sig}) : dernière copie…`);
    clearInterval(t);
    await Promise.race([(async () => { await busy; await snapshot(); })(), sleep(20000)]);
    process.exit(0);
  };
  process.on('SIGTERM', () => quit('SIGTERM'));
  process.on('SIGINT', () => quit('SIGINT'));
}

// ---------- Fichiers envoyés ----------
const queue = new Set();
/** Copie un fichier envoyé (en arrière-plan, avec nouvelles tentatives). */
function pushFile(name, buffer, mime) {
  if (!ENABLED) return;
  const job = retry(() => put(`${PREFIX}/fichiers/${name}`, buffer, mime), 5)
    .catch(e => console.error('[sauvegarde] fichier', name, e.message))
    .finally(() => queue.delete(job));
  queue.add(job);
}
function dropFile(name) {
  if (!ENABLED) return;
  remove([`${PREFIX}/fichiers/${name}`]).catch(e => console.error('[sauvegarde] suppression', name, e.message));
}
/** Garantit la présence locale d'un fichier (re-téléchargé après un redémarrage). */
async function ensureLocal(file) {
  if (fs.existsSync(file)) return true;
  if (!ENABLED) return false;
  const buf = await getObj(`${PREFIX}/fichiers/${path.basename(file)}`).catch(() => null);
  if (!buf) return false;
  fs.writeFileSync(file, buf, { mode: 0o600 });
  return true;
}
const pending = () => Promise.allSettled([...queue]);

module.exports = { ENABLED, restore, startSync, snapshot, pushFile, dropFile, ensureLocal, pending, INSTANCE };
