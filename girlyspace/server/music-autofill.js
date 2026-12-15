'use strict';
// Remplissage automatique des vinyles depuis les chaînes YouTube OFFICIELLES des artistes (YouTube Data API v3).
// La clé est lue dans la variable d'environnement YOUTUBE_API_KEY (jamais dans le code). Seuls des identifiants de vidéos
// publiées par la chaîne de l'artiste (ou sa chaîne Vevo) sont enregistrés : ni audio, ni paroles.
const { db, getSetting, setSetting } = require('./db');

const API = 'https://www.googleapis.com/youtube/v3/';
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const slugify = n => norm(n).replace(/ /g, '-');
const PALETTE = ['#7B2D8E', '#1F6F5C', '#B03A2E', '#2D4F8E', '#C2185B', '#8E5B2D', '#3E7D2D', '#5B2D8E', '#0F6E8C', '#A0522D', '#6D214F', '#2E5E4E', '#8E2D5B', '#4A4A8E', '#B8862B', '#2D8E7B'];

// Artistes demandés par la propriétaire. q = recherche, alt = autres noms de chaîne acceptés.
const DEFAULT_ARTISTS = [
  ['Rihanna'], ['Beyoncé'], ['Mac Miller'], ['Ariana Grande'], ['Tyla'], ['Triangle des Bermudes'],
  ['Ninho'], ['Damso'], ['Booba'], ['Koba LaD'], ['Aya Nakamura'], ['Romeo Santos'], ['Tory Lanez'], ['SZA'], ['Future'],
  ['Drake'], ['Freeze Corleone', { alt: ['freeze corleone 667'] }], ['Dave', { q: 'Santan Dave', alt: ['santan dave', 'dave official'] }], ['Central Cee'], ['Maluma'], ['Tiakola'],
  ['Asake'], ['Rema'], ['Wizkid', { alt: ['starboy', 'wizkidayo'] }],
  // Ajouts (décembre 2026)
  ['Mauvais Djo', { topicOnly: true, hints: ['Maladie', '12', '4', 'Pilé'] }],
  ['KWN'], ['Nicki Minaj'], ['Justin Bieber'], ['50 Cent', { alt: ['50cent', '50 cent music'] }], ['Eminem'], ['Kehlani'], ['Lil Wayne'], ['Travis Scott'],
  ['Bad Bunny'], ['Latto'], ['Ice Spice'], ['Megan Thee Stallion'], ['Quavo'],
  ['Youssou Ndour', { q: "Youssou N'Dour", alt: ["youssou n dour", 'youssou ndour officiel'], country: 'SN' }],
  ['Wally Seck', { q: 'Wally B. Seck', alt: ['wally b seck', 'wally ballago seck', 'wally seck officiel'], country: 'SN' }],
  ['Viviane Chidid', { alt: ['viviane', 'viviane chidid officiel'], country: 'SN' }],
  ['Mia Guissé', { alt: ['mia guisse officiel'], country: 'SN' }],
  ['Dip Doundou Guiss', { alt: ['dip', 'dip doundou guiss officiel'], country: 'SN' }],
  ['Ashs The Best', { q: 'Ashs The Best', alt: ['ash the best', 'ashs the best officiel'], country: 'SN' }],
  ['VJ', { q: 'VJ Sénégal', alt: ['vj officiel', 'vj senegal'], country: 'SN' }],
  ['Amadeus', { q: 'Amadeus Sénégal', alt: ['amadeus officiel', 'amadeus senegal'], country: 'SN' }],
  ['L2B', { q: 'L2B Pelican', alt: ['l2b officiel', 'l2b group', 'l2b music'], hints: ['Pelican', 'Nés pour briller'], count: 40 }],
  ['Giveon', { count: 40 }], ['Cardi B'], ['Prince Royce', { want: ['Rechazame'] }], ['Tayc', { count: 40 }], ['Dadju', { alt: ['dadju officiel'], count: 40 }],
].map(([name, o = {}]) => ({ name, count: 20, ...o }));
for (const n of ['Rihanna', 'Beyoncé', 'Aya Nakamura', 'Tiakola', 'Mac Miller', 'Ninho']) DEFAULT_ARTISTS.find(a => a.name === n).count = 40;
const ALL_NAMES = () => DEFAULT_ARTISTS.flatMap(a => [a.name, ...(a.alt || [])]).map(norm);

let job = { running: false, log: [], startedAt: null, finishedAt: null };
const log = m => { job.log.push(m); console.log('[musique auto]', m); };

async function yt(path, params) {
  const key = process.env.YOUTUBE_API_KEY;
  const u = new URL(API + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { 'X-goog-api-key': key } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `YouTube a répondu ${r.status}`);
  return j;
}

// La chaîne officielle : celle qui publie les clips officiels de l'artiste et dont le nom correspond (ou « …VEVO »)
async function findChannel(a) {
  if (a.topicOnly) return [];
  let list = await findChannel0(a);
  if (list?.length > 1) {
    const st = await yt('channels', { part: 'statistics', id: list.map(c => c.id).join(',') });
    const subs = new Map((st.items || []).map(c => [c.id, Number(c.statistics.subscriberCount || 0)]));
    const top = Math.max(...list.map(c => subs.get(c.id) || 0));
    list = list.filter((c, i) => i === 0 || (subs.get(c.id) || 0) >= Math.max(20000, top * 0.05));
  }
  if (!list?.length || !a.country) return list;
  const st = await yt('channels', { part: 'snippet', id: list.map(c => c.id).join(',') });
  const okId = new Set((st.items || []).filter(c => c.snippet.country === a.country || /s[ée]n[ée]gal|dakar|wolof|mbalax/i.test(`${c.snippet.title} ${c.snippet.description}`)).map(c => c.id));
  return list.filter(c => okId.has(c.id));
}
async function findChannel0(a) {
  const names = [a.name, ...(a.alt || [])].map(norm);
  const ok = t => { const n = norm(t); return names.some(x => n === x || n === `${x} vevo` || n === `${x}vevo`.replace(/ /g, '') || n.replace(/ /g, '') === `${x}vevo`.replace(/ /g, '') || n === `${x} officiel` || n === `${x} official` || n === `${x} music`); };
  const s = await yt('search', { part: 'snippet', type: 'video', q: `${a.q || a.name} official music video`, maxResults: 50 });
  const tally = new Map();
  for (const it of s.items || []) {
    const c = it.snippet.channelId, t = it.snippet.channelTitle;
    if (!tally.has(c)) tally.set(c, { id: c, title: t, hits: 0 });
    tally.get(c).hits++;
  }
  const good = [...tally.values()].filter(c => ok(c.title)).sort((x, y) => y.hits - x.hits);
  // Compléter avec les chaînes au nom exact (ex. chaîne principale + ancienne chaîne VEVO)
  try {
    const c = await yt('search', { part: 'snippet', type: 'channel', q: a.q || a.name, maxResults: 10 });
    for (const it of c.items || []) { const id = it.snippet.channelId, t = it.snippet.channelTitle || it.snippet.title; if (ok(t) && !good.some(g => g.id === id)) good.push({ id, title: t, hits: 0 }); }
  } catch { /* la première liste suffit */ }
  if (good.length) return good.slice(0, 3);
  // Repli : recherche de chaînes par nom exact
  const c = await yt('search', { part: 'snippet', type: 'channel', q: a.q || a.name, maxResults: 10 });
  const exact = (c.items || []).filter(it => ok(it.snippet.channelTitle || it.snippet.title));
  if (!exact.length) return null;
  const st = await yt('channels', { part: 'statistics,snippet', id: exact.map(it => it.snippet.channelId).join(',') });
  const best = (st.items || []).sort((x, y) => Number(y.statistics.subscriberCount || 0) - Number(x.statistics.subscriberCount || 0))[0];
  return best ? [{ id: best.id, title: best.snippet.title, hits: 0 }] : null;
}

const BAD = /\b(live|en direct|performance|behind the scenes|making of|making-of|teaser|trailer|interview|reaction|snippet|episode|vlog|documentary|documentaire|short film|concert|tour|bts|unboxing|karaok|instrumental|sped up|slowed|nightcore|8d|reverb|backstage|rehearsal|announcement|preview|extrait|coulisses|podcast|q&a|meet|award|tiny desk|acoustic|acapella|a cappella|dance video|choreography|lyric breakdown|portrait|lanc[oô]me|publicit[eé]|annonce|announce)\b|#shorts?/i;
const OFFICIAL = /(official|officiel|officielle|clip|music video|video oficial|vid[eé]o)/i;
const AUDIO = /(audio|visuali[sz]er|lyric|paroles)/i;
const dur = iso => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '') || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };

function cleanTitle(raw, artist) {
  let t = String(raw).replace(/&amp;/g, '&').replace(/&#39;|&quot;/g, "'");
  const a = norm(artist);
  const dash = t.split(/\s[-–—|]\s/);
  if (dash.length > 1) {
    const i = dash.findIndex(p => norm(p).includes(a) || a.split(' ').some(w => w.length > 3 && norm(p).includes(w)));
    if (i === 0) t = dash.slice(1).join(' - ');
    else if (i > 0 && /\b(feat|ft|featuring|avec|with|x)\b/i.test(dash[i])) t = `${dash[i].replace(/[([]?\s*\b(feat|ft|featuring|avec|with)\b\.?[^)\]]*[)\]]?/gi, '').trim()} (avec ${dash[0].trim()})`;
    else if (i > 0) t = dash.slice(0, i).join(' - ');
  }
  t = t.replace(/[([][^)\]]*(official|officiel|clip|video|vid[eé]o|audio|visuali[sz]er|lyric|paroles|hd|4k|explicit|clean|prod\.?|directed|dir\.)[^)\]]*[)\]]/gi, '');
  t = t.replace(/\s*-\s*(official|officiel|vevo|clip)[^-]*$/i, '').replace(/\s*\((visual mixtape|track\s*\d+|#\d+)\)/gi, '').replace(/\s*[|/].*$/, '').replace(/["“”«»]/g, '').replace(/\s{2,}/g, ' ').trim();
  t = t.replace(/\s*@[\w.]+/g, '').replace(/\s+x\s*$/i, '');
  t = t.replace(/\b(ft\.?|feat\.?)\s+([^()]+?)\s+\1\s+\2\b/gi, '$1 $2').replace(/\s+\)/g, ')').replace(/\(\s*\)/g, '');
  return t.replace(/^[-–\s]+|[-–\s]+$/g, '') || String(raw).trim();
}
const key = t => norm(t.replace(/\(.*?\)|\[.*?\]|\b(feat|ft|featuring|avec|with)\b.*$/gi, ''));

async function details(list) {
  for (let i = 0; i < list.length; i += 50) {
    const r = await yt('videos', { part: 'contentDetails,statistics,status', id: list.slice(i, i + 50).map(v => v.id).join(',') });
    const m = new Map((r.items || []).map(v => [v.id, v]));
    for (const v of list.slice(i, i + 50)) { const x = m.get(v.id); v.secs = dur(x?.contentDetails?.duration); v.views = Number(x?.statistics?.viewCount || 0); v.embeddable = x?.status?.embeddable !== false && x?.status?.privacyStatus === 'public'; }
  }
  return list;
}
// Secours : recherche des clips officiels, en ne gardant que les vidéos publiées par une chaîne au nom de l'artiste
async function searchFill(a) {
  const names = [a.name, ...(a.alt || [])].map(norm);
  const mine = t => { const n = norm(t).replace(/ topic$/, '').replace(/ /g, ''); return names.some(x => { x = x.replace(/ /g, ''); return n === x || n === `${x}vevo` || n === `${x}officiel` || n === `${x}official`; }); };
  const out = new Map();
  for (const q of [`${a.q || a.name} clip officiel`, `${a.q || a.name} official video`]) {
    const r = await yt('search', { part: 'snippet', type: 'video', q, maxResults: 50 });
    for (const it of r.items || []) if (mine(it.snippet.channelTitle) && !out.has(it.id.videoId)) out.set(it.id.videoId, { id: it.id.videoId, title: it.snippet.title, date: it.snippet.publishedAt });
  }
  return details([...out.values()]);
}

async function topicFill(a) {
  const names = [a.name, ...(a.alt || [])].map(norm);
  const isTopic = t => / topic$/.test(norm(t));
  const official = new Set(ALL_NAMES());
  const isOfficialArtist = t => { const n = norm(t).replace(/ topic$/, '').replace(/ ?vevo$/, '').replace(/ officiel$/, ''); return official.has(n); };
  const mentions = t => names.some(x => norm(t).includes(x));
  const topics = new Set(), out = new Map();
  const qs = [...(a.hints || []).map(h => `${a.q || a.name} ${h}`), `${a.q || a.name}`, `${a.q || a.name} feat`];
  for (const q of qs) {
    const r = await yt('search', { part: 'snippet', type: 'video', q, maxResults: 50 });
    for (const it of r.items || []) {
      const ct = it.snippet.channelTitle, t = it.snippet.title;
      if (isTopic(ct) && names.includes(norm(ct).replace(/ topic$/, ''))) topics.add(it.snippet.channelId);
      // Featuring : la vidéo cite l'artiste et vient d'une chaîne « - Topic » ou de la chaîne officielle d'un artiste connu
      if (mentions(t) && (isTopic(ct) || isOfficialArtist(ct)) && !BAD.test(t)) out.set(it.id.videoId, { id: it.id.videoId, title: t, date: it.snippet.publishedAt });
    }
  }
  for (const id of topics) {
    const r = await yt('search', { part: 'snippet', type: 'video', channelId: id, maxResults: 50, order: 'viewCount' });
    for (const it of r.items || []) out.set(it.id.videoId, { id: it.id.videoId, title: it.snippet.title, date: it.snippet.publishedAt });
  }
  return details([...out.values()]);
}

async function albumTracks(a, album, chans) {
  const ids = new Set(chans.map(c => c.id));
  const r = await yt('search', { part: 'snippet', type: 'playlist', q: `${a.q || a.name} ${album} album`, maxResults: 15 });
  const pls = (r.items || []).filter(p => norm(p.snippet.title).includes(norm(album)));
  for (const p of pls) {
    const items = await yt('playlistItems', { part: 'snippet', playlistId: p.id.playlistId, maxResults: 50 });
    const vids = (items.items || []).filter(it => { const o = it.snippet.videoOwnerChannelTitle || ''; return / - topic$/i.test(o) || ids.has(it.snippet.videoOwnerChannelId); })
      .map(it => ({ id: it.snippet.resourceId.videoId, title: it.snippet.title, date: it.snippet.publishedAt }));
    if (vids.length >= 4) return details(vids);
  }
  return [];
}

async function uploads(channelId, max = 400) {
  const ch = await yt('channels', { part: 'contentDetails', id: channelId });
  const pl = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!pl) return [];
  const out = []; let page = '';
  while (out.length < max) {
    const r = await yt('playlistItems', { part: 'snippet', playlistId: pl, maxResults: 50, ...(page ? { pageToken: page } : {}) });
    for (const it of r.items || []) { const v = it.snippet.resourceId?.videoId; if (v) out.push({ id: v, title: it.snippet.title, date: it.snippet.publishedAt }); }
    page = r.nextPageToken; if (!page) break;
  }
  // Durées et vues (50 vidéos par appel)
  for (let i = 0; i < out.length; i += 50) {
    const r = await yt('videos', { part: 'contentDetails,statistics,status', id: out.slice(i, i + 50).map(v => v.id).join(',') });
    const m = new Map((r.items || []).map(v => [v.id, v]));
    for (const v of out.slice(i, i + 50)) { const x = m.get(v.id); v.secs = dur(x?.contentDetails?.duration); v.views = Number(x?.statistics?.viewCount || 0); v.embeddable = x?.status?.embeddable !== false && x?.status?.privacyStatus === 'public'; }
  }
  return out;
}

// Choix : chansons uniques, ni live ni extraits, puis moitié anciennes / moitié récentes, les plus écoutées de chaque période
function pick(videos, artist, count, skip = new Set(), recent = 0) {
  const cand = videos.filter(v => v.embeddable && v.secs >= 90 && v.secs <= 15 * 60 && !BAD.test(v.title));
  const best = new Map();
  for (const v of cand) {
    const title = cleanTitle(v.title, artist);
    if (!title || norm(title) === norm(artist)) continue;
    const score = v.views * (OFFICIAL.test(v.title) && !AUDIO.test(v.title) ? 1.5 : OFFICIAL.test(v.title) || AUDIO.test(v.title) ? 1 : 0.6);
    const k = key(title);
    if (!k || skip.has(k) || skip.has(v.id)) continue;
    const prev = best.get(k);
    if (!prev || score > prev.score) best.set(k, { ...v, title, score });
  }
  const list = [...best.values()].sort((x, y) => x.date.localeCompare(y.date));
  const res0 = recent ? list.slice(-recent).reverse() : [];
  if (recent) { list.splice(-recent); count -= res0.length; }
  const mid = Math.floor(list.length / 2);
  const old = list.slice(0, mid).sort((x, y) => y.score - x.score), rec = list.slice(mid).sort((x, y) => y.score - x.score);
  const res = [];
  while (res.length < count && (old.length || rec.length)) { if (rec.length) res.push(rec.shift()); if (res.length < count && old.length) res.push(old.shift()); }
  return [...res0, ...res];
}

async function fillArtist(a) {
  const have = db.prepare('SELECT COUNT(*) n FROM songs WHERE lower(artist) = lower(?)').get(a.name).n;
  if (have >= a.count && !a.extraOnly) { log(`${a.name} : déjà ${have} chansons, rien à faire.`); return; }
  const chans = (await findChannel(a)) || [];
  const vids = [], used = [];
  for (const c of chans) { try { const u = await uploads(c.id); if (u.length) { vids.push(...u); used.push(c.title); } } catch { /* chaîne sans vidéos publiques */ } }
  const ch = { title: used.join(' + ') || chans[0]?.title || '' };
  const skip = new Set(db.prepare('SELECT title, youtube_id FROM songs WHERE lower(artist) = lower(?)').all(a.name).flatMap(r => [key(r.title), r.youtube_id]));
  let chosen = pick(vids, a.name, a.count - have, skip, a.recent || 0);
  if (chosen.length < a.count - have) {
    try { const more = a.topicOnly ? [] : await searchFill(a); const seen = new Set(vids.map(v => v.id)); vids.push(...more.filter(v => !seen.has(v.id))); chosen = pick(vids, a.name, a.count - have, skip, a.recent || 0); used.push('recherche des clips officiels'); ch.title = used.join(' + '); } catch (e) { log(`${a.name} : recherche complémentaire impossible (${e.message}).`); }
  }
  if (chosen.length < a.count - have) {
    try { const more = await topicFill(a); const seen = new Set(vids.map(v => v.id)); vids.push(...more.filter(v => !seen.has(v.id))); chosen = pick(vids, a.name, a.count - have, skip, a.recent || 0); used.push('chaîne « - Topic » et featurings'); ch.title = used.join(' + '); } catch (e) { log(`${a.name} : recherche Topic impossible (${e.message}).`); }
  }
  if (a.extraOnly) chosen = [];
  const albumOf = new Map();
  for (const al of a.albums || []) {
    try {
      const tr = (await albumTracks(a, al, chans)).filter(v => v.embeddable && !skip.has(v.id) && !skip.has(key(cleanTitle(v.title, a.name))));
      tr.forEach(v => albumOf.set(v.id, al));
      chosen = [...tr.map(v => ({ ...v, title: cleanTitle(v.title, a.name) })), ...chosen];
      log(tr.length ? `${a.name} : album « ${al} » ajouté (${tr.length} titre(s)).` : `${a.name} : album « ${al} » introuvable en playlist officielle, ou déjà présent.`);
    } catch (e) { log(`${a.name} : album « ${al} » impossible (${e.message}).`); }
  }
  if (a.want?.length) {
    const ids = new Set(chans.map(c => c.id));
    const extra = [];
    for (const w of a.want) {
      if (skip.has(key(w)) || chosen.some(v => key(v.title) === key(w))) continue;
      try {
        const r = await yt('search', { part: 'snippet', type: 'video', q: `${a.q || a.name} ${w}`, maxResults: 15 });
        const it = (r.items || []).find(x => (ids.has(x.snippet.channelId) || norm(x.snippet.channelTitle) === `${norm(a.name)} topic`) && norm(x.snippet.title).includes(norm(w)) && !BAD.test(x.snippet.title));
        if (it) extra.push({ id: it.id.videoId, title: it.snippet.title, date: it.snippet.publishedAt });
        else log(`${a.name} : « ${w} » introuvable sur sa chaîne officielle.`);
      } catch (e) { log(`${a.name} : recherche de « ${w} » impossible (${e.message}).`); }
    }
    if (extra.length) { await details(extra); chosen = [...extra.filter(v => v.embeddable).map(v => ({ ...v, title: cleanTitle(v.title, a.name) })), ...chosen]; }
    if (!a.extraOnly) chosen = chosen.slice(0, a.count - have);
  }
  if (!chosen.length) { log(`${a.name} : aucune vidéo officielle utilisable sur « ${ch.title} ».`); return; }
  const maxPos = db.prepare('SELECT COALESCE(MAX(position), 0) p FROM music_artists').get().p;
  const exists = db.prepare('SELECT 1 FROM music_artists WHERE lower(name) = lower(?)').get(a.name);
  if (!exists) db.prepare('INSERT INTO music_artists (name, slug, color, position) VALUES (?, ?, ?, ?)').run(a.name, slugify(a.name), PALETTE[(maxPos + 1) % PALETTE.length], maxPos + 1);
  try { require('./seed').applyBios(); } catch { /* facultatif */ }
  // Pochette fournie par la propriétaire (public/img/vinyles/<slug>.jpg)
  if (require('fs').existsSync(require('path').join(__dirname, '..', 'public', 'img', 'vinyles', `${slugify(a.name)}.jpg`))) db.prepare("UPDATE music_artists SET image = ? WHERE lower(name) = lower(?) AND image = ''").run(`/img/vinyles/${slugify(a.name)}.jpg`, a.name);
  const art = db.prepare('SELECT * FROM music_artists WHERE lower(name) = lower(?)').get(a.name);
  const dupT = db.prepare('SELECT 1 FROM songs WHERE lower(artist) = lower(?) AND (lower(title) = lower(?) OR youtube_id = ?)');
  const ins = db.prepare('INSERT INTO songs (title, artist, year, youtube_id, position, album) VALUES (?, ?, ?, ?, ?, ?)');
  let n = 0;
  db.transaction(() => chosen.forEach((v, i) => { if (!dupT.get(a.name, v.title, v.id)) { ins.run(v.title, art.name, Number(v.date.slice(0, 4)) || null, v.id, art.position * 1000 + have + i, albumOf.get(v.id) || ''); n++; } }))();
  const years = chosen.map(v => Number(v.date.slice(0, 4))).filter(Boolean);
  console.log('[musique auto] titres', a.name, ':', chosen.map(v => `${v.title} (${v.date.slice(0, 4)})`).join(' | '));
  log(`${a.name} : ${n} chanson(s) ajoutée(s) depuis la chaîne « ${ch.title} » (${Math.min(...years)} → ${Math.max(...years)}).`);
}

async function run(artists = DEFAULT_ARTISTS) {
  if (job.running) return job;
  if (!process.env.YOUTUBE_API_KEY) throw new Error('Clé YOUTUBE_API_KEY absente des variables du serveur.');
  job = { running: true, log: [], startedAt: new Date().toISOString(), finishedAt: null };
  (async () => {
    for (const a of artists) {
      try { await fillArtist(a); } catch (e) {
        log(`${a.name} : erreur — ${e.message}`);
        if (/quota/i.test(e.message)) {
          const rest = artists.slice(artists.indexOf(a));
          setSetting('music_pending', { names: rest.map(x => x.name), after: nextReset() });
          log(`Limite YouTube du jour atteinte : ${rest.length} artiste(s) reprendront automatiquement après sa remise à zéro.`);
          break;
        }
      }
    }
    job.running = false; job.finishedAt = new Date().toISOString();
    setSetting('music_autofill_report', { log: job.log, finishedAt: job.finishedAt });
  })();
  return job;
}
const status = () => (job.startedAt ? job : { running: false, ...(getSetting('music_autofill_report') || { log: [] }) });

// Au démarrage : une seule fois, si la clé est présente
function cleanupV4() {
  // Mauvais Djo : les chaînes à ce nom ne sont pas celles de l'artiste (vidéos hors sujet) ; LEEFKA (2014) vient d'un autre groupe homonyme
  if (getSetting('music_cleanup_v4')) return;
  setSetting('music_cleanup_v4', true);
  db.prepare("DELETE FROM songs WHERE lower(artist) = 'mauvais djo'").run();
  db.prepare("DELETE FROM music_artists WHERE lower(name) = 'mauvais djo'").run();
  db.prepare("DELETE FROM songs WHERE lower(artist) = 'triangle des bermudes' AND upper(title) = 'LEEFKA'").run();
  // Liste complète pour vérification
  for (const a of db.prepare('SELECT artist, COUNT(*) n FROM songs GROUP BY lower(artist) ORDER BY MIN(position)').all()) {
    const t = db.prepare('SELECT title, year FROM songs WHERE lower(artist) = lower(?) ORDER BY position, id').all(a.artist);
    console.log(`[musique vérif] ${a.artist} (${a.n}) : ${t.map(x => `${x.title}${x.year ? ` (${x.year})` : ''}`).join(' | ')}`);
  }
}

function cleanupV5() {
  if (getSetting('music_cleanup_v5')) return;
  setSetting('music_cleanup_v5', true);
  const up = db.prepare('UPDATE songs SET title = ? WHERE lower(artist) = lower(?) AND title = ?');
  for (const r of db.prepare("SELECT title FROM songs WHERE lower(artist) = 'tiakola' AND (title LIKE '%(Visual Mixtape)%' OR title LIKE '%(Track%' OR title LIKE '%(#%')").all())
    up.run(r.title.replace(/\s*\((Visual Mixtape|Track\s*\d+|#\d+)\)/gi, '').trim(), 'Tiakola', r.title);
  up.run('Lunettes (feat. MC Yoshi & Kokosvoice)', 'Triangle des Bermudes', 'Mauvais djo feat MC YOSHI & Kokosvoice - Lunettes');
  up.run('APESHIT (The Carters)', 'Beyoncé', 'THE CARTERS - APESHIT');
  up.run('Inmortal (Aventura)', 'Romeo Santos', 'Aventura - Inmortal');
}

function cleanupV7() {
  if (getSetting('music_cleanup_v7')) return;
  setSetting('music_cleanup_v7', true);
  const del = db.prepare('DELETE FROM songs WHERE lower(artist) = lower(?) AND title = ?');
  del.run('50 Cent', '50 Cent (avec Extended Version)');
  del.run('KWN', 'back of the club - Vevo DSCVR');
  del.run('Travis Scott', 'Travis Scott and Fortnite Present: Astronomical');
  del.run('Ice Spice', 'Big Guy from (The SpongeBob Movie: Search for SquarePants)');
  const up = db.prepare('UPDATE songs SET title = ? WHERE id = ?');
  for (const r of db.prepare('SELECT id, title, artist FROM songs').all()) {
    let t = r.title.replace(/\b(ft\.?|feat\.?)\s+([^()]+?)\s+\1\s+\2\b/gi, '$1 $2').replace(/\s+\)/g, ')').replace(/\s*-\s*(official video|officiel|official video!?|vevo dscvr)!?$/i, '');
    if (/^bad bunny$/i.test(r.artist)) t = t.replace(/\s+-\s+(Un Verano Sin Ti|YHLQMDLG|X100PRE|OASIS|DeB[ÍI] TiRAR M[áa]S FOToS)$/i, '');
    if (/^justin bieber$/i.test(r.artist)) t = t.replace(/^Intentions\)/, 'Intentions');
    if (t !== r.title) up.run(t.trim(), r.id);
  }
}
const nextReset = () => { const d = new Date(); d.setUTCHours(8, 10, 0, 0); if (d <= new Date()) d.setUTCDate(d.getUTCDate() + 1); return d.getTime(); };
// Reprise des artistes en attente (limite YouTube du jour remise à zéro vers 9 h, heure de Paris)
function resumePending() {
  const p = getSetting('music_pending');
  if (!p?.names?.length || job.running || Date.now() < (p.after || 0)) return;
  setSetting('music_pending', null);
  const list = p.names.map(n => DEFAULT_ARTISTS.find(a => a.name === n)).filter(Boolean);
  log(`Reprise : ${list.length} artiste(s) en attente.`);
  run(list).catch(e => console.log('[musique auto]', e.message));
}

function cleanupV11() {
  if (getSetting('music_cleanup_v11')) return;
  setSetting('music_cleanup_v11', true);
  const del = db.prepare('DELETE FROM songs WHERE lower(artist) = lower(?) AND title = ?');
  for (const t of ["Aya Nakamura : Haut Niveau. Le portrait produit par Lancôme", 'zk faet aya nakamura bébé', 'Skyboyz ko an woni dho audio officiel (NTG224+)', 'jolie nana aya nakamura',
    'Fodé baro a gnegnere ma clips vidéo officielle djondjikke production', 'Aya Nakamura Pompom 144P', 'ANS-T CRAZY AUDIO OFFICIEL (nouveaux type de Guinée)', "J’crois que c’est l’heure 💎"]) del.run('Aya Nakamura', t);
  for (const t of ['TAWFÉEX - EMISSION TAWFEEX', 'Yaay Jêrêjef - Video remerciement #summertour2024', 'Préparation en route vers Bercy: Pot Porri', 'Préparation en route vers Bercy: Oh Boy', 'Préparation en route vers Bercy: Immigré & Tukki']) del.run('Youssou Ndour', t);
  del.run('Wally Seck', 'Studio Session');
  const ren = db.prepare('UPDATE songs SET title = ? WHERE lower(artist) = lower(?) AND title = ?');
  for (const [a, o, n] of [
    ['Youssou Ndour', 'CLIP - TÉLÉPATHIE- VIDEO OFFICIELLE GRAND BAL 2025', 'Télépathie'], ['Youssou Ndour', 'CLIP OFFICIEL INSISTÉEL.', 'Insistéel'], ['Youssou Ndour', 'CLIP - BUKKI YI PLUS', 'Bukki Yi Plus'],
    ['Youssou Ndour', 'TATAGAL - Clip Officiel - Decembre 2021', 'Tatagal'], ['Youssou Ndour', 'Fiitey - Mbargueth - 21 Novembre 2020', 'Fiitey'], ['Youssou Ndour', 'MOOL - ALBUM - MBALAX', 'Mool'],
    ['Youssou Ndour', 'Fay bor - ALBUM - MBALAX', 'Fay Bor'], ['Youssou Ndour', 'Ballago ndoumbé yatma - ALBUM - MBALAX', 'Ballago Ndoumbé Yatma'], ['Youssou Ndour', 'XAWARÉ - SADIO MANÉ - Grand Bal 2020', 'Xawaré (Sadio Mané)'],
    ['Youssou Ndour', 'Saint-Valentin - Lyrics', 'Saint-Valentin'], ['Youssou Ndour', 'YEKSIL REMIX', 'Yeksil (Remix)'],
    ['Ashs The Best', 'Ashs The best- Ci Ioe La Miir', 'Ci Ioe La Miir'], ['VJ', 'VJ : 10', '10'],
    ['Amadeus', 'Amadeus - Boulma Sagané', 'Boulma Sagané'], ['Amadeus', 'Amadeus - Doumala Fowé', 'Doumala Fowé'], ['Amadeus', 'Amadeus - Méritewoumala', 'Méritewoumala'],
    ['Amadeus', 'Jëli feat @officielwallyseck', 'Jëli (feat. Wally Seck)'], ['Amadeus', 'du ma ku ndaw feat @BMJaay & @khadimtempsofficiel', 'Du ma ku ndaw'],
    ['L2B', "C'est Quoi Ton Délire feat. D2 x @Keblackofficiel x @Genezio__", "C'est Quoi Ton Délire (feat. Keblack & Genezio)"],
    ['Quavo', 'Quavo & T.I. - Backwards', 'Backwards (avec T.I.)'], ['Quavo', 'Quavo - Honey Bun', 'Honey Bun'],
    ['Dadju', 'AMBASSADEUR (ANIMATEUR : BRIGADE)', 'Ambassadeur'], ['Tiakola', 'Pousse Toi (Cover Acoustique)', 'Pousse Toi (acoustique)'],
  ]) ren.run(n, a, o);
  for (const a of db.prepare('SELECT m.name, m.image, (m.bio_fr != \'\') bio, (SELECT COUNT(*) FROM songs s WHERE lower(s.artist) = lower(m.name)) n FROM music_artists m ORDER BY m.position').all())
    console.log(`[musique vérif] ${a.name} : ${a.n} chansons · pochette ${a.image ? 'oui' : 'NON'} · bio ${a.bio ? 'oui' : 'NON'}`);
}

function cleanupV14() {
  if (getSetting('music_cleanup_v14')) return;
  setSetting('music_cleanup_v14', true);
  const del = db.prepare('DELETE FROM songs WHERE lower(artist) = lower(?) AND title = ?');
  del.run('Aya Nakamura', 'Aya Nakamura : Haut Niveau. Le portrait produit par Lancôme');
  del.run('Aya Nakamura', 'J’crois que c’est l’heure 💎');
}

function autoStart() {
  cleanupV14();
  cleanupV11();
  cleanupV4();
  cleanupV5();
  cleanupV7();
  // Artistes restés en attente lors du premier passage (limite du 13 décembre atteinte avant Quavo)
  if (!getSetting('music_pending_v7')) {
    setSetting('music_pending_v7', true);
    const i = DEFAULT_ARTISTS.findIndex(a => a.name === 'Quavo');
    setSetting('music_pending', { names: DEFAULT_ARTISTS.slice(i).map(a => a.name), after: nextReset() });
  }
  if (!getSetting('music_pending_v8')) {
    // 40 chansons pour Tayc, Dadju, Aya Nakamura, Tiakola, L2B, Rihanna, Beyoncé ; Giveon ajouté (après la remise à zéro de la limite)
    setSetting('music_pending_v8', true);
    const p = getSetting('music_pending') || { names: [] };
    const names = [...new Set([...(p.names || []), 'Giveon', 'Cardi B', 'Tayc', 'Dadju', 'Aya Nakamura', 'Tiakola', 'Rihanna', 'Beyoncé'])];
    setSetting('music_pending', { names, after: p.after || nextReset() });
  }
  if (!getSetting('music_l2b_v9')) {
    // L2B est un trio de rap français (Champigny-sur-Marne), pas un artiste sénégalais : biographie corrigée
    setSetting('music_l2b_v9', true);
    try { const b = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'content', 'music', 'bios.json'), 'utf8')).l2b;
      db.prepare('UPDATE music_artists SET bio_fr = ?, bio_en = ?, bio_es = ? WHERE slug = ?').run(b[0], b[1], b[2], 'l2b'); } catch { /* facultatif */ }
  }
  if (!getSetting('music_pending_v10')) {
    // 40 chansons aussi pour Mac Miller et Ninho
    setSetting('music_pending_v10', true);
    const p = getSetting('music_pending') || { names: [] };
    setSetting('music_pending', { names: [...new Set([...(p.names || []), 'Mac Miller', 'Ninho'])], after: p.after || nextReset() });
  }
  if (!getSetting('music_royce_v17')) {
    // Nouveau vinyle Prince Royce, avec « Recházame »
    setSetting('music_royce_v17', true);
    const go = () => { if (job.running) return setTimeout(go, 15000); run([DEFAULT_ARTISTS.find(a => a.name === 'Prince Royce')]).catch(e => console.log('[musique auto]', e.message)); };
    setTimeout(go, 20000);
  }
  if (!getSetting('music_romeo_v16')) {
    // Romeo Santos : le titre demandé est « Recházame »
    setSetting('music_romeo_v16', true); setSetting('music_romeo_v15', true);
    const go = () => { if (job.running) return setTimeout(go, 15000); run([{ ...DEFAULT_ARTISTS.find(a => a.name === 'Romeo Santos'), extraOnly: true, want: ['Rechazame'] }]).catch(e => console.log('[musique auto]', e.message)); };
    setTimeout(go, 20000);
  }
  if (!getSetting('music_romeo_v15')) {
    // Romeo Santos : « Entiende » demandée par la propriétaire
    setSetting('music_romeo_v15', true);
    const go = () => { if (job.running) return setTimeout(go, 15000); run([{ ...DEFAULT_ARTISTS.find(a => a.name === 'Romeo Santos'), extraOnly: true, want: ['Entiende'] }]).catch(e => console.log('[musique auto]', e.message)); };
    setTimeout(go, 90000);
  }
  if (!getSetting('music_tayc_v13')) {
    // Tayc : album complet « Héritage » (avec Dadju) et « Toxic Boy »
    setSetting('music_tayc_v13', true);
    const go = () => { if (job.running) return setTimeout(go, 15000); run([{ ...DEFAULT_ARTISTS.find(a => a.name === 'Tayc'), extraOnly: true, albums: ['Héritage'], want: ['Toxic Boy'] }]).catch(e => console.log('[musique auto]', e.message)); };
    setTimeout(go, 30000);
  }
  if (!getSetting('music_aya_v12')) {
    // Aya Nakamura : ses dernières sorties (dont La Pétasse et Tiki) étaient passées à la trappe faute de vues
    setSetting('music_aya_v12', true);
    setTimeout(() => run([{ ...DEFAULT_ARTISTS.find(a => a.name === 'Aya Nakamura'), count: 50, recent: 12, want: ['La Pétasse', 'Tiki'] }]).catch(e => console.log('[musique auto]', e.message)), 8000);
  }
  setTimeout(resumePending, 20e3);
  setInterval(resumePending, 3600e3).unref?.();
  if (!process.env.YOUTUBE_API_KEY) return;
  if (!getSetting('music_autofill_v1')) {
    setSetting('music_autofill_v1', true); setSetting('music_autofill_v2', true);
    setTimeout(() => run().catch(e => console.log('[musique auto]', e.message)), 3000);
  } else if (!getSetting('music_autofill_v2')) {
    // Correction : lire toutes les chaînes officielles (Damso, Booba, Freeze Corleone incomplets ; Tory Lanez sans anciennes chansons)
    setSetting('music_autofill_v2', true);
    db.prepare("DELETE FROM songs WHERE lower(artist) = 'tory lanez'").run();
    setTimeout(() => run(DEFAULT_ARTISTS.filter(a => ['Damso', 'Booba', 'Freeze Corleone', 'Tory Lanez'].includes(a.name))).catch(e => console.log('[musique auto]', e.message)), 3000);
  } else if (!getSetting('music_autofill_v6')) {
    setSetting('music_autofill_v3', true); setSetting('music_autofill_v6', true);
    const tdb = DEFAULT_ARTISTS.find(a => a.name === 'Triangle des Bermudes');
    const todo = [{ ...DEFAULT_ARTISTS.find(a => a.name === 'Mauvais Djo') }, { ...tdb, count: 30, hints: ['feat', 'Charger', 'Balek'] },
      ...DEFAULT_ARTISTS.slice(DEFAULT_ARTISTS.findIndex(a => a.name === 'KWN'))];
    setTimeout(() => run(todo).catch(e => console.log('[musique auto]', e.message)), 3000);
  } else if (!getSetting('music_autofill_v3')) {
    // Compléter les vinyles incomplets par la recherche des clips officiels (Booba n'avait que 2014, Freeze Corleone rien)
    setSetting('music_autofill_v3', true);
    db.prepare("DELETE FROM songs WHERE lower(artist) = 'booba'").run();
    setTimeout(() => run(DEFAULT_ARTISTS.filter(a => ['Booba', 'Damso', 'Freeze Corleone', 'Triangle des Bermudes'].includes(a.name))).catch(e => console.log('[musique auto]', e.message)), 3000);
  }
}

module.exports = { run, status, autoStart, DEFAULT_ARTISTS, cleanTitle, pick };
