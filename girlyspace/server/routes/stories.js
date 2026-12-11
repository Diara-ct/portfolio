'use strict';
const { ensureLocal } = require('../cloud');
// Stories éphémères : un instantané du quotidien (photo + selfie facultatif) visible 24 h par toutes les membres connectées,
// puis supprimé définitivement (base ET fichiers). Les images ne passent jamais par une URL publique :
// elles sont servies ici, après vérification, sans cache ni nom de fichier.
const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { db } = require('../db');
const { fail, str, intId, rateLimit, notify, publicUser, saveUpload, deleteUpload, UPLOAD_DIR } = require('../util');
const { requireAuth } = require('../auth');
const { relation } = require('./social');

const router = express.Router();
const LIFETIME_HOURS = 24;
const HIDE_AFTER_REPORTS = 3;
const REACTIONS = ['❤️', '🔥', '😍', '😂', '👏', '🥹'];

const files = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 2 } })
  .fields([{ name: 'photo', maxCount: 1 }, { name: 'selfie', maxCount: 1 }]);

/** Supprime les stories expirées et leurs fichiers. */
function purgeExpired() {
  const old = db.prepare("SELECT * FROM stories WHERE expires_at <= datetime('now')").all();
  for (const s of old) {
    db.prepare('DELETE FROM stories WHERE id = ?').run(s.id);
    deleteUpload(s.photo_upload_id);
    deleteUpload(s.selfie_upload_id);
  }
  return old.length;
}
setInterval(() => { try { purgeExpired(); } catch { /* base fermée */ } }, 10 * 60e3).unref();

const blockedSet = me => new Set(db.prepare('SELECT blocked_id AS id FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?').all(me, me).map(r => r.id));

/** Story visible par cette utilisatrice (active, non masquée, aucun blocage), sinon 404. */
function visibleStory(id, user) {
  const s = db.prepare("SELECT * FROM stories WHERE id = ? AND expires_at > datetime('now')").get(intId(id));
  if (!s) fail(404, 'Cette story a expiré.');
  if (s.user_id !== user.id && (s.hidden || blockedSet(user.id).has(s.user_id))) fail(404, 'Cette story a expiré.');
  return s;
}

function shape(s, me) {
  const mine = s.user_id === me;
  const reactions = db.prepare('SELECT emoji, COUNT(*) n FROM story_reactions WHERE story_id = ? GROUP BY emoji ORDER BY n DESC').all(s.id);
  return {
    id: s.id, caption: s.caption, date: s.created_at, expires: s.expires_at, mine, hidden: !!s.hidden,
    community: s.community_id,
    photo: `/api/stories/${s.id}/image/photo`, selfie: s.selfie_upload_id ? `/api/stories/${s.id}/image/selfie` : null,
    seen: mine || !!db.prepare('SELECT 1 FROM story_views WHERE story_id = ? AND user_id = ?').get(s.id, me),
    myReaction: db.prepare('SELECT emoji FROM story_reactions WHERE story_id = ? AND user_id = ?').get(s.id, me)?.emoji || null,
    reactions: mine ? reactions : undefined,
    views: mine ? db.prepare('SELECT COUNT(*) n FROM story_views WHERE story_id = ?').get(s.id).n : undefined,
    screenshots: mine ? db.prepare('SELECT COUNT(*) n FROM story_screenshots WHERE story_id = ?').get(s.id).n : undefined,
  };
}

router.get('/', requireAuth, (req, res) => {
  purgeExpired();
  const me = req.user.id;
  const community = req.query.community ? intId(req.query.community) : null;
  const rows = db.prepare(`SELECT * FROM stories WHERE expires_at > datetime('now') AND (hidden = 0 OR user_id = ?)
    ${community ? 'AND community_id = ?' : ''} ORDER BY id`).all(...(community ? [me, community] : [me]));
  const blocked = blockedSet(me);
  const groups = new Map();
  for (const s of rows) {
    if (blocked.has(s.user_id)) continue;
    if (!groups.has(s.user_id)) groups.set(s.user_id, { author: { ...publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id)), relation: relation(me, s.user_id) }, mine: s.user_id === me, stories: [] });
    groups.get(s.user_id).stories.push(shape(s, me));
  }
  const list = [...groups.values()].map(g => ({ ...g, allSeen: g.stories.every(x => x.seen), last: g.stories[g.stories.length - 1].date }));
  list.sort((a, b) => (b.mine - a.mine) || (a.allSeen - b.allSeen) || (a.last < b.last ? 1 : -1));
  res.json({ groups: list, reactions: REACTIONS, lifetimeHours: LIFETIME_HOURS });
});

router.post('/', requireAuth, rateLimit('story', 15, 24 * 3600e3, r => r.user.id), files, (req, res) => {
  const photo = req.files?.photo?.[0];
  if (!photo) fail(400, 'Ajoute une photo pour publier ta story.');
  const caption = str(req.body?.caption, { max: 200, optional: true, name: 'La légende' }) || '';
  let community = null;
  if (req.body?.community) {
    community = intId(req.body.community);
    if (!db.prepare('SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?').get(community, req.user.id)) fail(403, 'Rejoins cette communauté pour y publier.');
  }
  const photoId = saveUpload(photo, 'image', req.user.id, 'story');
  let selfieId = null;
  try { if (req.files?.selfie?.[0]) selfieId = saveUpload(req.files.selfie[0], 'image', req.user.id, 'story'); } catch (e) { deleteUpload(photoId); throw e; }
  const r = db.prepare(`INSERT INTO stories (user_id, community_id, photo_upload_id, selfie_upload_id, caption, expires_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', '+${LIFETIME_HOURS} hours'))`).run(req.user.id, community, photoId, selfieId, caption);
  res.status(201).json({ story: shape(db.prepare('SELECT * FROM stories WHERE id = ?').get(r.lastInsertRowid), req.user.id) });
});

// Image d'une story : jamais mise en cache, jamais proposée au téléchargement.
router.get('/:id/image/:which', requireAuth, async (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  const upId = req.params.which === 'selfie' ? s.selfie_upload_id : req.params.which === 'photo' ? s.photo_upload_id : null;
  const u = upId && db.prepare('SELECT * FROM uploads WHERE id = ?').get(upId);
  if (!u) fail(404, 'Image introuvable.');
  const file = path.join(UPLOAD_DIR, u.file_name);
  if (!(await ensureLocal(file))) fail(404, 'Image introuvable.');
  res.set('Cache-Control', 'private, no-store, max-age=0');
  res.set('Content-Disposition', 'inline');
  res.set('X-Content-Type-Options', 'nosniff');
  res.type(u.mime).sendFile(file);
});

router.post('/:id/view', requireAuth, (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  if (s.user_id !== req.user.id) db.prepare('INSERT OR IGNORE INTO story_views (story_id, user_id) VALUES (?, ?)').run(s.id, req.user.id);
  res.json({ ok: true });
});

router.post('/:id/react', requireAuth, rateLimit('react', 120, 3600e3, r => r.user.id), (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  if (s.user_id === req.user.id) fail(400, 'Tu ne peux pas réagir à ta propre story.');
  const emoji = String(req.body?.emoji || '');
  if (!REACTIONS.includes(emoji)) fail(400, 'Réaction non disponible.');
  const had = db.prepare('SELECT emoji FROM story_reactions WHERE story_id = ? AND user_id = ?').get(s.id, req.user.id);
  db.prepare('INSERT INTO story_reactions (story_id, user_id, emoji) VALUES (?, ?, ?) ON CONFLICT(story_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = datetime(\'now\')').run(s.id, req.user.id, emoji);
  if (!had) notify(s.user_id, 'story_reaction', req.user.id, { emoji });
  res.json({ emoji });
});
router.delete('/:id/react', requireAuth, (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  db.prepare('DELETE FROM story_reactions WHERE story_id = ? AND user_id = ?').run(s.id, req.user.id);
  res.json({ emoji: null });
});

// Qui a vu / réagi : uniquement pour l'autrice de la story.
router.get('/:id/activity', requireAuth, (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  if (s.user_id !== req.user.id) fail(404, 'Introuvable.');
  const blocked = blockedSet(req.user.id);
  const viewers = db.prepare(`SELECT u.*, r.emoji, sc.n AS shots FROM users u
    LEFT JOIN story_views v ON v.user_id = u.id AND v.story_id = ?
    LEFT JOIN story_reactions r ON r.story_id = ? AND r.user_id = u.id
    LEFT JOIN story_screenshots sc ON sc.story_id = ? AND sc.user_id = u.id
    WHERE v.user_id IS NOT NULL OR sc.user_id IS NOT NULL
    ORDER BY sc.n IS NULL, r.emoji IS NULL, u.username`).all(s.id, s.id, s.id);
  res.json({ viewers: viewers.filter(u => !blocked.has(u.id)).map(u => ({ ...publicUser(u), emoji: u.emoji, screenshots: u.shots || 0 })) });
});

// Capture d'écran signalée par l'app iPhone : enregistrée et l'autrice est prévenue (une notification par personne et par story).
router.post('/:id/screenshot', requireAuth, rateLimit('shot', 60, 3600e3, r => r.user.id), (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  if (s.user_id === req.user.id) return res.json({ ok: true });
  const had = db.prepare('SELECT 1 FROM story_screenshots WHERE story_id = ? AND user_id = ?').get(s.id, req.user.id);
  db.prepare('INSERT INTO story_screenshots (story_id, user_id) VALUES (?, ?) ON CONFLICT(story_id, user_id) DO UPDATE SET n = n + 1').run(s.id, req.user.id);
  if (!had) notify(s.user_id, 'story_screenshot', req.user.id, {});
  res.json({ ok: true, notified: true });
});

router.delete('/:id', requireAuth, (req, res) => {
  const s = db.prepare('SELECT * FROM stories WHERE id = ?').get(intId(req.params.id));
  if (!s) fail(404, 'Story introuvable.');
  if (s.user_id !== req.user.id && req.user.role !== 'owner') fail(403, 'Tu peux supprimer uniquement tes propres stories.');
  db.prepare('DELETE FROM stories WHERE id = ?').run(s.id);
  deleteUpload(s.photo_upload_id); deleteUpload(s.selfie_upload_id);
  res.json({ ok: true });
});

router.post('/:id/report', requireAuth, rateLimit('report', 20, 3600e3, r => r.user.id), (req, res) => {
  const s = visibleStory(req.params.id, req.user);
  if (s.user_id === req.user.id) fail(400, 'Tu ne peux pas signaler ta propre story.');
  const reason = str(req.body?.reason, { min: 3, max: 500, name: 'Le motif' });
  try { db.prepare('INSERT INTO story_reports (story_id, reporter_id, reason) VALUES (?, ?, ?)').run(s.id, req.user.id, reason); }
  catch { fail(409, 'Tu as déjà signalé cette story.'); }
  const n = db.prepare('SELECT COUNT(*) n FROM story_reports WHERE story_id = ?').get(s.id).n;
  if (n >= HIDE_AFTER_REPORTS) db.prepare('UPDATE stories SET hidden = 1 WHERE id = ?').run(s.id);
  res.status(201).json({ ok: true });
});

module.exports = { router, purgeExpired, REACTIONS };
