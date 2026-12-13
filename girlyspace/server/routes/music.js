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

router.get('/', (req, res) => {
  res.json({ songs: db.prepare('SELECT * FROM songs WHERE published = 1 ORDER BY position, id').all().map(out) });
});
router.get('/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM songs WHERE id = ? AND published = 1').get(intId(req.params.id));
  if (!s) fail(404, 'Chanson introuvable.');
  res.json({ song: out(s) });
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
