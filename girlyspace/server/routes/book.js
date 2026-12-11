'use strict';
// « Ce que le cœur traverse » — lecture dans l'application.
// Le texte provient exclusivement du manuscrit de l'autrice : rien n'est inventé ni réécrit ici.
const express = require('express');
const { db, getSetting } = require('../db');
const { fail, intId } = require('../util');
const { requireAuth } = require('../auth');
const { checkAccess } = require('../access');

const router = express.Router();

router.get('/', (req, res) => {
  const meta = getSetting('book', {});
  const chapters = db.prepare('SELECT id, part, kicker, title, is_free, pages, position FROM book_chapters ORDER BY position, id').all()
    .map(c => ({ id: c.id, part: c.part, kicker: c.kicker, title: c.title, free: !!c.is_free, pages: JSON.parse(c.pages).length }));
  const access = checkAccess(req.user, 'book', req.deviceId);
  const progress = req.user ? db.prepare('SELECT * FROM reading_progress WHERE user_id = ?').get(req.user.id) : null;
  res.json({
    book: { ...meta, coverImage: meta.coverUploadId ? `/api/media/${meta.coverUploadId}` : '/img/book-cover.jpg', pdf: !!meta.pdfUploadId },
    chapters,
    access: access.ok ? true : access.code,
    progress: progress ? { chapterId: progress.chapter_id, page: progress.page, percent: progress.percent, updatedAt: progress.updated_at } : null,
  });
});

router.get('/chapters/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM book_chapters WHERE id = ?').get(intId(req.params.id));
  if (!c) fail(404, 'Chapitre introuvable.');
  if (!c.is_free) {
    const a = checkAccess(req.user, 'book', req.deviceId);
    // Le contenu payant n'est jamais envoyé sans droit vérifié
    if (!a.ok) throw Object.assign(new Error(a.message), { status: a.status, code: a.code, area: 'book' });
  }
  res.json({ chapter: { id: c.id, part: c.part, kicker: c.kicker, title: c.title, free: !!c.is_free, pages: JSON.parse(c.pages) } });
});

router.put('/progress', requireAuth, (req, res) => {
  const chapterId = intId(req.body?.chapterId, 'Chapitre');
  if (!db.prepare('SELECT 1 FROM book_chapters WHERE id = ?').get(chapterId)) fail(404, 'Chapitre introuvable.');
  const page = Math.max(0, Math.round(Number(req.body?.page) || 0));
  const percent = Math.min(100, Math.max(0, Number(req.body?.percent) || 0));
  db.prepare(`INSERT INTO reading_progress (user_id, chapter_id, page, percent, updated_at) VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET chapter_id = excluded.chapter_id, page = excluded.page, percent = excluded.percent, updated_at = excluded.updated_at`)
    .run(req.user.id, chapterId, page, percent);
  res.json({ ok: true });
});

router.get('/pdf', (req, res) => {
  const meta = getSetting('book', {});
  if (!meta.pdfUploadId) fail(404, 'Aucune version PDF n\'est disponible pour le moment.');
  const a = checkAccess(req.user, 'book', req.deviceId);
  if (!a.ok) throw Object.assign(new Error(a.message), { status: a.status, code: a.code, area: 'book' });
  res.json({ url: `/api/media/${meta.pdfUploadId}` });
});

module.exports = { router };
