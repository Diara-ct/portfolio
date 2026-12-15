'use strict';
// Administration — réservée à la propriétaire (vérifié côté serveur sur chaque route).
const express = require('express');
const crypto = require('crypto');
const { db, getSetting, setSetting } = require('../db');
const { fail, str, intId, uploader, saveUpload, deleteUpload, sha256, audit, notify } = require('../util');
const { requireOwner } = require('../auth');
const { AREAS, grant } = require('../access');
const { fulfill, productOut, orderOut } = require('./shop');
const { BEAUTY, beautyOut, inspoOut } = require('./content');
const { rowToRecipe } = require('./nourish');
const { parseIngredient, slugify, CATEGORIES } = require('../content/recipes');
const { importManuscript } = require('../seed');

const router = express.Router();
router.use(requireOwner);

const bool = v => (v === true || v === 'true' || v === 1 || v === '1' ? 1 : 0);

router.get('/overview', (req, res) => {
  const n = sql => db.prepare(sql).get().n;
  res.json({
    users: n('SELECT COUNT(*) n FROM users'),
    paidOrders: n("SELECT COUNT(*) n FROM orders WHERE status = 'paid'"),
    waveToValidate: n("SELECT COUNT(*) n FROM orders WHERE status = 'awaiting_validation'"),
    openReports: n("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
    revenue: db.prepare("SELECT currency, SUM(amount) total FROM orders WHERE status = 'paid' GROUP BY currency").all(),
    providers: { stripe: !!(process.env.STRIPE_SECRET_KEY || process.env.KEY_STRIPE), stripeWebhook: !!process.env.STRIPE_WEBHOOK_SECRET, wave: !!process.env.WAVE_API_KEY, waveWebhook: !!process.env.WAVE_WEBHOOK_SECRET, mail: !!process.env.SMTP_URL },
    unpricedProducts: n('SELECT COUNT(*) n FROM products WHERE price_eur_cents IS NULL AND price_xof IS NULL'),
    bookChapters: n('SELECT COUNT(*) n FROM book_chapters'),
  });
});

// ---------- Musique ----------
const music = require('./music');
router.get('/songs', (req, res) => res.json({ songs: db.prepare('SELECT * FROM songs ORDER BY position, id').all().map(s => ({ ...music.out(s), published: !!s.published })) }));
function songFields(b, e = {}) {
  const has = k => b[k] !== undefined;
  const year = has('year') ? (String(b.year).trim() ? Number(b.year) : null) : e.year ?? null;
  if (year !== null && !(Number.isInteger(year) && year >= 1900 && year <= 2100)) fail(400, 'Année invalide.');
  return {
    title: has('title') ? str(b.title, { min: 1, max: 120, name: 'Le titre' }) : e.title,
    artist: has('artist') ? str(b.artist, { min: 1, max: 120, name: 'L\'artiste' }) : e.artist,
    album: has('album') ? str(b.album, { max: 120, optional: true, name: 'L\'album' }) || '' : (e.album ?? ''),
    year,
    category: has('category') ? str(b.category, { max: 60, optional: true, name: 'La catégorie' }) || '' : (e.category ?? ''),
    youtube_id: has('youtube') ? music.youtubeId(b.youtube) : (e.youtube_id ?? ''),
    explicit: has('explicit') ? bool(b.explicit) : (e.explicit ?? 0),
    about_fr: has('aboutFr') ? str(b.aboutFr, { max: 4000, optional: true, name: 'La présentation' }) || '' : (e.about_fr ?? ''),
    about_en: has('aboutEn') ? str(b.aboutEn, { max: 4000, optional: true, name: 'La présentation' }) || '' : (e.about_en ?? ''),
    about_es: has('aboutEs') ? str(b.aboutEs, { max: 4000, optional: true, name: 'La présentation' }) || '' : (e.about_es ?? ''),
    published: has('published') ? bool(b.published) : (e.published ?? 1),
  };
}
router.post('/songs', (req, res) => {
  const f = songFields(req.body || {});
  const r = db.prepare('INSERT INTO songs (title, artist, album, year, category, youtube_id, explicit, about_fr, about_en, about_es, published, position) VALUES (@title, @artist, @album, @year, @category, @youtube_id, @explicit, @about_fr, @about_en, @about_es, @published, (SELECT COALESCE(MAX(position),0)+1 FROM songs))').run(f);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});
router.patch('/songs/:id', (req, res) => {
  const e = db.prepare('SELECT * FROM songs WHERE id = ?').get(intId(req.params.id));
  if (!e) fail(404, 'Chanson introuvable.');
  const f = songFields(req.body || {}, e);
  db.prepare('UPDATE songs SET title=@title, artist=@artist, album=@album, year=@year, category=@category, youtube_id=@youtube_id, explicit=@explicit, about_fr=@about_fr, about_en=@about_en, about_es=@about_es, published=@published WHERE id=@id').run({ ...f, id: e.id });
  res.json({ ok: true });
});
// Remplissage automatique depuis les chaînes officielles (clé YOUTUBE_API_KEY sur le serveur)
const autofill = require('../music-autofill');
router.get('/music/autofill', (req, res) => res.json({ hasKey: !!process.env.YOUTUBE_API_KEY, ...autofill.status() }));
router.post('/music/autofill', async (req, res) => {
  const b = req.body || {};
  let artists;
  if (b.name !== undefined) {
    const name = str(b.name, { min: 1, max: 80, name: 'Le nom de l\'artiste' });
    const count = Math.min(50, Math.max(1, Number(b.count) || 20));
    artists = [{ name, count }];
  }
  try { await autofill.run(artists); } catch (e) { fail(400, e.message); }
  res.json({ ok: true });
});
router.post('/music/artist/:slug/cover', uploader('image'), (req, res) => {
  const a = db.prepare('SELECT * FROM music_artists WHERE slug = ?').get(String(req.params.slug));
  if (!a) fail(404, 'Vinyle introuvable.');
  const up = saveUpload(req.file, 'image', req.user.id, 'content');
  db.prepare('UPDATE music_artists SET image = ? WHERE id = ?').run(`/api/media/${up}`, a.id);
  const old = (/^\/api\/media\/(\d+)$/.exec(a.image || '') || [])[1];
  if (old) deleteUpload(Number(old));
  res.json({ image: `/api/media/${up}` });
});
router.patch('/music/artist/:slug', (req, res) => {
  const a = db.prepare('SELECT * FROM music_artists WHERE slug = ?').get(String(req.params.slug));
  if (!a) fail(404, 'Vinyle introuvable.');
  const b = req.body || {}, t = (k, e) => (b[k] !== undefined ? str(b[k], { max: 3000, optional: true, name: 'La biographie' }) || '' : e);
  db.prepare('UPDATE music_artists SET bio_fr = ?, bio_en = ?, bio_es = ? WHERE id = ?').run(t('bioFr', a.bio_fr), t('bioEn', a.bio_en), t('bioEs', a.bio_es), a.id);
  res.json({ ok: true });
});
router.get('/music/artist/:slug', (req, res) => {
  const a = db.prepare('SELECT * FROM music_artists WHERE slug = ?').get(String(req.params.slug));
  if (!a) fail(404, 'Vinyle introuvable.');
  res.json({ artist: a });
});
router.delete('/music/artist/:slug', (req, res) => {
  const a = db.prepare('SELECT * FROM music_artists WHERE slug = ?').get(String(req.params.slug));
  const name = a?.name || null;
  if (!name) fail(404, 'Vinyle introuvable.');
  const r = db.prepare('DELETE FROM songs WHERE lower(artist) = lower(?)').run(name);
  db.prepare('DELETE FROM music_artists WHERE id = ?').run(a.id);
  res.json({ ok: true, removed: r.changes });
});
router.delete('/songs/:id', (req, res) => { db.prepare('DELETE FROM songs WHERE id = ?').run(intId(req.params.id)); res.json({ ok: true }); });

// ---------- Membres : combien d'inscrites, nouvelles, actives, avec accès payant ----------
router.get('/members', (req, res) => {
  const n = (sql, ...a) => db.prepare(sql).get(...a).n;
  const M = "FROM users WHERE role != 'owner'";
  const paid = `SELECT DISTINCT user_id FROM entitlements WHERE revoked = 0 AND (expires_at IS NULL OR expires_at > datetime('now'))`;
  res.json({
    total: n(`SELECT COUNT(*) n ${M}`),
    today: n(`SELECT COUNT(*) n ${M} AND date(created_at) = date('now')`),
    week: n(`SELECT COUNT(*) n ${M} AND created_at > datetime('now','-7 days')`),
    month: n(`SELECT COUNT(*) n ${M} AND created_at > datetime('now','-30 days')`),
    active7: n(`SELECT COUNT(*) n ${M} AND last_seen_at > datetime('now','-7 days')`),
    active30: n(`SELECT COUNT(*) n ${M} AND last_seen_at > datetime('now','-30 days')`),
    paid: n(`SELECT COUNT(*) n ${M} AND id IN (${paid})`),
    byMonth: db.prepare(`SELECT strftime('%Y-%m', created_at) month, COUNT(*) n ${M} AND created_at > date('now','start of month','-11 months') GROUP BY month ORDER BY month`).all(),
    byAccess: db.prepare(`SELECT e.key, COUNT(DISTINCT e.user_id) n FROM entitlements e JOIN users u ON u.id = e.user_id AND u.role != 'owner' WHERE e.revoked = 0 AND (e.expires_at IS NULL OR e.expires_at > datetime('now')) GROUP BY e.key ORDER BY n DESC`).all(),
    byCommunity: db.prepare('SELECT c.name, c.flag, COUNT(m.user_id) n FROM communities c LEFT JOIN community_members m ON m.community_id = c.id GROUP BY c.id ORDER BY n DESC, c.position').all(),
    areas: require('../access').AREAS,
    latest: db.prepare(`SELECT username, first_name, created_at ${M} ORDER BY id DESC LIMIT 8`).all(),
  });
});

// ---------- Réglages ----------
router.get('/settings', (req, res) => {
  res.json({
    paywall: { ...require('../access').DEFAULT_PAYWALL, ...getSetting('paywall', {}) },
    waveNumber: getSetting('wave_number', '+221 78 511 95 81'), waveManual: getSetting('wave_manual_enabled', true),
    home: getSetting('home', {}), areas: AREAS,
  });
});
router.put('/settings', (req, res) => {
  const b = req.body || {};
  if (b.paywall) setSetting('paywall', Object.fromEntries(Object.keys(AREAS).map(k => [k, b.paywall[k] !== false])));
  if (b.waveNumber !== undefined) setSetting('wave_number', str(b.waveNumber, { max: 30, name: 'Le numéro Wave' }));
  if (b.waveManual !== undefined) setSetting('wave_manual_enabled', !!b.waveManual);
  if (b.home) setSetting('home', { intro: str(b.home.intro, { max: 1000, optional: true, name: 'Le texte d\'accueil' }) });
  audit(req.user.id, 'settings');
  res.json({ ok: true });
});

// ---------- Offres et prix ----------
router.get('/products', (req, res) => {
  res.json({ products: db.prepare('SELECT * FROM products ORDER BY position').all().map(p => ({ ...productOut(p), active: !!p.active })), areas: AREAS });
});
function productFields(b, existing = {}) {
  const name = b.name !== undefined ? str(b.name, { max: 80, name: 'Le nom' }) : existing.name;
  const description = b.description !== undefined ? str(b.description, { max: 600, optional: true, name: 'La description' }) : existing.description;
  const price = v => { if (v === null || v === '' || v === undefined) return null; const x = Number(v); if (!(x >= 0) || x > 100000) fail(400, 'Prix invalide.'); return x; };
  const eur = b.priceEur !== undefined ? price(b.priceEur) : (existing.price_eur_cents != null ? existing.price_eur_cents / 100 : null);
  const xof = b.priceXof !== undefined ? price(b.priceXof) : existing.price_xof;
  if (xof != null && xof > 0 && xof < 100) fail(400, 'Le prix en francs CFA semble trop bas.');
  const billing = b.billing !== undefined ? (['one_time', 'monthly', 'yearly'].includes(b.billing) ? b.billing : fail(400, 'Facturation invalide.')) : existing.billing;
  const grants = b.grants !== undefined ? (Array.isArray(b.grants) && b.grants.length && b.grants.every(g => AREAS[g]) ? b.grants : fail(400, 'Accès accordés invalides.')) : JSON.parse(existing.grants);
  const active = b.active !== undefined ? bool(b.active) : existing.active;
  if (active && eur == null && xof == null) fail(400, 'Fixe au moins un prix avant d\'activer cette offre.');
  return { name, description, eur: eur == null ? null : Math.round(eur * 100), xof: xof == null ? null : Math.round(xof), billing, grants: JSON.stringify(grants), active };
}
router.post('/products', (req, res) => {
  const f = productFields({ active: 0, billing: 'one_time', ...req.body });
  const id = slugify(f.name).slice(0, 40) || crypto.randomBytes(4).toString('hex');
  if (db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) fail(409, 'Une offre porte déjà ce nom.');
  db.prepare('INSERT INTO products (id, name, description, grants, price_eur_cents, price_xof, billing, active, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position),0)+1 FROM products))')
    .run(id, f.name, f.description, f.grants, f.eur, f.xof, f.billing, f.active);
  audit(req.user.id, 'product_create', id);
  res.status(201).json({ ok: true });
});
router.patch('/products/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(String(req.params.id));
  if (!p) fail(404, 'Offre introuvable.');
  const f = productFields(req.body || {}, p);
  db.prepare("UPDATE products SET name=?, description=?, grants=?, price_eur_cents=?, price_xof=?, billing=?, active=?, updated_at=datetime('now') WHERE id=?")
    .run(f.name, f.description, f.grants, f.eur, f.xof, f.billing, f.active, p.id);
  audit(req.user.id, 'product_update', `${p.id} eur=${f.eur} xof=${f.xof} active=${f.active}`);
  res.json({ ok: true });
});

// ---------- Commandes ----------
router.get('/orders', (req, res) => {
  const st = req.query.status;
  const rows = st ? db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC LIMIT 300').all(String(st)) : db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 300').all();
  res.json({ orders: rows.map(o => ({ ...orderOut(o), customerRef: o.customer_ref, providerRef: o.provider_ref, user: db.prepare('SELECT id, username, first_name, last_name, email FROM users WHERE id = ?').get(o.user_id) })) });
});
router.post('/orders/:id/validate', (req, res) => {
  const o = db.prepare("SELECT * FROM orders WHERE id = ? AND provider = 'wave_manual'").get(intId(req.params.id));
  if (!o) fail(404, 'Commande introuvable.');
  if (o.status !== 'awaiting_validation') fail(400, 'Seul un transfert Wave déclaré par la cliente peut être validé.');
  fulfill(o.id, null);
  audit(req.user.id, 'wave_validate', String(o.id));
  res.json({ ok: true });
});
router.post('/orders/:id/reject', (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(intId(req.params.id));
  if (!o || o.status === 'paid') fail(400, 'Commande non modifiable.');
  db.prepare("UPDATE orders SET status = 'failed', error = ?, updated_at = datetime('now') WHERE id = ?").run(str(req.body?.reason, { max: 200, optional: true, name: 'Le motif' }) || 'Transfert non retrouvé', o.id);
  notify(o.user_id, 'order_failed', null, { orderId: o.id });
  audit(req.user.id, 'order_reject', String(o.id));
  res.json({ ok: true });
});

// ---------- Codes d'accès ----------
function newCode() {
  for (let i = 0; i < 50; i++) {
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    if (!db.prepare('SELECT 1 FROM access_codes WHERE code_hash = ?').get(sha256(`gs-code:${code}`))) return code;
  }
  fail(500, 'Impossible de générer un code unique.');
}
router.get('/codes', (req, res) => {
  const rows = db.prepare(`SELECT c.*, p.name AS product, u.username FROM access_codes c JOIN products p ON p.id = c.product_id LEFT JOIN users u ON u.id = c.redeemed_by ORDER BY c.id DESC LIMIT 500`).all();
  res.json({ codes: rows.map(c => ({ id: c.id, hint: `••••${c.hint}`, product: c.product, status: c.status, label: c.label, username: c.username, redeemedAt: c.redeemed_at, createdAt: c.created_at })) });
});
router.post('/codes', (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(String(req.body?.productId || ''));
  if (!p) fail(404, 'Offre introuvable.');
  const count = Math.round(Number(req.body?.count) || 1);
  if (count < 1 || count > 200) fail(400, 'Entre 1 et 200 codes à la fois.');
  const label = str(req.body?.label, { max: 80, optional: true, name: 'Le libellé' });
  const codes = [];
  db.transaction(() => {
    for (let i = 0; i < count; i++) {
      const c = newCode();
      db.prepare('INSERT INTO access_codes (code_hash, hint, product_id, label) VALUES (?, ?, ?, ?)').run(sha256(`gs-code:${c}`), c.slice(-2), p.id, label);
      codes.push(c);
    }
  })();
  audit(req.user.id, 'codes_create', `${count} ${p.id}`);
  // Les codes en clair ne sont affichés qu'une seule fois : seule leur empreinte est conservée.
  res.status(201).json({ codes, product: p.name });
});
router.post('/codes/:id/revoke', (req, res) => {
  const r = db.prepare("UPDATE access_codes SET status = 'revoked' WHERE id = ? AND status = 'unused'").run(intId(req.params.id));
  if (!r.changes) fail(400, 'Seul un code non utilisé peut être révoqué.');
  res.json({ ok: true });
});

// ---------- Comptes (gestion minimale) ----------
router.get('/users', (req, res) => {
  const q = `%${String(req.query.q || '').trim()}%`;
  const rows = db.prepare('SELECT id, username, first_name, last_name, email, role, created_at FROM users WHERE username LIKE ? OR email LIKE ? OR last_name LIKE ? ORDER BY id DESC LIMIT 100').all(q, q, q);
  res.json({ users: rows });
});
router.get('/users/:id', (req, res) => {
  const u = db.prepare('SELECT id, username, first_name, last_name, email, phone, role, created_at FROM users WHERE id = ?').get(intId(req.params.id));
  if (!u) fail(404, 'Compte introuvable.');
  const ents = db.prepare('SELECT * FROM entitlements WHERE user_id = ? ORDER BY id DESC').all(u.id);
  res.json({ user: u, entitlements: ents.map(e => ({ id: e.id, key: e.key, area: AREAS[e.key], source: e.source, device: e.device_id ? `${e.device_id.slice(0, 6)}…` : 'non lié', expiresAt: e.expires_at, revoked: !!e.revoked, createdAt: e.created_at })) });
});
router.post('/users/:id/entitlements', (req, res) => {
  const u = db.prepare('SELECT id FROM users WHERE id = ?').get(intId(req.params.id));
  if (!u) fail(404, 'Compte introuvable.');
  const key = AREAS[req.body?.key] ? req.body.key : fail(400, 'Accès inconnu.');
  grant(u.id, [key], 'admin', `by:${req.user.id}`);
  notify(u.id, 'access_granted', null, { product: AREAS[key] });
  audit(req.user.id, 'grant', `${u.id} ${key}`);
  res.json({ ok: true });
});
router.post('/entitlements/:id/revoke', (req, res) => {
  db.prepare('UPDATE entitlements SET revoked = 1 WHERE id = ?').run(intId(req.params.id));
  audit(req.user.id, 'revoke', req.params.id);
  res.json({ ok: true });
});
router.post('/entitlements/:id/reset-device', (req, res) => {
  db.prepare('UPDATE entitlements SET device_id = NULL WHERE id = ?').run(intId(req.params.id));
  audit(req.user.id, 'reset_device', req.params.id);
  res.json({ ok: true });
});
router.delete('/users/:id', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(intId(req.params.id));
  if (!u) fail(404, 'Compte introuvable.');
  if (u.role === 'owner') fail(400, 'Le compte propriétaire ne peut pas être supprimé.');
  for (const up of db.prepare('SELECT id FROM uploads WHERE owner_id = ?').all(u.id)) deleteUpload(up.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  audit(req.user.id, 'user_delete', String(u.id));
  res.json({ ok: true });
});

// ---------- Signalements ----------
router.get('/reports', (req, res) => {
  const rows = db.prepare("SELECT r.*, u.username AS reporter FROM reports r LEFT JOIN users u ON u.id = r.reporter_id ORDER BY r.status = 'open' DESC, r.id DESC LIMIT 200").all();
  res.json({
    reports: rows.map(r => {
      let target = null;
      if (r.target_type === 'message') { const m = db.prepare('SELECT m.*, u.username FROM messages m JOIN users u ON u.id = m.user_id WHERE m.id = ?').get(r.target_id); target = m ? { text: m.body, author: m.username, hidden: !!m.hidden } : null; }
      if (r.target_type === 'user') { const u = db.prepare('SELECT username FROM users WHERE id = ?').get(r.target_id); target = u ? { author: u.username } : null; }
      if (r.target_type === 'moodboard') { const b = db.prepare('SELECT title, visibility FROM moodboards WHERE id = ?').get(r.target_id); target = b ? { text: b.title, hidden: b.visibility === 'private' } : null; }
      return { id: r.id, type: r.target_type, targetId: r.target_id, reason: r.reason, status: r.status, reporter: r.reporter, date: r.created_at, target };
    }),
  });
});
router.post('/reports/:id/close', (req, res) => { db.prepare("UPDATE reports SET status = 'closed' WHERE id = ?").run(intId(req.params.id)); res.json({ ok: true }); });
router.post('/messages/:id/hide', (req, res) => { db.prepare('UPDATE messages SET hidden = ? WHERE id = ?').run(bool(req.body?.hidden ?? true), intId(req.params.id)); res.json({ ok: true }); });
router.post('/moodboards/:id/unpublish', (req, res) => { db.prepare("UPDATE moodboards SET visibility = 'private' WHERE id = ?").run(intId(req.params.id)); res.json({ ok: true }); });

// ---------- Communautés ----------
router.get('/communities', (req, res) => res.json({ communities: db.prepare('SELECT * FROM communities ORDER BY position, id').all() }));
function communityFields(b, e = {}) {
  return {
    country: b.country !== undefined ? str(b.country, { min: 2, max: 60, name: 'Le pays' }) : e.country,
    name: b.name !== undefined ? str(b.name, { min: 2, max: 80, name: 'Le nom' }) : e.name,
    flag: b.flag !== undefined ? str(b.flag, { max: 8, optional: true, name: 'Le drapeau' }) || '' : (e.flag ?? ''),
    description: b.description !== undefined ? str(b.description, { max: 500, optional: true, name: 'La description' }) || '' : (e.description ?? ''),
  };
}
const dupCountry = e => { if (String(e.message).includes('UNIQUE')) fail(409, 'Une communauté existe déjà pour ce pays.', 'duplicate_country'); throw e; };
router.post('/communities', (req, res) => {
  const f = communityFields(req.body || {});
  require('./community').assertUnique(f);
  try { db.prepare('INSERT INTO communities (country, name, flag, description, position) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position),0)+1 FROM communities))').run(f.country, f.name, f.flag, f.description); } catch (e) { dupCountry(e); }
  res.status(201).json({ ok: true });
});
router.patch('/communities/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM communities WHERE id = ?').get(intId(req.params.id));
  if (!c) fail(404, 'Communauté introuvable.');
  const f = communityFields(req.body || {}, c);
  require('./community').assertUnique(f, c.id);
  try { db.prepare('UPDATE communities SET country=?, name=?, flag=?, description=? WHERE id=?').run(f.country, f.name, f.flag, f.description, c.id); } catch (e) { dupCountry(e); }
  res.json({ ok: true });
});
// Photo de couverture de la communauté (ex. le drapeau du pays)
const mediaId = cover => (/^\/api\/media\/(\d+)$/.exec(cover || '') || [])[1];
router.post('/communities/:id/cover', uploader('image'), (req, res) => {
  const c = db.prepare('SELECT * FROM communities WHERE id = ?').get(intId(req.params.id));
  if (!c) fail(404, 'Communauté introuvable.');
  const up = saveUpload(req.file, 'image', req.user.id, 'content');
  db.prepare('UPDATE communities SET cover = ? WHERE id = ?').run(`/api/media/${up}`, c.id);
  if (mediaId(c.cover)) deleteUpload(Number(mediaId(c.cover)));
  res.json({ cover: `/api/media/${up}` });
});
router.delete('/communities/:id/cover', (req, res) => {
  const c = db.prepare('SELECT * FROM communities WHERE id = ?').get(intId(req.params.id));
  if (!c) fail(404, 'Communauté introuvable.');
  db.prepare("UPDATE communities SET cover = '' WHERE id = ?").run(c.id);
  if (mediaId(c.cover)) deleteUpload(Number(mediaId(c.cover)));
  res.json({ cover: '' });
});
router.delete('/communities/:id', (req, res) => { db.prepare('DELETE FROM communities WHERE id = ?').run(intId(req.params.id)); res.json({ ok: true }); });

// ---------- BEAUTY (galeries gérées uniquement par la propriétaire) ----------
router.get('/beauty', (req, res) => res.json({ sections: BEAUTY, items: db.prepare('SELECT * FROM beauty_items ORDER BY section, category, position, id').all().map(beautyOut) }));
function beautyFields(b, e = { title: '', description: '', location: '', link: '', credit: '' }) {
  const section = b.section !== undefined ? b.section : e.section;
  if (!BEAUTY[section]) fail(400, 'Section inconnue.');
  let category = b.category !== undefined ? (b.category || null) : e.category;
  const cats = BEAUTY[section].categories;
  if (cats ? !cats[category] : category) fail(400, 'Catégorie non autorisée pour cette section.');
  if (!cats) category = null;
  return {
    section, category,
    title: b.title !== undefined ? str(b.title, { max: 120, optional: true, name: 'Le titre' }) : e.title,
    description: b.description !== undefined ? str(b.description, { max: 1000, optional: true, name: 'La description' }) : e.description,
    location: b.location !== undefined ? str(b.location, { max: 200, optional: true, name: 'L\'adresse' }) : e.location,
    link: b.link !== undefined ? str(b.link, { max: 300, optional: true, name: 'Le lien' }) : e.link,
    credit: b.credit !== undefined ? str(b.credit, { max: 200, optional: true, name: 'Le crédit photo' }) : e.credit,
    published: b.published !== undefined ? bool(b.published) : (e.published ?? 1),
  };
}
const checkLink = l => { if (l && !/^https:\/\//i.test(l)) fail(400, 'Le lien doit commencer par https://'); };
router.post('/beauty', uploader('image'), (req, res) => {
  const f = beautyFields(req.body || {});
  checkLink(f.link);
  const up = req.file ? saveUpload(req.file, 'image', req.user.id, 'content') : null;
  if (!up && f.section !== 'spots') fail(400, 'Ajoute une photo.');
  db.prepare('INSERT INTO beauty_items (section, category, title, description, location, link, credit, upload_id, published, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position),0)+1 FROM beauty_items))')
    .run(f.section, f.category, f.title, f.description, f.location, f.link, f.credit, up, f.published);
  res.status(201).json({ ok: true });
});
router.patch('/beauty/:id', uploader('image'), (req, res) => {
  const e = db.prepare('SELECT * FROM beauty_items WHERE id = ?').get(intId(req.params.id));
  if (!e) fail(404, 'Élément introuvable.');
  const f = beautyFields(req.body || {}, e);
  checkLink(f.link);
  let up = e.upload_id;
  if (req.file) { up = saveUpload(req.file, 'image', req.user.id, 'content'); deleteUpload(e.upload_id); }
  db.prepare('UPDATE beauty_items SET section=?, category=?, title=?, description=?, location=?, link=?, credit=?, upload_id=?, published=? WHERE id=?')
    .run(f.section, f.category, f.title, f.description, f.location, f.link, f.credit, up, f.published, e.id);
  res.json({ ok: true });
});
router.delete('/beauty/:id', (req, res) => {
  const e = db.prepare('SELECT * FROM beauty_items WHERE id = ?').get(intId(req.params.id));
  if (!e) fail(404, 'Élément introuvable.');
  db.prepare('DELETE FROM beauty_items WHERE id = ?').run(e.id);
  deleteUpload(e.upload_id);
  res.json({ ok: true });
});

// ---------- INSPO éditoriale ----------
router.get('/inspo', (req, res) => res.json({ items: db.prepare('SELECT * FROM inspo_items ORDER BY position, id DESC').all().map(inspoOut) }));
router.post('/inspo', uploader('image'), (req, res) => {
  const b = req.body || {};
  const up = saveUpload(req.file, 'image', req.user.id, 'content');
  db.prepare('INSERT INTO inspo_items (title, description, theme, credit, upload_id, published) VALUES (?, ?, ?, ?, ?, ?)')
    .run(str(b.title, { max: 120, optional: true, name: 'Le titre' }), str(b.description, { max: 1000, optional: true, name: 'La description' }), str(b.theme, { max: 60, optional: true, name: 'Le thème' }), str(b.credit, { max: 200, optional: true, name: 'Le crédit' }), up, b.published === undefined ? 1 : bool(b.published));
  res.status(201).json({ ok: true });
});
router.patch('/inspo/:id', uploader('image'), (req, res) => {
  const e = db.prepare('SELECT * FROM inspo_items WHERE id = ?').get(intId(req.params.id));
  if (!e) fail(404, 'Inspiration introuvable.');
  const b = req.body || {};
  let up = e.upload_id;
  if (req.file) { up = saveUpload(req.file, 'image', req.user.id, 'content'); deleteUpload(e.upload_id); }
  db.prepare('UPDATE inspo_items SET title=?, description=?, theme=?, credit=?, upload_id=?, published=? WHERE id=?').run(
    b.title !== undefined ? str(b.title, { max: 120, optional: true, name: 'Le titre' }) : e.title,
    b.description !== undefined ? str(b.description, { max: 1000, optional: true, name: 'La description' }) : e.description,
    b.theme !== undefined ? str(b.theme, { max: 60, optional: true, name: 'Le thème' }) : e.theme,
    b.credit !== undefined ? str(b.credit, { max: 200, optional: true, name: 'Le crédit' }) : e.credit,
    up, b.published !== undefined ? bool(b.published) : e.published, e.id);
  res.json({ ok: true });
});
router.delete('/inspo/:id', (req, res) => {
  const e = db.prepare('SELECT * FROM inspo_items WHERE id = ?').get(intId(req.params.id));
  if (!e) fail(404, 'Inspiration introuvable.');
  db.prepare('DELETE FROM inspo_items WHERE id = ?').run(e.id);
  deleteUpload(e.upload_id);
  res.json({ ok: true });
});

// ---------- Recettes ----------
router.get('/recipes', (req, res) => {
  res.json({ categories: CATEGORIES, recipes: db.prepare('SELECT * FROM recipes ORDER BY position').all().map(r => ({ ...rowToRecipe(r), ingredientLines: JSON.parse(r.data).ingredients.map(i => (i.group ? `[${i.group}] ` : '') + i.text) })) });
});
function recipeFromBody(b, existing) {
  const r = existing ? { ...existing } : {};
  const set = (k, v) => { if (v !== undefined) r[k] = v; };
  set('title', b.title !== undefined ? str(b.title, { max: 120, name: 'Le titre' }) : undefined);
  if (b.category !== undefined) { if (!CATEGORIES.includes(b.category)) fail(400, 'Catégorie inconnue.'); r.category = b.category; }
  for (const k of ['origin', 'description', 'difficulty', 'prepText', 'cookText', 'restText', 'presentation', 'tips', 'yield', 'servingLabel']) set(k, b[k] !== undefined ? str(b[k], { max: 2000, optional: true, name: k }) : undefined);
  for (const k of ['prepMin', 'cookMin', 'restMin']) if (b[k] !== undefined) r[k] = Math.max(0, Math.round(Number(b[k]) || 0));
  r.totalMin = (r.prepMin || 0) + (r.cookMin || 0) + (r.restMin || 0);
  if (b.servings !== undefined) r.servings = Math.min(Math.max(1, Math.round(Number(b.servings) || 2)), 24);
  if (Array.isArray(b.utensils)) r.utensils = b.utensils.map(u => str(u, { max: 200, name: 'Ustensile' })).filter(Boolean);
  if (Array.isArray(b.allergens)) r.allergens = b.allergens.map(u => str(u, { max: 500, name: 'Allergène' })).filter(Boolean);
  if (Array.isArray(b.ingredientLines)) {
    r.ingredients = b.ingredientLines.map(l => String(l).trim()).filter(Boolean).map(l => {
      const m = l.match(/^\[(.+?)\]\s*(.*)$/);
      const ing = parseIngredient(m ? m[2] : l);
      ing.group = m ? m[1] : null;
      return ing;
    });
  }
  if (Array.isArray(b.steps)) r.steps = b.steps.map(s => (typeof s === 'string' ? { group: null, text: s } : { group: s.group || null, text: String(s.text || '') })).filter(s => s.text.trim());
  if (!r.title || !r.ingredients?.length || !r.steps?.length) fail(400, 'Titre, ingrédients et étapes sont obligatoires.');
  const allText = (r.allergens || []).join(' ');
  r.allergenTags = Object.entries({ gluten: /gluten|blé|farine/i, lait: /\blait|lactose|beurre|fromage|crème/i, oeufs: /œuf|oeuf/i, arachides: /arachide|cacahu/i, 'fruits-a-coque': /fruits à coque|noix|amande|noisette/i, soja: /soja/i, poisson: /poisson/i, crustaces: /crustac|crevette/i, sesame: /sésame|tahini/i, moutarde: /moutarde/i, celeri: /céleri/i }).filter(([, re]) => re.test(allText)).map(([k]) => k);
  return r;
}
router.put('/recipes/:slug', (req, res) => {
  const row = db.prepare('SELECT * FROM recipes WHERE slug = ?').get(String(req.params.slug));
  if (!row) fail(404, 'Recette introuvable.');
  const r = recipeFromBody(req.body || {}, JSON.parse(row.data));
  let override = row.nutrition_override;
  if (req.body?.nutritionOverride !== undefined) {
    const n = req.body.nutritionOverride;
    override = n ? JSON.stringify({ kcal: Number(n.kcal) || 0, protein: Number(n.protein) || 0, carbs: Number(n.carbs) || 0, fat: Number(n.fat) || 0 }) : null;
  }
  db.prepare("UPDATE recipes SET data = ?, category = ?, nutrition_override = ?, published = ?, updated_at = datetime('now') WHERE slug = ?")
    .run(JSON.stringify(r), r.category, override, req.body?.published !== undefined ? bool(req.body.published) : row.published, row.slug);
  audit(req.user.id, 'recipe_update', row.slug);
  res.json({ ok: true });
});
router.post('/recipes', (req, res) => {
  const r = recipeFromBody({ servings: 2, prepMin: 0, cookMin: 0, restMin: 0, ...req.body });
  r.slug = slugify(r.title);
  if (db.prepare('SELECT 1 FROM recipes WHERE slug = ?').get(r.slug)) fail(409, 'Une recette porte déjà ce nom.');
  r.image = null; r.utensils ||= []; r.allergens ||= [];
  db.prepare('INSERT INTO recipes (slug, category, data, published, position) VALUES (?, ?, ?, 0, (SELECT COALESCE(MAX(position),0)+1 FROM recipes))').run(r.slug, r.category, JSON.stringify(r));
  res.status(201).json({ slug: r.slug });
});
router.post('/recipes/:slug/image', uploader('image'), (req, res) => {
  const row = db.prepare('SELECT * FROM recipes WHERE slug = ?').get(String(req.params.slug));
  if (!row) fail(404, 'Recette introuvable.');
  const up = saveUpload(req.file, 'image', req.user.id, 'content');
  db.prepare('UPDATE recipes SET upload_id = ? WHERE slug = ?').run(up, row.slug);
  deleteUpload(row.upload_id);
  res.json({ ok: true });
});
router.delete('/recipes/:slug', (req, res) => {
  const row = db.prepare('SELECT * FROM recipes WHERE slug = ?').get(String(req.params.slug));
  if (!row) fail(404, 'Recette introuvable.');
  db.prepare('DELETE FROM recipes WHERE slug = ?').run(row.slug);
  deleteUpload(row.upload_id);
  res.json({ ok: true });
});

// ---------- Exercices et séances ----------
router.get('/exercises', (req, res) => res.json({ exercises: db.prepare('SELECT * FROM exercises ORDER BY position').all().map(r => ({ ...JSON.parse(r.data), published: !!r.published, video: r.video_upload_id ? `/api/media/${r.video_upload_id}` : null })) }));
router.put('/exercises/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM exercises WHERE id = ?').get(String(req.params.id));
  if (!row) fail(404, 'Exercice introuvable.');
  const e = JSON.parse(row.data);
  const b = req.body || {};
  for (const k of ['name', 'muscles', 'description', 'easier', 'harder', 'reps']) if (b[k] !== undefined) e[k] = str(b[k], { max: 1000, name: k });
  for (const k of ['cues', 'mistakes']) if (Array.isArray(b[k])) e[k] = b[k].map(x => str(x, { max: 300, name: k })).filter(Boolean);
  if (b.level !== undefined) { if (!['debutante', 'intermediaire', 'avancee'].includes(b.level)) fail(400, 'Niveau invalide.'); e.level = b.level; }
  db.prepare('UPDATE exercises SET data = ?, published = ? WHERE id = ?').run(JSON.stringify(e), b.published !== undefined ? bool(b.published) : row.published, row.id);
  res.json({ ok: true });
});
router.post('/exercises/:id/video', uploader('video'), (req, res) => {
  const row = db.prepare('SELECT * FROM exercises WHERE id = ?').get(String(req.params.id));
  if (!row) fail(404, 'Exercice introuvable.');
  const up = saveUpload(req.file, 'video', req.user.id, 'video');
  db.prepare('UPDATE exercises SET video_upload_id = ? WHERE id = ?').run(up, row.id);
  deleteUpload(row.video_upload_id);
  res.json({ ok: true });
});
router.delete('/exercises/:id/video', (req, res) => {
  const row = db.prepare('SELECT * FROM exercises WHERE id = ?').get(String(req.params.id));
  if (!row) fail(404, 'Exercice introuvable.');
  db.prepare('UPDATE exercises SET video_upload_id = NULL WHERE id = ?').run(row.id);
  deleteUpload(row.video_upload_id);
  res.json({ ok: true });
});
router.get('/sessions', (req, res) => res.json({ sessions: db.prepare('SELECT * FROM workout_sessions ORDER BY position').all().map(r => ({ ...JSON.parse(r.data), published: !!r.published })) }));
router.put('/sessions/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM workout_sessions WHERE id = ?').get(String(req.params.id));
  if (!row) fail(404, 'Séance introuvable.');
  const s = JSON.parse(row.data);
  const b = req.body || {};
  for (const k of ['name', 'goal', 'group']) if (b[k] !== undefined) s[k] = str(b[k], { max: 500, name: k });
  if (b.duration !== undefined) s.duration = Math.min(Math.max(10, Math.round(Number(b.duration) || 30)), 120);
  if (Array.isArray(b.exercises)) {
    const known = new Set(db.prepare('SELECT id FROM exercises').all().map(r => r.id));
    s.exercises = b.exercises.map(x => {
      if (!known.has(x.id)) fail(400, `Exercice inconnu : ${x.id}`);
      return { id: x.id, sets: Math.min(Math.max(1, Math.round(Number(x.sets) || 3)), 8), reps: str(String(x.reps ?? ''), { min: 1, max: 40, name: 'Répétitions' }), rest: Math.min(Math.max(0, Math.round(Number(x.rest) || 60)), 300), note: x.note ? str(x.note, { max: 200, name: 'Note' }) : undefined };
    });
  }
  db.prepare('UPDATE workout_sessions SET data = ?, published = ? WHERE id = ?').run(JSON.stringify(s), b.published !== undefined ? bool(b.published) : row.published, row.id);
  res.json({ ok: true });
});

// ---------- Livre ----------
router.get('/book', (req, res) => {
  res.json({ meta: getSetting('book', {}), source: getSetting('book_source', null), chapters: db.prepare('SELECT * FROM book_chapters ORDER BY position, id').all().map(c => ({ ...c, pages: JSON.parse(c.pages), is_free: !!c.is_free })) });
});
router.put('/book', (req, res) => {
  const meta = getSetting('book', {});
  const b = req.body || {};
  for (const k of ['title', 'author', 'tagline', 'presentationTitle', 'presentation', 'quote']) if (b[k] !== undefined) meta[k] = str(b[k], { max: 4000, optional: true, name: k });
  if (Array.isArray(b.parts)) meta.parts = b.parts.map(p => str(p, { max: 120, name: 'Partie' }));
  setSetting('book', meta);
  res.json({ ok: true });
});
// Pages : un tableau de textes, ou un texte unique où chaque page est séparée par une ligne « --- ».
function pagesFrom(b) {
  let pages = Array.isArray(b.pages) ? b.pages : String(b.text || '').split(/\n\s*---\s*\n/);
  pages = pages.map(p => String(p).replace(/\r/g, '').trim()).filter(Boolean);
  if (!pages.length) fail(400, 'Le chapitre doit contenir au moins une page.');
  if (pages.some(p => p.length > 20000)) fail(400, 'Une page est trop longue.');
  return pages;
}
// Import du manuscrit complet (fichier book.json : liste de blocs). Le texte est repris à l'identique.
router.post('/book/import', (req, res) => {
  const blocks = Array.isArray(req.body?.blocks) ? req.body.blocks : Array.isArray(req.body) ? req.body : fail(400, 'Fichier de manuscrit invalide.');
  let r;
  try { r = importManuscript(blocks, 'manuscrit'); } catch (e) { fail(400, `Manuscrit invalide : ${e.message}`); }
  audit(req.user.id, 'book_import', `${r.chapters} chapitres`);
  res.json({ ok: true, ...r });
});
const touchBook = () => setSetting('book_source', 'admin');
router.post('/book/chapters', (req, res) => {
  const b = req.body || {};
  db.prepare('INSERT INTO book_chapters (part, kicker, title, pages, is_free, position) VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position),0)+1 FROM book_chapters))')
    .run(str(b.part, { max: 120, optional: true, name: 'La partie' }), str(b.kicker, { max: 60, optional: true, name: 'Le sur-titre' }), str(b.title, { max: 200, name: 'Le titre' }), JSON.stringify(pagesFrom(b)), bool(b.free));
  touchBook();
  audit(req.user.id, 'book_chapter_add', b.title);
  res.status(201).json({ ok: true });
});
router.patch('/book/chapters/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM book_chapters WHERE id = ?').get(intId(req.params.id));
  if (!c) fail(404, 'Chapitre introuvable.');
  const b = req.body || {};
  db.prepare('UPDATE book_chapters SET part = ?, kicker = ?, title = ?, pages = ?, is_free = ?, position = ? WHERE id = ?').run(
    b.part !== undefined ? str(b.part, { max: 120, optional: true, name: 'La partie' }) : c.part,
    b.kicker !== undefined ? str(b.kicker, { max: 60, optional: true, name: 'Le sur-titre' }) : c.kicker,
    b.title !== undefined ? str(b.title, { max: 200, name: 'Le titre' }) : c.title,
    b.pages !== undefined || b.text !== undefined ? JSON.stringify(pagesFrom(b)) : c.pages,
    b.free !== undefined ? bool(b.free) : c.is_free,
    b.position !== undefined ? Math.round(Number(b.position) || 0) : c.position, c.id);
  touchBook();
  res.json({ ok: true });
});
router.delete('/book/chapters/:id', (req, res) => { db.prepare('DELETE FROM book_chapters WHERE id = ?').run(intId(req.params.id)); touchBook(); res.json({ ok: true }); });
router.post('/book/cover', uploader('image'), (req, res) => {
  const meta = getSetting('book', {});
  const up = saveUpload(req.file, 'image', req.user.id, 'content');
  deleteUpload(meta.coverUploadId);
  setSetting('book', { ...meta, coverUploadId: up });
  res.json({ ok: true });
});
router.post('/book/pdf', uploader('pdf'), (req, res) => {
  const meta = getSetting('book', {});
  const up = saveUpload(req.file, 'pdf', req.user.id, 'pdf');
  deleteUpload(meta.pdfUploadId);
  setSetting('book', { ...meta, pdfUploadId: up });
  res.json({ ok: true });
});
router.delete('/book/pdf', (req, res) => {
  const meta = getSetting('book', {});
  deleteUpload(meta.pdfUploadId);
  delete meta.pdfUploadId;
  setSetting('book', meta);
  res.json({ ok: true });
});

module.exports = { router };
