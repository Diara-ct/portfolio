'use strict';
// Conversion du manuscrit « Ce que le cœur traverse » (format blocs [type, ...]) en chapitres paginés.
// Le texte n'est JAMAIS modifié : chaque bloc est repris tel quel, seule la mise en page est calculée.
//
// Balisage d'une page (un bloc par paragraphe, séparés par une ligne vide) :
//   texte      paragraphe            > texte   citation d'ouverture
//   ## texte   intertitre            @@ texte  lettre « À toi qui lis ces mots »
//   ~ texte    signature
const WORDS_PER_PAGE = 230;
const words = s => s.split(/\s+/).filter(Boolean).length;
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5 };

function toMarkup(b) {
  switch (b[0]) {
    case 'p': return b[1];
    case 'sub': return `## ${b[1]}`;
    case 'q': return `> ${b[1]}`;
    case 'l': return `@@ ${b[1]}`;
    case 'sign': return `~ ${b[1]}`;
    default: return null;
  }
}

/** Répartit les blocs d'un chapitre en pages d'environ WORDS_PER_PAGE mots, sans jamais couper un paragraphe. */
function paginate(lines) {
  const pages = [];
  let cur = [], n = 0;
  lines.forEach((line, i) => {
    const w = words(line);
    const isHeading = line.startsWith('## ');
    // Un intertitre ne reste jamais seul en bas de page ; une lettre commence de préférence sur une nouvelle page si elle ne tient pas
    const letterStart = line.startsWith('@@ ') && !(lines[i - 1] || '').startsWith('@@ ');
    const letterWords = letterStart ? lines.slice(i).filter((l, k) => k === 0 || l.startsWith('@@ ')).reduce((s, l) => s + words(l), 0) : 0;
    const overflow = n + w > WORDS_PER_PAGE * (isHeading ? 0.8 : 1.12) || (letterStart && n > 0 && n + letterWords > WORDS_PER_PAGE * 1.35);
    if (cur.length && overflow) { pages.push(cur.join('\n\n')); cur = []; n = 0; }
    cur.push(line); n += w;
  });
  if (cur.length) pages.push(cur.join('\n\n'));
  return pages;
}

/**
 * @param {Array} blocks manuscrit au format [['title', …], ['h', …], ['part', 'I', '…'], ['ch', '1', '…'], ['p', '…'], …]
 * @param {Object} opts freeChapters : titres des chapitres offerts
 * @returns {{ meta: {title, author, parts}, chapters: Array<{part, kicker, title, free, pages}> }}
 */
function fromBlocks(blocks, { freeChapters = ['Avant de commencer…', 'L’amour'] } = {}) {
  if (!Array.isArray(blocks) || !blocks.length) throw new Error('Manuscrit vide.');
  const meta = { parts: [] };
  const chapters = [];
  let part = '', ch = null;
  const open = (kicker, title, partLabel) => { ch = { part: partLabel, kicker, title, lines: [] }; chapters.push(ch); };
  for (const b of blocks) {
    if (!Array.isArray(b) || typeof b[0] !== 'string') throw new Error('Bloc invalide dans le manuscrit.');
    const [t] = b;
    if (t === 'title') meta.title = b[1];
    else if (t === 'author') meta.author = b[1];
    else if (t === 'h') open('', b[1], '');
    else if (t === 'part') { part = `Partie ${b[1]} — ${b[2]}`; meta.parts.push(part); }
    else if (t === 'ch') open(`Chapitre ${b[1]}`, b[2], part);
    else if (t === 'end') { part = ''; open('', b[1], ''); }
    else {
      const m = toMarkup(b);
      if (m == null) throw new Error(`Type de bloc inconnu : ${t}`);
      if (!ch) open('', meta.title || 'Ouverture', '');
      ch.lines.push(m);
    }
  }
  return {
    meta,
    chapters: chapters.filter(c => c.lines.length).map(c => ({ part: c.part, kicker: c.kicker, title: c.title, free: freeChapters.includes(c.title), pages: paginate(c.lines) })),
  };
}

module.exports = { fromBlocks, paginate, ROMAN };
