'use strict';
const express = require('express');
const { db } = require('../db');
const { fail, str, intId } = require('../util');
const { requireAuth } = require('../auth');
const { requireAccess, checkAccess } = require('../access');
const { scaleIngredient, fmtNum, CATEGORIES } = require('../content/recipes');
const { estimate } = require('../content/nutrition');

const router = express.Router();

const MEAT_FISH = /poulet|bœuf|boeuf|viande|jambon|bacon|guanciale|pancetta|poisson|saumon|thon|crevette|volaille|sauce de poisson|gélatine/i;
const DIETS = {
  vegetarien: { label: 'Végétarien', test: r => r.category === 'VEGETARIAN' || !r.ingredients.some(i => MEAT_FISH.test(i.text)) },
  'sans-gluten': { label: 'Sans gluten déclaré', test: r => !r.allergenTags.includes('gluten') },
  'sans-lactose': { label: 'Sans lait déclaré', test: r => !r.allergenTags.includes('lait') },
  'sans-oeufs': { label: 'Sans œufs déclarés', test: r => !r.allergenTags.includes('oeufs') },
};
const ALLERGENS = { gluten: 'Gluten', lait: 'Lait', oeufs: 'Œufs', arachides: 'Arachides', 'fruits-a-coque': 'Fruits à coque', soja: 'Soja', poisson: 'Poisson', crustaces: 'Crustacés', sesame: 'Sésame', moutarde: 'Moutarde', celeri: 'Céleri' };

function rowToRecipe(row) {
  const r = JSON.parse(row.data);
  r.image = row.upload_id ? `/api/media/${row.upload_id}` : r.image;
  r.published = !!row.published;
  r.nutritionOverride = row.nutrition_override ? JSON.parse(row.nutrition_override) : null;
  return r;
}
function allRecipes(includeHidden = false) {
  return db.prepare(`SELECT * FROM recipes ${includeHidden ? '' : 'WHERE published = 1'} ORDER BY position`).all().map(rowToRecipe);
}
const summary = r => ({
  slug: r.slug, title: r.title, category: r.category, origin: r.origin, image: r.image, difficulty: r.difficulty,
  totalMin: r.totalMin, servings: r.servings, servingLabel: r.servingLabel, description: r.description,
  diets: Object.entries(DIETS).filter(([, d]) => d.test(r)).map(([k]) => k), allergens: r.allergenTags,
});
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

router.get('/meta', (req, res) => {
  res.json({ categories: CATEGORIES, diets: Object.fromEntries(Object.entries(DIETS).map(([k, v]) => [k, v.label])), allergens: ALLERGENS });
});

// Catalogue consultable (aperçu) ; la fiche complète est réservée aux personnes ayant l'accès NOURISH.
router.get('/recipes', (req, res) => {
  let list = allRecipes();
  const q = norm(String(req.query.q || '').trim());
  const ing = norm(String(req.query.ingredient || '').trim());
  if (q) list = list.filter(r => norm(r.title + ' ' + r.description + ' ' + r.origin).includes(q));
  if (ing) list = list.filter(r => r.ingredients.some(i => norm(i.text).includes(ing)));
  if (req.query.category) list = list.filter(r => r.category === req.query.category);
  if (req.query.difficulty) list = list.filter(r => norm(r.difficulty) === norm(String(req.query.difficulty)));
  if (req.query.maxTime) { const m = Number(req.query.maxTime); if (m > 0) list = list.filter(r => r.totalMin <= m); }
  for (const d of String(req.query.diet || '').split(',').filter(Boolean)) if (DIETS[d]) list = list.filter(DIETS[d].test);
  for (const a of String(req.query.without || '').split(',').filter(Boolean)) list = list.filter(r => !r.allergenTags.includes(a));
  let favs = new Set();
  if (req.user) favs = new Set(db.prepare('SELECT slug FROM favorites WHERE user_id = ?').all(req.user.id).map(f => f.slug));
  if (req.query.favorites === '1') list = list.filter(r => favs.has(r.slug));
  const access = checkAccess(req.user, 'nourish', req.deviceId);
  res.json({ recipes: list.map(r => ({ ...summary(r), favorite: favs.has(r.slug) })), access: access.ok ? true : access.code });
});

function scaled(r, servings) {
  const factor = servings / r.servings;
  return r.ingredients.map(i => ({ group: i.group, text: scaleIngredient(i, factor), scalable: i.scalable }));
}

router.get('/recipes/:slug', requireAccess('nourish'), (req, res) => {
  const row = db.prepare('SELECT * FROM recipes WHERE slug = ?').get(String(req.params.slug));
  if (!row || (!row.published && req.user?.role !== 'owner')) fail(404, 'Recette introuvable.');
  const r = rowToRecipe(row);
  let servings = Number(req.query.servings) || r.servings;
  servings = Math.min(Math.max(1, Math.round(servings)), 24);
  const fav = req.user ? !!db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND slug = ?').get(req.user.id, r.slug) : false;
  const nutrition = r.nutritionOverride
    ? { available: true, estimate: false, verified: true, perServing: r.nutritionOverride, method: 'Valeurs vérifiées et saisies par GirlySpace.' }
    : estimate(r);
  res.json({
    recipe: {
      ...summary(r), yield: r.yield, type: r.type,
      prepText: r.prepText, cookText: r.cookText, restText: r.restText, totalText: r.totalText,
      prepMin: r.prepMin, cookMin: r.cookMin, restMin: r.restMin,
      utensils: r.utensils, presentation: r.presentation, tips: r.tips, allergenText: r.allergens,
      steps: r.steps, baseServings: r.servings, servings, ingredients: scaled(r, servings), favorite: fav, nutrition,
    },
  });
});

router.post('/recipes/:slug/favorite', requireAuth, (req, res) => {
  const slug = String(req.params.slug);
  if (!db.prepare('SELECT 1 FROM recipes WHERE slug = ?').get(slug)) fail(404, 'Recette introuvable.');
  db.prepare('INSERT OR IGNORE INTO favorites (user_id, slug) VALUES (?, ?)').run(req.user.id, slug);
  res.json({ favorite: true });
});
router.delete('/recipes/:slug/favorite', requireAuth, (req, res) => {
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND slug = ?').run(req.user.id, String(req.params.slug));
  res.json({ favorite: false });
});

// ---------- Liste de courses ----------
const cleanName = s => s.replace(/\(.*?\)/g, '').replace(/,.*$/, '').replace(/\s+/g, ' ').trim();
const keyName = s => norm(cleanName(s)).replace(/s\b/g, '');
const UNIT_LABEL = { mass: 'g', vol: 'ml', tbsp: 'c. à soupe', tsp: 'c. à café', pinch: 'pincée' };

function formatQty(qty, family) {
  if (family === 'mass') return qty >= 1000 ? `${fmtNum(qty / 1000).replace('.', ',')} kg` : `${Math.round(qty)} g`;
  if (family === 'vol') return qty >= 1000 ? `${fmtNum(qty / 1000).replace('.', ',')} l` : `${Math.round(qty)} ml`;
  if (family === 'tbsp' || family === 'tsp') return `${fmtNum(qty)} ${UNIT_LABEL[family]}`;
  if (family === 'pinch') return `${fmtNum(qty)} pincée${qty > 1 ? 's' : ''}`;
  return fmtNum(qty);
}

router.get('/shopping', requireAuth, (req, res) => {
  const items = db.prepare('SELECT * FROM shopping_items WHERE user_id = ? ORDER BY id').all(req.user.id);
  // Regroupement : même ingrédient ET unités compatibles uniquement (g avec kg, ml avec l…). Jamais d'unités incompatibles mélangées.
  const groups = new Map();
  for (const it of items) {
    const k = it.qty != null ? `${keyName(it.name)}|${it.family}` : `txt|${norm(it.text)}`;
    if (!groups.has(k)) groups.set(k, { key: k, name: it.qty != null ? cleanName(it.name) : it.text, family: it.qty != null ? it.family : null, qty: 0, ids: [], recipes: new Set(), checked: true, lines: [] });
    const g = groups.get(k);
    if (it.qty != null) g.qty += it.qty;
    g.ids.push(it.id); g.recipes.add(it.recipe_title); g.lines.push(it.text);
    g.checked = g.checked && !!it.checked;
  }
  const out = [...groups.values()].map(g => ({
    key: g.key, ids: g.ids, checked: g.checked, recipes: [...g.recipes].filter(Boolean), lines: g.lines,
    label: g.family == null ? g.name : g.family === 'count' ? `${fmtNum(g.qty)} × ${g.name}` : `${formatQty(g.qty, g.family)} — ${g.name}`,
  }));
  res.json({ items: out });
});

router.post('/shopping/recipe', requireAuth, requireAccess('nourish'), (req, res) => {
  const slug = str(req.body?.slug, { max: 120, name: 'La recette' });
  const row = db.prepare('SELECT * FROM recipes WHERE slug = ? AND published = 1').get(slug);
  if (!row) fail(404, 'Recette introuvable.');
  const r = rowToRecipe(row);
  const servings = Math.min(Math.max(1, Math.round(Number(req.body?.servings) || r.servings)), 24);
  const factor = servings / r.servings;
  const ins = db.prepare('INSERT INTO shopping_items (user_id, recipe_slug, recipe_title, name, qty, unit, family, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  db.transaction(() => {
    for (const i of r.ingredients) {
      if (/^(sel|poivre)\b|pour l'eau de cuisson/i.test(i.text)) continue;
      if (i.scalable) {
        const q = (i.qtyMax != null ? i.qtyMax : i.qty) * factor; // on prévoit la quantité haute d'une fourchette
        const base = i.family === 'mass' || i.family === 'vol' ? q * i.base : q;
        ins.run(req.user.id, r.slug, r.title, i.name, base, i.unit, i.family, scaleIngredient(i, factor));
      } else ins.run(req.user.id, r.slug, r.title, i.text, null, null, null, i.text);
    }
  })();
  res.status(201).json({ ok: true });
});

router.patch('/shopping/check', requireAuth, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(x => intId(x)) : fail(400, 'Liste invalide.');
  const st = db.prepare('UPDATE shopping_items SET checked = ? WHERE id = ? AND user_id = ?');
  db.transaction(() => ids.forEach(id => st.run(req.body.checked ? 1 : 0, id, req.user.id)))();
  res.json({ ok: true });
});
router.post('/shopping/remove', requireAuth, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(x => intId(x)) : fail(400, 'Liste invalide.');
  const st = db.prepare('DELETE FROM shopping_items WHERE id = ? AND user_id = ?');
  db.transaction(() => ids.forEach(id => st.run(id, req.user.id)))();
  res.json({ ok: true });
});
router.delete('/shopping', requireAuth, (req, res) => {
  if (req.query.checked === '1') db.prepare('DELETE FROM shopping_items WHERE user_id = ? AND checked = 1').run(req.user.id);
  else db.prepare('DELETE FROM shopping_items WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

module.exports = { router, rowToRecipe, allRecipes };
