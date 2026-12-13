'use strict';
// MUSIQUE : chansons présentées avec le lecteur officiel YouTube intégré dans l'application.
// Aucun fichier audio ni aucune parole n'est stocké : seulement l'identifiant de la vidéo officielle et une présentation écrite par GirlySpace.
const express = require('express');
const { db } = require('../db');
const { fail, intId } = require('../util');

const router = express.Router();

const out = s => ({
  id: s.id, title: s.title, artist: s.artist, album: s.album, year: s.year, category: s.category,
  youtubeId: s.youtube_id, explicit: !!s.explicit, about: { fr: s.about_fr, en: s.about_en, es: s.about_es },
});

const slugify = n => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const published = () => db.prepare('SELECT * FROM songs WHERE published = 1 ORDER BY position, id').all();
// Les vinyles : un par artiste, dans l'ordre du catalogue (couleur choisie dans le catalogue, sinon bordeaux)
function artists(rows) {
  const meta = new Map(db.prepare('SELECT * FROM music_artists').all().map(a => [a.name.toLowerCase(), a]));
  const by = new Map();
  for (const s of rows) {
    const k = s.artist.toLowerCase();
    if (!by.has(k)) { const m = meta.get(k); by.set(k, { name: s.artist, slug: m?.slug || slugify(s.artist), color: m?.color || '#873F56', image: m?.image || '', position: m ? m.position : 1e6 + by.size, count: 0, cover: '' }); }
    const a = by.get(k); a.count++; if (!a.cover && s.youtube_id) a.cover = s.youtube_id;
  }
  return [...by.values()].sort((x, y) => x.position - y.position).map(({ position, ...a }) => a);
}

router.get('/', (req, res) => {
  const rows = published();
  res.json({ artists: artists(rows), songs: rows.map(s => ({ ...out(s), artistSlug: slugify(s.artist) })) });
});
router.get('/artiste/:slug', (req, res) => {
  const rows = published();
  const a = artists(rows).find(x => x.slug === String(req.params.slug));
  if (!a) fail(404, 'Artiste introuvable.');
  const m = db.prepare('SELECT bio_fr, bio_en, bio_es FROM music_artists WHERE slug = ?').get(a.slug) || {};
  res.json({ artist: { ...a, bio: { fr: m.bio_fr || '', en: m.bio_en || '', es: m.bio_es || '' } }, songs: rows.filter(s => s.artist.toLowerCase() === a.name.toLowerCase()).map(out) });
});
router.get('/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM songs WHERE id = ? AND published = 1').get(intId(req.params.id));
  if (!s) fail(404, 'Chanson introuvable.');
  const rows = published();
  const a = artists(rows).find(x => x.name.toLowerCase() === s.artist.toLowerCase());
  const queue = rows.filter(x => x.artist.toLowerCase() === s.artist.toLowerCase()).map(x => ({ id: x.id, title: x.title, youtubeId: x.youtube_id }));
  res.json({ song: out(s), artist: a, queue });
});

// Accepte un lien YouTube (watch, youtu.be, shorts, embed, music.youtube.com) ou directement l'identifiant à 11 caractères.
function youtubeId(v) {
  const t = String(v || '').trim();
  if (!t) return '';
  if (/^[\w-]{11}$/.test(t)) return t;
  let u;
  try { u = new URL(t.startsWith('http') ? t : `https://${t}`); } catch { fail(400, 'Lien YouTube invalide.'); }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/) || [])[1] || '';
  if (!/^[\w-]{11}$/.test(id)) fail(400, 'Lien YouTube invalide : colle l\'adresse de la vidéo (youtube.com/watch?v=… ou youtu.be/…).');
  return id;
}

module.exports = { router, youtubeId, out };
