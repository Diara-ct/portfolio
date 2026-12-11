'use strict';
// Lecture des fiches recettes (content/recipes/*.txt) — le texte reste celui fourni par la propriétaire.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', '..', 'content', 'recipes');
const ORDER = ['african', 'asian', 'european', 'american', 'mediterranean', 'vegetarian', 'desserts'];

function slugify(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const WORD_NUM = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4 };

// Unités reconnues -> { unit canonique, famille, facteur vers l'unité de base de la famille }
const UNITS = [
  [/^(kg|kilos?|kilogrammes?)(?=[\s,.]|$)/i, 'kg', 'mass', 1000],
  [/^(g|grammes?)(?=[\s,.]|$)/i, 'g', 'mass', 1],
  [/^(l|litres?)(?=[\s,.]|$)/i, 'l', 'vol', 1000],
  [/^(cl|centilitres?)(?=[\s,.]|$)/i, 'cl', 'vol', 10],
  [/^(ml|millilitres?)(?=[\s,.]|$)/i, 'ml', 'vol', 1],
  [/^(cuillères?|c\.) à soupe(?=[\s,.]|$)/i, 'c. à soupe', 'tbsp', 1],
  [/^(cuillères?|c\.) à café(?=[\s,.]|$)/i, 'c. à café', 'tsp', 1],
  [/^pincées?(?=[\s,.]|$)/i, 'pincée', 'pinch', 1],
];

function parseNumberToken(str) {
  // retourne [valeur, longueurConsommée] ou null
  let m = str.match(/^(\d+)\s*([½¼¾⅓⅔])/);
  if (m) return [parseInt(m[1], 10) + FRACTIONS[m[2]], m[0].length];
  m = str.match(/^([½¼¾⅓⅔])/);
  if (m) return [FRACTIONS[m[1]], m[0].length];
  m = str.match(/^(\d+(?:[.,]\d+)?)/);
  if (m) return [parseFloat(m[1].replace(',', '.')), m[0].length];
  m = str.match(/^(un|une|deux|trois|quatre)(?=\s)/i);
  if (m) return [WORD_NUM[m[1].toLowerCase()], m[0].length];
  return null;
}

// Analyse une ligne d'ingrédient. Le texte original est toujours conservé.
function parseIngredient(text) {
  const res = { text, qty: null, qtyMax: null, unit: null, family: 'count', base: 1, name: text, scalable: false };
  let rest = text;
  const n1 = parseNumberToken(rest);
  if (!n1) return res;
  // « Une pincée », « Un filet » : seule l'unité pincée est quantifiée
  if (/^(un|une)\s/i.test(rest) && !/^une\s+pincée/i.test(rest)) return res;
  res.qty = n1[0];
  rest = rest.slice(n1[1]).trimStart();
  let restForDisplay = rest;
  const range = rest.match(/^(à|-)\s*/);
  if (range) {
    const n2 = parseNumberToken(rest.slice(range[0].length));
    if (n2) { res.qtyMax = n2[0]; rest = rest.slice(range[0].length + n2[1]).trimStart(); restForDisplay = rest; }
  }
  res.rest = restForDisplay;
  for (const [re, unit, family, base] of UNITS) {
    const m = rest.match(re);
    if (m) { res.unit = unit; res.family = family; res.base = base; rest = rest.slice(m[0].length).trimStart(); break; }
  }
  rest = rest.replace(/^(de |d'|d’)/i, '');
  res.name = rest;
  res.scalable = true;
  return res;
}

function fmtNum(x) {
  if (x == null) return '';
  const r = Math.round(x * 4) / 4;
  if (Math.abs(r - x) < 0.02 || x < 10) {
    const whole = Math.floor(r), frac = r - whole;
    const fs = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[frac] || '';
    if (whole === 0 && fs) return fs;
    return fs ? `${whole} ${fs}` : String(whole);
  }
  return String(Math.round(x));
}

const ADJ = /^(petits?|petites?|gros|grosses?|grandes?|grands?|moyens?|moyennes?|belles?|beaux?)$/i;
function pluralizeLead(rest) {
  const words = rest.split(' ');
  const plural = w => (/^[a-zà-ÿœ]+$/i.test(w) && !/[sxz]$/i.test(w) && !/^(de|d'|d’|à)$/i.test(w)) ? w + 's' : w;
  if (!words.length) return rest;
  if (ADJ.test(words[0]) && words[1]) { words[0] = plural(words[0]); words[1] = plural(words[1]); }
  else words[0] = plural(words[0]);
  return words.join(' ');
}

// Recalcule une ligne d'ingrédient pour un facteur donné. Le texte d'origine est conservé à facteur 1.
function scaleIngredient(ing, factor) {
  if (!ing.scalable || factor === 1) return ing.text;
  const q1 = ing.qty * factor;
  const q2 = ing.qtyMax != null ? ing.qtyMax * factor : null;
  let rest = ing.rest;
  if ((q2 || q1) > 1 && ing.qty <= 1 && (ing.qtyMax == null || ing.qtyMax <= 1) && !['g', 'kg', 'ml', 'cl', 'l'].includes(ing.unit)) rest = pluralizeLead(rest);
  if ((q2 || q1) <= 1 && ing.qty > 1 && !['g', 'kg', 'ml', 'cl', 'l'].includes(ing.unit)) {
    const w = rest.split(' ');
    const sing = x => (/^[a-zà-ÿœ]{4,}s$/i.test(x) ? x.slice(0, -1) : x);
    if (ADJ.test(w[0]) && w[1]) { w[0] = sing(w[0]); w[1] = sing(w[1]); } else w[0] = sing(w[0]);
    rest = w.join(' ');
  }
  rest = rest.replace(/\((environ|soit)\s+(\d+(?:[.,]\d+)?)\s*(à\s*(\d+)\s*)?(g|ml|cm)\b/g, (m, w, a, _r, b, u) =>
    u === 'cm' ? m : `(${w} ${fmtNum(parseFloat(a.replace(',', '.')) * factor)}${b ? ' à ' + fmtNum(parseFloat(b) * factor) : ''} ${u}`);
  return `${fmtNum(q1)}${q2 != null ? ' à ' + fmtNum(q2) : ''} ${rest}`;
}

function parseMinutes(s) {
  if (!s) return 0;
  const t = s.toLowerCase();
  if (/aucun/.test(t)) return 0;
  const h = t.match(/(\d+)\s*h(?:eures?)?\s*(\d+)?/);
  if (h && !/^\s*\d+\s*(à\s*\d+\s*)?min/.test(t)) return parseInt(h[1], 10) * 60 + (parseInt(h[2] || '0', 10));
  const n = (t.match(/\d+/g) || []).map(Number);
  if (!n.length) return 0;
  return /\bà\b/.test(t) && n.length >= 2 ? Math.round((n[0] + n[1]) / 2) : n[0];
}

// Analyse en distinguant groupes d'ingrédients et groupes d'étapes selon ce qui suit.
function parseFileStrict(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.trimEnd()).filter(l => l.trim());
  let category = '';
  const out = [];
  let r = null, ingGroup = null, stepGroup = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('@category ')) { category = l.slice(10).trim(); continue; }
    if (l.startsWith('### ')) {
      r = { title: l.slice(4).trim(), category, meta: {}, ingredients: [], steps: [] };
      r.slug = slugify(r.title);
      out.push(r); ingGroup = null; stepGroup = null; continue;
    }
    if (!r) continue;
    if (l.startsWith('= ')) {
      const g = l.slice(2).trim();
      const next = lines[i + 1] || '';
      if (/^\d+\.\s/.test(next)) stepGroup = g; else ingGroup = g;
      continue;
    }
    if (l.startsWith('- ')) { const ing = parseIngredient(l.slice(2).trim()); ing.group = ingGroup; r.ingredients.push(ing); continue; }
    const st = l.match(/^(\d+)\.\s+(.*)$/);
    if (st) { r.steps.push({ group: stepGroup, text: st[2] }); continue; }
    const kv = l.match(/^([a-z]+):\s?(.*)$/);
    if (kv) { r.meta[kv[1]] = kv[2]; continue; }
    throw new Error(`Ligne non reconnue dans ${path.basename(file)} : ${l}`);
  }
  return out;
}

function normalize(rec, idx) {
  const m = rec.meta;
  const [p, c, rp] = (m.temps || '').split('/').map(x => parseInt(x, 10));
  const prepMin = Number.isFinite(p) ? p : parseMinutes(m.prep);
  const cookMin = Number.isFinite(c) ? c : parseMinutes(m.cuisson);
  const restMin = Number.isFinite(rp) ? rp : parseMinutes(m.repos);
  const allergenText = m.allergenes || '';
  return {
    slug: rec.slug,
    title: rec.title,
    category: rec.category,
    origin: m.origine || '',
    type: m.type || '',
    servings: parseInt(m.portions || '2', 10),
    servingLabel: m.unite || 'personnes',
    yield: m.rendement || '',
    prepText: m.prep || '', cookText: m.cuisson || '', restText: m.repos || '', totalText: m.total || '',
    prepMin, cookMin, restMin, totalMin: prepMin + cookMin + restMin,
    difficulty: m.difficulte || '',
    description: m.description || '',
    utensils: (m.ustensiles || '').split(/;\s*/).filter(Boolean),
    presentation: m.presentation || '',
    tips: m.conseils || '',
    allergens: allergenText.split(/\s\|\s/).filter(Boolean),
    allergenTags: allergenTags(allergenText),
    imgIndex: m.img != null ? parseInt(m.img, 10) : null,
    image: `/img/recipes/${rec.slug}.jpg`,
    ingredients: rec.ingredients,
    steps: rec.steps,
    position: idx,
  };
}

const ALLERGEN_WORDS = {
  gluten: /gluten|blé|farine/i, lait: /\blait|lactose|beurre|fromage|crème/i, oeufs: /œuf|oeuf/i,
  arachides: /arachide|cacahu/i, 'fruits-a-coque': /fruits à coque|noix|amande|noisette/i, soja: /soja/i,
  poisson: /poisson/i, crustaces: /crustac|crevette/i, sesame: /sésame|tahini/i, moutarde: /moutarde/i,
  celeri: /céleri/i, sulfites: /sulfite/i, mollusques: /mollusque/i, lupin: /lupin/i,
};
function allergenTags(text) {
  return Object.entries(ALLERGEN_WORDS).filter(([, re]) => re.test(text)).map(([k]) => k);
}

let cache = null;
function loadAll() {
  if (cache) return cache;
  const all = [];
  for (const name of ORDER) {
    const recs = parseFileStrict(path.join(DIR, `${name}.txt`));
    recs.forEach(r => all.push(normalize(r, all.length)));
  }
  const slugs = new Set();
  for (const r of all) {
    if (slugs.has(r.slug)) throw new Error('Slug recette en double : ' + r.slug);
    slugs.add(r.slug);
  }
  cache = all;
  return all;
}

module.exports = { loadAll, parseIngredient, scaleIngredient, fmtNum, slugify, parseMinutes, CATEGORIES: ['AFRICAN', 'ASIAN', 'EUROPEAN', 'AMERICAN', 'MEDITERRANEAN & MIDDLE EASTERN', 'VEGETARIAN', 'DESSERTS'] };
