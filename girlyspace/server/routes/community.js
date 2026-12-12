'use strict';
// CONNECT : une communauté par pays, un chat de groupe libre par communauté (sans hiérarchie ni modération interne).
// Protections : blocage, signalement, limitation de débit, longueur maximale, masquage automatique après signalements.
const express = require('express');
const { db } = require('../db');
const { fail, str, intId, rateLimit, publicUser, uploader, saveUpload, audit } = require('../util');
const { requireAuth } = require('../auth');

const router = express.Router();
const HIDE_AFTER_REPORTS = 3;

function community(id) {
  const c = db.prepare('SELECT * FROM communities WHERE id = ?').get(intId(id));
  if (!c) fail(404, 'Communauté introuvable.');
  return c;
}

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT c.*, (SELECT COUNT(*) FROM community_members m WHERE m.community_id = c.id) AS members FROM communities c ORDER BY position, id').all();
  const mine = req.user ? new Set(db.prepare('SELECT community_id FROM community_members WHERE user_id = ?').all(req.user.id).map(r => r.community_id)) : new Set();
  res.json({ communities: rows.map(c => ({ id: c.id, country: c.country, name: c.name, flag: c.flag, cover: c.cover, description: c.description, members: c.members, joined: mine.has(c.id) })) });
});

// Création d'une communauté par une membre : elle est commune (visible et ouverte à toutes).
// Ni son nom ni son pays ne peuvent reprendre ceux d'une communauté existante (accents, majuscules et ponctuation ignorés).
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function assertUnique({ country, name }, exceptId = 0) {
  const all = db.prepare('SELECT id, country, name FROM communities WHERE id != ?').all(exceptId);
  const taken = new Set(all.flatMap(c => [norm(c.country), norm(c.name)]));
  if (country !== undefined && taken.has(norm(country))) fail(409, 'Une communauté existe déjà pour ce pays.', 'duplicate_country');
  if (name !== undefined && taken.has(norm(name))) fail(409, 'Ce nom est déjà utilisé par une autre communauté.', 'duplicate_name');
}
router.post('/', requireAuth, rateLimit('community-create', 15, 3600e3, r => r.user.id), uploader('image'), (req, res) => {
  const country = str(req.body?.country, { min: 2, max: 60, name: 'Le pays' });
  const name = str(req.body?.name, { min: 3, max: 80, name: 'Le nom' });
  const flag = str(req.body?.flag, { max: 8, optional: true, name: 'Le drapeau' }) || '';
  const description = str(req.body?.description, { max: 500, optional: true, name: 'La description' }) || '';
  if (!norm(country) || !norm(name)) fail(400, 'Indique un pays et un nom valides.');
  if (req.user.role !== 'owner' && db.prepare('SELECT COUNT(*) n FROM communities WHERE created_by = ?').get(req.user.id).n >= 2) fail(429, 'Tu as déjà créé 2 communautés : c\'est le maximum par personne.', 'community_limit');
  assertUnique({ country, name });
  const cover = req.file ? `/api/media/${saveUpload(req.file, 'image', req.user.id, 'content')}` : '';
  let id;
  try { db.transaction(() => {
    id = Number(db.prepare('INSERT INTO communities (country, name, flag, description, cover, created_by, position) VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position),0)+1 FROM communities))')
      .run(country, name, flag, description, cover, req.user.id).lastInsertRowid);
    db.prepare('INSERT OR IGNORE INTO community_members (community_id, user_id) VALUES (?, ?)').run(id, req.user.id);
  })(); } catch (e) { if (String(e.message).includes('UNIQUE')) fail(409, 'Une communauté existe déjà pour ce pays.', 'duplicate_country'); throw e; }
  audit(req.user.id, 'community.create', `${id} ${name} (${country})`);
  res.status(201).json({ id });
});

// Liste des membres (pour toute personne connectée : la communauté est commune). Les personnes bloquées n'apparaissent pas.
router.get('/:id/members', requireAuth, (req, res) => {
  const c = community(req.params.id);
  const total = db.prepare('SELECT COUNT(*) n FROM community_members WHERE community_id = ?').get(c.id).n;
  const blocked = new Set(db.prepare('SELECT blocked_id AS id FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?').all(req.user.id, req.user.id).map(r => r.id));
  const rows = db.prepare('SELECT u.*, m.joined_at FROM community_members m JOIN users u ON u.id = m.user_id WHERE m.community_id = ? ORDER BY (u.id = ?) DESC, m.joined_at, u.id LIMIT 1000').all(c.id, c.created_by || 0);
  res.json({ total, members: rows.filter(u => !blocked.has(u.id)).map(u => ({ ...publicUser(u), creator: u.id === c.created_by, me: u.id === req.user.id, joinedAt: u.joined_at })) });
});

router.post('/:id/join', requireAuth, (req, res) => {
  const c = community(req.params.id);
  db.prepare('INSERT OR IGNORE INTO community_members (community_id, user_id) VALUES (?, ?)').run(c.id, req.user.id);
  res.json({ joined: true });
});
router.post('/:id/leave', requireAuth, (req, res) => {
  const c = community(req.params.id);
  db.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').run(c.id, req.user.id);
  res.json({ joined: false });
});

function assertMember(c, user) {
  if (!db.prepare('SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?').get(c.id, user.id)) fail(403, 'Rejoins la communauté pour lire et écrire dans le chat.', 'not_member');
}

router.get('/:id/messages', requireAuth, (req, res) => {
  const c = community(req.params.id);
  assertMember(c, req.user);
  const since = Number(req.query.since) || 0;
  const before = Number(req.query.before) || 0;
  let rows;
  if (since) rows = db.prepare('SELECT * FROM messages WHERE community_id = ? AND id > ? ORDER BY id LIMIT 100').all(c.id, since);
  else if (before) rows = db.prepare('SELECT * FROM (SELECT * FROM messages WHERE community_id = ? AND id < ? ORDER BY id DESC LIMIT 50) ORDER BY id').all(c.id, before);
  else rows = db.prepare('SELECT * FROM (SELECT * FROM messages WHERE community_id = ? ORDER BY id DESC LIMIT 50) ORDER BY id').all(c.id);
  const blocked = new Set(db.prepare('SELECT blocked_id AS id FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?').all(req.user.id, req.user.id).map(r => r.id));
  const users = {};
  const out = rows.filter(m => !blocked.has(m.user_id)).map(m => {
    users[m.user_id] ||= publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(m.user_id));
    return { id: m.id, author: users[m.user_id], mine: m.user_id === req.user.id, body: m.hidden ? null : m.body, hidden: !!m.hidden, date: m.created_at };
  });
  res.json({ messages: out, lastId: rows.length ? rows[rows.length - 1].id : since });
});

router.post('/:id/messages', requireAuth, rateLimit('chat', 20, 60e3, r => r.user.id), (req, res) => {
  const c = community(req.params.id);
  assertMember(c, req.user);
  const body = str(req.body?.body, { min: 1, max: 1000, name: 'Le message' });
  const recent = db.prepare("SELECT body FROM messages WHERE user_id = ? AND created_at > datetime('now','-30 seconds') ORDER BY id DESC LIMIT 1").get(req.user.id);
  if (recent && recent.body === body) fail(429, 'Message identique déjà envoyé.');
  const r = db.prepare('INSERT INTO messages (community_id, user_id, body) VALUES (?, ?, ?)').run(c.id, req.user.id, body);
  res.status(201).json({ message: { id: Number(r.lastInsertRowid), author: publicUser(req.user), mine: true, body, hidden: false, date: new Date().toISOString().replace('T', ' ').slice(0, 19) } });
});

router.delete('/messages/:mid', requireAuth, (req, res) => {
  const m = db.prepare('SELECT * FROM messages WHERE id = ?').get(intId(req.params.mid));
  if (!m) fail(404, 'Message introuvable.');
  if (m.user_id !== req.user.id && req.user.role !== 'owner') fail(403, 'Tu peux supprimer uniquement tes propres messages.');
  db.prepare('DELETE FROM messages WHERE id = ?').run(m.id);
  res.json({ ok: true });
});

router.post('/messages/:mid/report', requireAuth, rateLimit('report', 20, 3600e3, r => r.user.id), (req, res) => {
  const m = db.prepare('SELECT * FROM messages WHERE id = ?').get(intId(req.params.mid));
  if (!m) fail(404, 'Message introuvable.');
  if (m.user_id === req.user.id) fail(400, 'Tu ne peux pas signaler ton propre message.');
  const reason = str(req.body?.reason, { min: 3, max: 500, name: 'Le motif' });
  if (db.prepare("SELECT 1 FROM reports WHERE reporter_id = ? AND target_type = 'message' AND target_id = ?").get(req.user.id, m.id)) fail(409, 'Tu as déjà signalé ce message.');
  db.prepare("INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, 'message', ?, ?)").run(req.user.id, m.id, reason);
  const n = db.prepare("SELECT COUNT(DISTINCT reporter_id) n FROM reports WHERE target_type = 'message' AND target_id = ?").get(m.id).n;
  if (n >= HIDE_AFTER_REPORTS) db.prepare('UPDATE messages SET hidden = 1 WHERE id = ?').run(m.id);
  res.status(201).json({ ok: true });
});

module.exports = { router, assertUnique };
