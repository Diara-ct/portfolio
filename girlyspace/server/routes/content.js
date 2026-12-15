'use strict';
// BEAUTY, INSPO et moodboards personnels.
const express = require('express');
const { db } = require('../db');
const { fail, str, intId, rateLimit, uploader, saveUpload, deleteUpload, publicUser } = require('../util');
const { requireAuth } = require('../auth');
const { isBlocked, coverOf } = require('./social');

const router = express.Router();

// Sections et catégories figées (aucune catégorie supplémentaire sans validation de la propriétaire)
const BEAUTY = {
  spots: { label: 'Spots', categories: null },
  onglerie: { label: 'Onglerie', categories: { carre: 'Carré', amande: 'Amande', pointue: 'Pointue', arrondie: 'Arrondie', french: 'French', pieds: 'Pédicure' } },
  coiffures: { label: 'Coiffures', categories: { tissage: 'Tissage', ponytail: 'Ponytails & chignons', tresses: 'Tresses africaines', naturels: 'Naturels & coupes courtes' } },
};
const imageOf = x => (x?.upload_id ? `/api/media/${x.upload_id}` : x?.image_url || null);
const beautyOut = b => ({ id: b.id, section: b.section, category: b.category, title: b.title, description: b.description, location: b.location, link: b.link, credit: b.credit, image: imageOf(b), ratio: b.ratio || null, published: !!b.published });
const inspoOut = i => ({ id: i.id, title: i.title, description: i.description, theme: i.theme, credit: i.credit, image: imageOf(i), ratio: i.ratio || null, published: !!i.published });

router.get('/beauty', (req, res) => {
  const items = db.prepare('SELECT * FROM beauty_items WHERE published = 1 ORDER BY section, category, position, id').all();
  res.json({ sections: BEAUTY, items: items.map(beautyOut) });
});

router.get('/inspo', (req, res) => {
  const items = db.prepare('SELECT * FROM inspo_items WHERE published = 1 ORDER BY position, id DESC').all();
  res.json({ items: items.map(inspoOut) });
});

// ---------- Moodboards ----------
const MAX_BOARDS = 50, MAX_ITEMS = 200;

function itemOut(i) {
  if (i.upload_id) return { id: i.id, kind: 'photo', image: `/api/media/${i.upload_id}`, caption: i.caption, position: i.position };
  if (i.beauty_id) {
    const bt = db.prepare('SELECT * FROM beauty_items WHERE id = ?').get(i.beauty_id);
    return { id: i.id, kind: 'beauty', beautyId: i.beauty_id, image: imageOf(bt), caption: i.caption || bt?.title || '', position: i.position };
  }
  const insp = db.prepare('SELECT * FROM inspo_items WHERE id = ?').get(i.inspo_id);
  return { id: i.id, kind: 'inspo', inspoId: i.inspo_id, image: imageOf(insp), caption: i.caption || insp?.title || '', position: i.position };
}
function boardOut(b, withItems) {
  const items = withItems ? db.prepare('SELECT * FROM moodboard_items WHERE board_id = ? ORDER BY position, id').all(b.id).map(itemOut) : undefined;
  return {
    id: b.id, title: b.title, description: b.description, visibility: b.visibility, coverItemId: b.cover_item_id, cover: coverOf(b),
    count: db.prepare('SELECT COUNT(*) n FROM moodboard_items WHERE board_id = ?').get(b.id).n, updatedAt: b.updated_at, items,
  };
}
function ownBoard(req) {
  const b = db.prepare('SELECT * FROM moodboards WHERE id = ? AND user_id = ?').get(intId(req.params.id), req.user.id);
  if (!b) fail(404, 'Moodboard introuvable.');
  return b;
}
const touch = id => db.prepare("UPDATE moodboards SET updated_at = datetime('now') WHERE id = ?").run(id);

router.get('/moodboards', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM moodboards WHERE user_id = ? ORDER BY updated_at DESC').all(req.user.id);
  res.json({ boards: rows.map(b => boardOut(b, false)) });
});

router.post('/moodboards', requireAuth, rateLimit('board', 30, 3600e3, r => r.user.id), (req, res) => {
  if (db.prepare('SELECT COUNT(*) n FROM moodboards WHERE user_id = ?').get(req.user.id).n >= MAX_BOARDS) fail(400, `Tu as atteint la limite de ${MAX_BOARDS} moodboards.`);
  const title = str(req.body?.title, { min: 1, max: 80, name: 'Le titre' });
  const description = str(req.body?.description, { max: 500, optional: true, name: 'La description' });
  const visibility = req.body?.visibility === 'public' ? 'public' : 'private';
  const r = db.prepare('INSERT INTO moodboards (user_id, title, description, visibility) VALUES (?, ?, ?, ?)').run(req.user.id, title, description, visibility);
  res.status(201).json({ board: boardOut(db.prepare('SELECT * FROM moodboards WHERE id = ?').get(r.lastInsertRowid), true) });
});

// Lecture : la propriétaire, ou tout le monde si le moodboard est public (un moodboard privé renvoie 404, comme s'il n'existait pas)
router.get('/moodboards/:id', requireAuth, (req, res) => {
  const b = db.prepare('SELECT * FROM moodboards WHERE id = ?').get(intId(req.params.id));
  if (!b) fail(404, 'Moodboard introuvable.');
  const mine = b.user_id === req.user.id;
  if (!mine && (b.visibility !== 'public' || isBlocked(req.user.id, b.user_id))) fail(404, 'Moodboard introuvable.');
  const owner = publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(b.user_id));
  res.json({ board: { ...boardOut(b, true), mine, owner } });
});

router.patch('/moodboards/:id', requireAuth, (req, res) => {
  const b = ownBoard(req);
  const title = req.body?.title !== undefined ? str(req.body.title, { min: 1, max: 80, name: 'Le titre' }) : b.title;
  const description = req.body?.description !== undefined ? str(req.body.description, { max: 500, optional: true, name: 'La description' }) : b.description;
  const visibility = req.body?.visibility !== undefined ? (req.body.visibility === 'public' ? 'public' : 'private') : b.visibility;
  let cover = b.cover_item_id;
  if (req.body?.coverItemId !== undefined) {
    cover = req.body.coverItemId === null ? null : intId(req.body.coverItemId);
    if (cover && !db.prepare('SELECT 1 FROM moodboard_items WHERE id = ? AND board_id = ?').get(cover, b.id)) fail(400, 'Image de couverture invalide.');
  }
  db.prepare("UPDATE moodboards SET title = ?, description = ?, visibility = ?, cover_item_id = ?, updated_at = datetime('now') WHERE id = ?").run(title, description, visibility, cover, b.id);
  res.json({ board: boardOut(db.prepare('SELECT * FROM moodboards WHERE id = ?').get(b.id), true) });
});

router.delete('/moodboards/:id', requireAuth, (req, res) => {
  const b = ownBoard(req);
  const uploads = db.prepare('SELECT upload_id FROM moodboard_items WHERE board_id = ? AND upload_id IS NOT NULL').all(b.id);
  db.prepare('DELETE FROM moodboards WHERE id = ?').run(b.id);
  for (const u of uploads) deleteUpload(u.upload_id);
  res.json({ ok: true });
});

function nextPosition(boardId) {
  if (db.prepare('SELECT COUNT(*) n FROM moodboard_items WHERE board_id = ?').get(boardId).n >= MAX_ITEMS) fail(400, `Un moodboard contient au maximum ${MAX_ITEMS} images.`);
  return (db.prepare('SELECT MAX(position) m FROM moodboard_items WHERE board_id = ?').get(boardId).m ?? -1) + 1;
}

router.post('/moodboards/:id/photos', requireAuth, rateLimit('mbupload', 60, 3600e3, r => r.user.id), uploader('image'), (req, res) => {
  const b = ownBoard(req);
  const pos = nextPosition(b.id);
  const up = saveUpload(req.file, 'image', req.user.id, 'moodboard');
  const caption = str(req.body?.caption, { max: 200, optional: true, name: 'La légende' });
  db.prepare('INSERT INTO moodboard_items (board_id, upload_id, caption, position) VALUES (?, ?, ?, ?)').run(b.id, up, caption, pos);
  touch(b.id);
  res.status(201).json({ board: boardOut(db.prepare('SELECT * FROM moodboards WHERE id = ?').get(b.id), true) });
});

router.post('/moodboards/:id/inspo', requireAuth, (req, res) => {
  const b = ownBoard(req);
  const insp = db.prepare('SELECT * FROM inspo_items WHERE id = ? AND published = 1').get(intId(req.body?.inspoId));
  if (!insp) fail(404, 'Inspiration introuvable.');
  if (db.prepare('SELECT 1 FROM moodboard_items WHERE board_id = ? AND inspo_id = ?').get(b.id, insp.id)) fail(409, 'Cette inspiration est déjà dans ce moodboard.');
  db.prepare('INSERT INTO moodboard_items (board_id, inspo_id, position) VALUES (?, ?, ?)').run(b.id, insp.id, nextPosition(b.id));
  touch(b.id);
  res.status(201).json({ board: boardOut(db.prepare('SELECT * FROM moodboards WHERE id = ?').get(b.id), true) });
});

router.post('/moodboards/:id/beauty', requireAuth, (req, res) => {
  const b = ownBoard(req);
  const bt = db.prepare('SELECT * FROM beauty_items WHERE id = ? AND published = 1').get(intId(req.body?.beautyId));
  if (!bt) fail(404, 'Photo introuvable.');
  if (db.prepare('SELECT 1 FROM moodboard_items WHERE board_id = ? AND beauty_id = ?').get(b.id, bt.id)) fail(409, 'Cette photo est déjà dans ce moodboard.');
  db.prepare('INSERT INTO moodboard_items (board_id, beauty_id, position) VALUES (?, ?, ?)').run(b.id, bt.id, nextPosition(b.id));
  touch(b.id);
  res.status(201).json({ board: boardOut(db.prepare('SELECT * FROM moodboards WHERE id = ?').get(b.id), true) });
});

router.patch('/moodboards/:id/order', requireAuth, (req, res) => {
  const b = ownBoard(req);
  const ids = Array.isArray(req.body?.itemIds) ? req.body.itemIds.map(x => intId(x)) : fail(400, 'Ordre invalide.');
  const existing = new Set(db.prepare('SELECT id FROM moodboard_items WHERE board_id = ?').all(b.id).map(r => r.id));
  if (ids.length !== existing.size || !ids.every(id => existing.has(id))) fail(400, 'Ordre invalide.');
  const st = db.prepare('UPDATE moodboard_items SET position = ? WHERE id = ?');
  db.transaction(() => ids.forEach((id, i) => st.run(i, id)))();
  touch(b.id);
  res.json({ board: boardOut(db.prepare('SELECT * FROM moodboards WHERE id = ?').get(b.id), true) });
});

router.delete('/moodboards/:id/items/:itemId', requireAuth, (req, res) => {
  const b = ownBoard(req);
  const it = db.prepare('SELECT * FROM moodboard_items WHERE id = ? AND board_id = ?').get(intId(req.params.itemId), b.id);
  if (!it) fail(404, 'Image introuvable.');
  db.transaction(() => {
    db.prepare('DELETE FROM moodboard_items WHERE id = ?').run(it.id);
    if (b.cover_item_id === it.id) db.prepare('UPDATE moodboards SET cover_item_id = NULL WHERE id = ?').run(b.id);
  })();
  if (it.upload_id) deleteUpload(it.upload_id);
  touch(b.id);
  res.json({ board: boardOut(db.prepare('SELECT * FROM moodboards WHERE id = ?').get(b.id), true) });
});

module.exports = { router, BEAUTY, beautyOut, inspoOut, imageOf };
