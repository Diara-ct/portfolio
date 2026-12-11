'use strict';
const { ensureLocal } = require('../cloud');
const express = require('express');
const path = require('path');
const fs = require('fs');
const { db } = require('../db');
const { fail, str, intId, rateLimit, notify, publicUser, UPLOAD_DIR, THEMES } = require('../util');
const { requireAuth } = require('../auth');
const { checkAccess } = require('../access');

const router = express.Router();

const isBlocked = (a, b) => !!db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(a, b, b, a);
function relation(me, other) {
  if (!me) return 'none';
  if (me === other) return 'self';
  if (db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(me, other)) return 'blocked';
  const f = db.prepare('SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)').get(me, other, other, me);
  if (!f) return 'none';
  if (f.status === 'accepted') return 'friends';
  return f.requester_id === me ? 'sent' : 'received';
}

router.get('/themes', (req, res) => res.json({ themes: THEMES }));

router.get('/users/search', requireAuth, rateLimit('search', 60, 60e3, r => r.user.id), (req, res) => {
  const q = String(req.query.q || '').trim().replace(/^@/, '');
  if (q.length < 2) return res.json({ users: [] });
  const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
  const rows = db.prepare(`SELECT * FROM users WHERE searchable = 1 AND id <> ? AND username LIKE ? ESCAPE '\\'
    AND id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?) AND id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)
    ORDER BY CASE WHEN username = ? THEN 0 WHEN username LIKE ? THEN 1 ELSE 2 END, username LIMIT 25`)
    .all(req.user.id, like, req.user.id, req.user.id, q, `${q}%`);
  res.json({ users: rows.map(u => ({ ...publicUser(u), relation: relation(req.user.id, u.id) })) });
});

router.get('/users/:username', requireAuth, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.params.username));
  if (!u || (u.id !== req.user.id && db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(u.id, req.user.id))) fail(404, 'Profil introuvable.');
  const boards = db.prepare(`SELECT b.*, (SELECT COUNT(*) FROM moodboard_items i WHERE i.board_id = b.id) AS n FROM moodboards b
    WHERE b.user_id = ? AND b.visibility = 'public' ORDER BY b.updated_at DESC`).all(u.id);
  const friends = db.prepare("SELECT COUNT(*) n FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)").get(u.id, u.id).n;
  res.json({
    user: { ...publicUser(u), relation: relation(req.user.id, u.id), friends },
    boards: boards.map(b => ({ id: b.id, title: b.title, description: b.description, count: b.n, cover: coverOf(b) })),
  });
});

function coverOf(b) {
  const item = b.cover_item_id
    ? db.prepare('SELECT * FROM moodboard_items WHERE id = ? AND board_id = ?').get(b.cover_item_id, b.id)
    : db.prepare('SELECT * FROM moodboard_items WHERE board_id = ? ORDER BY position, id LIMIT 1').get(b.id);
  if (!item) return null;
  if (item.upload_id) return `/api/media/${item.upload_id}`;
  const src = item.beauty_id ? db.prepare('SELECT upload_id, image_url FROM beauty_items WHERE id = ?').get(item.beauty_id)
    : db.prepare('SELECT upload_id, image_url FROM inspo_items WHERE id = ?').get(item.inspo_id);
  return src?.upload_id ? `/api/media/${src.upload_id}` : src?.image_url || null;
}

// ---------- Amies ----------
router.get('/friends', requireAuth, (req, res) => {
  const me = req.user.id;
  const rows = db.prepare('SELECT * FROM friendships WHERE requester_id = ? OR addressee_id = ? ORDER BY created_at DESC').all(me, me);
  const get = id => publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  res.json({
    friends: rows.filter(f => f.status === 'accepted').map(f => get(f.requester_id === me ? f.addressee_id : f.requester_id)),
    received: rows.filter(f => f.status === 'pending' && f.addressee_id === me).map(f => ({ ...get(f.requester_id), requestId: f.id })),
    sent: rows.filter(f => f.status === 'pending' && f.requester_id === me).map(f => ({ ...get(f.addressee_id), requestId: f.id })),
  });
});

router.post('/friends/request', requireAuth, rateLimit('friend', 40, 3600e3, r => r.user.id), (req, res) => {
  const other = intId(req.body?.userId);
  if (other === req.user.id) fail(400, 'Tu ne peux pas t\'ajouter toi-même.');
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(other);
  if (!u || isBlocked(req.user.id, other)) fail(404, 'Profil introuvable.');
  const rel = relation(req.user.id, other);
  if (rel === 'friends') fail(409, 'Vous êtes déjà amies.');
  if (rel === 'sent') fail(409, 'Demande déjà envoyée.');
  if (rel === 'received') {
    db.prepare("UPDATE friendships SET status = 'accepted' WHERE requester_id = ? AND addressee_id = ?").run(other, req.user.id);
    notify(other, 'friend_accepted', req.user.id);
    return res.json({ relation: 'friends' });
  }
  db.prepare("INSERT INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'pending')").run(req.user.id, other);
  notify(other, 'friend_request', req.user.id);
  res.status(201).json({ relation: 'sent' });
});
router.post('/friends/:userId/accept', requireAuth, (req, res) => {
  const other = intId(req.params.userId);
  const r = db.prepare("UPDATE friendships SET status = 'accepted' WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'").run(other, req.user.id);
  if (!r.changes) fail(404, 'Demande introuvable.');
  notify(other, 'friend_accepted', req.user.id);
  res.json({ relation: 'friends' });
});
router.post('/friends/:userId/decline', requireAuth, (req, res) => {
  const other = intId(req.params.userId);
  const r = db.prepare("DELETE FROM friendships WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'").run(other, req.user.id);
  if (!r.changes) fail(404, 'Demande introuvable.');
  res.json({ relation: 'none' });
});
// Retirer une amie ou annuler une demande envoyée
router.delete('/friends/:userId', requireAuth, (req, res) => {
  const other = intId(req.params.userId);
  db.prepare('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ? AND status = \'accepted\')').run(req.user.id, other, other, req.user.id);
  res.json({ relation: relation(req.user.id, other) });
});

// ---------- Notifications ----------
const NOTIF_TEXT = { friend_request: 't\'a envoyé une demande d\'amie', friend_accepted: 'a accepté ta demande d\'amie', order_paid: 'Ton paiement est confirmé', order_failed: 'Ton paiement n\'a pas abouti', access_granted: 'Un nouvel accès a été ajouté à ton compte', story_reaction: 'a réagi à ta story', story_screenshot: 'a fait une capture d\'écran de ta story 📸' };
router.get('/notifications', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 60').all(req.user.id);
  res.json({
    notifications: rows.map(n => {
      const actor = n.actor_id ? publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(n.actor_id)) : null;
      return { id: n.id, type: n.type, read: !!n.read, date: n.created_at, actor, text: NOTIF_TEXT[n.type] || '', data: JSON.parse(n.data) };
    }),
    unread: rows.filter(n => !n.read).length,
    dmUnread: db.prepare('SELECT COUNT(*) n FROM dm_messages WHERE (low_id = ? OR high_id = ?) AND sender_id <> ? AND read = 0').get(req.user.id, req.user.id, req.user.id).n,
  });
});
router.post('/notifications/read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

// ---------- Blocage et signalement ----------
router.get('/blocks', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT u.* FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ?').all(req.user.id);
  res.json({ users: rows.map(publicUser) });
});
router.post('/blocks', requireAuth, (req, res) => {
  const other = intId(req.body?.userId);
  if (other === req.user.id) fail(400, 'Action impossible.');
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(other)) fail(404, 'Profil introuvable.');
  db.transaction(() => {
    db.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id) VALUES (?, ?)').run(req.user.id, other);
    db.prepare('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)').run(req.user.id, other, other, req.user.id);
  })();
  res.json({ relation: 'blocked' });
});
router.delete('/blocks/:userId', requireAuth, (req, res) => {
  db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(req.user.id, intId(req.params.userId));
  res.json({ relation: 'none' });
});
router.post('/reports', requireAuth, rateLimit('report', 20, 3600e3, r => r.user.id), (req, res) => {
  const type = ['user', 'message', 'moodboard'].includes(req.body?.type) ? req.body.type : fail(400, 'Type de signalement invalide.');
  const id = intId(req.body?.id);
  const reason = str(req.body?.reason, { min: 3, max: 500, name: 'Le motif' });
  db.prepare('INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)').run(req.user.id, type, id, reason);
  res.status(201).json({ ok: true });
});

// ---------- Invitation ----------
router.get('/invite', requireAuth, (req, res) => {
  const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  res.json({ link: `${base}/#/inscription?invite=${req.user.invite_code}`, text: 'Rejoins-moi sur GirlySpace ✦' });
});

// ---------- Médias protégés ----------
// Les fichiers ne sont jamais servis par une URL publique statique : chaque accès est vérifié ici.
router.get('/media/:id', async (req, res) => {
  const u = db.prepare('SELECT * FROM uploads WHERE id = ?').get(intId(req.params.id));
  if (!u) fail(404, 'Fichier introuvable.');
  let allowed = false;
  if (u.purpose === 'avatar' || u.purpose === 'content' || u.purpose === 'video') allowed = true;
  else if (u.purpose === 'moodboard') {
    if (req.user && req.user.id === u.owner_id) allowed = true;
    else allowed = !!db.prepare(`SELECT 1 FROM moodboard_items i JOIN moodboards b ON b.id = i.board_id WHERE i.upload_id = ? AND b.visibility = 'public'`).get(u.id)
      && !(req.user && isBlocked(req.user.id, u.owner_id));
  } else if (u.purpose === 'pdf') {
    allowed = checkAccess(req.user, 'book', req.deviceId).ok;
  }
  if (!allowed) fail(404, 'Fichier introuvable.');
  const file = path.join(UPLOAD_DIR, u.file_name);
  if (!(await ensureLocal(file))) fail(404, 'Fichier introuvable.');
  res.set('Cache-Control', u.purpose === 'moodboard' || u.purpose === 'pdf' ? 'private, no-store' : 'public, max-age=86400');
  res.set('X-Content-Type-Options', 'nosniff');
  if (u.purpose === 'pdf') res.set('Content-Disposition', 'attachment; filename="ce-que-le-coeur-traverse.pdf"');
  res.type(u.mime).sendFile(file);
});

module.exports = { router, relation, isBlocked, coverOf };
