'use strict';
// Messages privés : uniquement entre amies (demande acceptée) et jamais en cas de blocage.
const express = require('express');
const { db } = require('../db');
const { fail, str, intId, rateLimit, publicUser } = require('../util');
const { requireAuth } = require('../auth');
const { relation } = require('./social');

const router = express.Router();
const pair = (a, b) => (a < b ? [a, b] : [b, a]);

function dmUnread(userId) {
  return db.prepare('SELECT COUNT(*) n FROM dm_messages WHERE (low_id = ? OR high_id = ?) AND sender_id <> ? AND read = 0').get(userId, userId, userId).n;
}

function other(req) {
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.params.username));
  if (!u || u.id === req.user.id) fail(404, 'Profil introuvable.');
  const rel = relation(req.user.id, u.id);
  if (rel === 'blocked' || db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(u.id, req.user.id)) fail(404, 'Profil introuvable.');
  return { u, rel };
}

const shape = (m, me) => ({ id: m.id, mine: m.sender_id === me, body: m.body, date: m.created_at, read: !!m.read });

router.get('/', requireAuth, (req, res) => {
  const me = req.user.id;
  const rows = db.prepare(`SELECT d.* FROM dm_messages d JOIN (SELECT low_id, high_id, MAX(id) mid FROM dm_messages WHERE low_id = ? OR high_id = ? GROUP BY low_id, high_id) l
    ON l.mid = d.id ORDER BY d.id DESC`).all(me, me);
  const blocked = new Set(db.prepare('SELECT blocked_id AS id FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?').all(me, me).map(r => r.id));
  const conversations = rows.map(m => {
    const oid = m.low_id === me ? m.high_id : m.low_id;
    if (blocked.has(oid)) return null;
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(oid);
    const unread = db.prepare('SELECT COUNT(*) n FROM dm_messages WHERE low_id = ? AND high_id = ? AND sender_id = ? AND read = 0').get(m.low_id, m.high_id, oid).n;
    return { user: publicUser(u), last: shape(m, me), unread };
  }).filter(Boolean);
  res.json({ conversations, unread: dmUnread(me) });
});

router.get('/:username', requireAuth, (req, res) => {
  const { u, rel } = other(req);
  const [lo, hi] = pair(req.user.id, u.id);
  const since = Number(req.query.since) || 0;
  const before = Number(req.query.before) || 0;
  let rows;
  if (since) rows = db.prepare('SELECT * FROM dm_messages WHERE low_id = ? AND high_id = ? AND id > ? ORDER BY id LIMIT 100').all(lo, hi, since);
  else rows = db.prepare(`SELECT * FROM (SELECT * FROM dm_messages WHERE low_id = ? AND high_id = ? ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT 50) ORDER BY id`).all(...(before ? [lo, hi, before] : [lo, hi]));
  db.prepare('UPDATE dm_messages SET read = 1 WHERE low_id = ? AND high_id = ? AND sender_id = ? AND read = 0').run(lo, hi, u.id);
  res.json({
    user: { ...publicUser(u), relation: rel }, canWrite: rel === 'friends',
    messages: rows.map(m => shape(m, req.user.id)), lastId: rows.length ? rows[rows.length - 1].id : since,
  });
});

router.post('/:username', requireAuth, rateLimit('dm', 40, 60e3, r => r.user.id), (req, res) => {
  const { u, rel } = other(req);
  if (rel !== 'friends') fail(403, 'Ajoutez-vous en amies pour discuter en privé.', 'not_friends');
  const body = str(req.body?.body, { min: 1, max: 2000, name: 'Le message' });
  const [lo, hi] = pair(req.user.id, u.id);
  const r = db.prepare('INSERT INTO dm_messages (low_id, high_id, sender_id, body) VALUES (?, ?, ?, ?)').run(lo, hi, req.user.id, body);
  res.status(201).json({ message: shape(db.prepare('SELECT * FROM dm_messages WHERE id = ?').get(r.lastInsertRowid), req.user.id) });
});

router.delete('/messages/:id', requireAuth, (req, res) => {
  const m = db.prepare('SELECT * FROM dm_messages WHERE id = ?').get(intId(req.params.id));
  if (!m || m.sender_id !== req.user.id) fail(404, 'Message introuvable.');
  db.prepare('DELETE FROM dm_messages WHERE id = ?').run(m.id);
  res.json({ ok: true });
});

module.exports = { router, dmUnread };
