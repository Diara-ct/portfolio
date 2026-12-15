'use strict';
// Estimation nutritionnelle à partir des ingrédients.
// Valeurs moyennes pour 100 g (kcal, protéines, glucides, lipides), arrondies, d'après les ordres de grandeur
// publiés par les tables de composition (Ciqual / USDA FoodData Central). Ce sont des ESTIMATIONS :
// la propriétaire peut saisir des valeurs vérifiées dans l'administration, qui remplacent alors ce calcul.

// [regex, [kcal, prot, gluc, lip], options] — options : pc (g par pièce), tbsp / tsp (g par cuillère), density, edible
const N = (kcal, p, c, f) => [kcal, p, c, f];
const RULES = [
  // Négligeables (épices, herbes, condiments sans apport significatif)
  [/^(sel|poivre|petite pincée de sel)\b|cumin|paprika|curry(?! rouge)|curcuma|cannelle|coriandre moulue|gingembre|chili|piment|safran|muscade|ail en poudre|herbes de provence|thym|origan|laurier|persil|coriandre|menthe|aneth|basilic|ciboulette|levure|vanille|vinaigre|^eau|café|nori|bouquet/i, null],
  [/cube de bouillon/i, null],
  [/bouillon/i, N(5, 0.5, 0.5, 0.1)],
  // Volailles, viandes, poissons
  [/cuisses? de poulet/i, N(180, 17, 0, 12), { pc: 250, edible: 0.7 }],
  [/escalopes? de poulet|blancs? de poulet|^poulet ou de bœuf|^poulet/i, N(120, 22.5, 0, 2.6), { pc: 125 }],
  [/bœuf haché|viande de bœuf hachée/i, N(215, 18.6, 0, 15)],
  [/bœuf|viande/i, N(150, 21, 0, 7)],
  [/saumon/i, N(200, 20, 0, 13), { pc: 140 }],
  [/thon/i, N(116, 26, 0, 1)],
  [/crevettes/i, N(85, 20, 0, 0.5)],
  [/poisson fumé|poisson .*séché/i, N(200, 30, 0, 8)],
  [/poisson/i, N(85, 18.5, 0, 1)],
  [/jambon/i, N(115, 18, 1, 4.5)],
  [/guanciale|pancetta/i, N(450, 10, 0, 45)],
  [/bacon/i, N(300, 15, 1, 26), { pc: 15 }],
  // Œufs, produits laitiers, protéines végétales
  [/jaunes? d'œufs?/i, N(320, 16, 3.6, 27), { pc: 18 }],
  [/œuf/i, N(140, 12.6, 0.7, 9.5), { pc: 55 }],
  [/tofu/i, N(145, 15, 3, 8.7)],
  [/halloumi/i, N(320, 22, 2, 25)],
  [/feta/i, N(265, 14, 4, 21)],
  [/mozzarella/i, N(260, 18, 2, 19)],
  [/cheddar/i, N(400, 25, 1.3, 33), { pc: 20 }],
  [/parmesan|pecorino/i, N(395, 32, 0, 28), { tbsp: 6, tsp: 2 }],
  [/fromage râpé/i, N(380, 28, 0, 29)],
  [/mascarpone/i, N(430, 4.5, 4, 44)],
  [/fromage frais/i, N(250, 6, 4, 24)],
  [/crème/i, N(300, 2.2, 3, 30), { tbsp: 15 }],
  [/lait de coco/i, N(190, 1.8, 3, 19)],
  [/^lait/i, N(46, 3.3, 4.8, 1.6), { tbsp: 15 }],
  [/yaourt grec/i, N(120, 6, 4, 10), { tbsp: 15 }],
  [/yaourt/i, N(60, 4, 5, 3), { tbsp: 15 }],
  [/beurre/i, N(745, 0.7, 0.6, 82), { tbsp: 13, tsp: 5 }],
  // Matières grasses et sauces
  [/huile/i, N(900, 0, 0, 100), { tbsp: 13.5, tsp: 4.5, density: 0.92 }],
  [/mayonnaise/i, N(700, 1, 1, 77), { tbsp: 15, tsp: 5 }],
  [/ketchup/i, N(110, 1.2, 25, 0.2), { tbsp: 17, tsp: 6 }],
  [/sauce soja/i, N(55, 8, 5, 0.1), { tbsp: 16, tsp: 5 }],
  [/sauce de poisson/i, N(35, 5, 3.6, 0), { tbsp: 18 }],
  [/sauce barbecue/i, N(170, 1, 40, 0.6), { tbsp: 17 }],
  [/worcestershire/i, N(78, 0, 19, 0), { tbsp: 17, tsp: 6 }],
  [/sauce piquante/i, N(15, 0.5, 2, 0.5), { tbsp: 15 }],
  [/pâte de curry/i, N(120, 2, 12, 7), { tbsp: 16 }],
  [/gochujang/i, N(200, 4, 45, 1.5), { tbsp: 18 }],
  [/moutarde/i, N(150, 7, 6, 11), { tbsp: 15, tsp: 5 }],
  [/concentré de tomate|pâte de tomate/i, N(82, 4.3, 18, 0.5), { tbsp: 16, tsp: 5 }],
  [/tahini/i, N(600, 17, 21, 54), { tbsp: 15 }],
  [/pâte d'arachide/i, N(590, 25, 20, 50), { tbsp: 16 }],
  // Sucres
  [/miel/i, N(304, 0.3, 82, 0), { tbsp: 21, tsp: 7 }],
  [/sirop d'érable/i, N(260, 0, 67, 0), { tbsp: 20, tsp: 7 }],
  [/sucre|cassonade/i, N(400, 0, 100, 0), { tbsp: 12, tsp: 4 }],
  [/chocolat noir/i, N(550, 7, 45, 35)],
  [/pépites de chocolat/i, N(500, 5, 60, 27)],
  [/cacao/i, N(350, 20, 30, 20), { tbsp: 7, tsp: 2.5 }],
  [/gélatine/i, N(340, 86, 0, 0)],
  // Céréales, féculents, pains
  [/farine de pois chiches/i, N(360, 22, 50, 6), { tbsp: 8 }],
  [/farine/i, N(350, 10, 72, 1.2), { tbsp: 8, tsp: 3 }],
  [/fécule/i, N(380, 0.3, 91, 0.1), { tbsp: 9, tsp: 3 }],
  [/chapelure/i, N(380, 12, 75, 3.5)],
  [/pains? à burger/i, N(270, 9, 48, 4), { pc: 60 }],
  [/pain de mie/i, N(260, 8, 48, 3.5), { pc: 25 }],
  [/pains? pita/i, N(275, 9, 55, 1.2), { pc: 60 }],
  [/tortillas/i, N(310, 8, 52, 8), { pc: 60 }],
  [/^pain/i, N(270, 9, 52, 3)],
  [/pâte brisée/i, N(430, 6, 45, 25)],
  [/lasagnes/i, N(360, 12.5, 72, 1.5), { pc: 20 }],
  [/feuilles à dumplings/i, N(290, 9, 60, 1), { pc: 8 }],
  [/biscuits à la cuillère/i, N(390, 8, 80, 4), { pc: 5 }],
  [/biscuits/i, N(480, 7, 68, 20)],
  [/nouilles de riz/i, N(360, 6, 80, 0.6)],
  [/nouilles ramen/i, N(360, 11, 70, 3)],
  [/nouilles/i, N(380, 14, 70, 4)],
  [/spaghetti|macaronis/i, N(355, 12.5, 71, 1.5)],
  [/gnocchis/i, N(150, 4, 32, 0.3)],
  [/quinoa/i, N(370, 14, 64, 6)],
  [/boulgour/i, N(345, 12, 70, 1.5)],
  [/semoule/i, N(360, 12, 73, 1.5)],
  [/attiéké/i, N(150, 1, 35, 0.3)],
  [/^riz/i, N(355, 7, 78, 0.6)],
  [/lentilles/i, N(340, 24, 50, 1.5)],
  [/pois chiches secs/i, N(360, 19, 60, 6)],
  [/pois chiches/i, N(140, 8, 19, 2.6), { pc: 240 }],
  [/haricots rouges/i, N(115, 8, 16, 0.5)],
  [/petits pois/i, N(80, 5.4, 14, 0.4)],
  [/maïs/i, N(80, 2.5, 15, 1.2)],
  [/haricots verts/i, N(31, 1.8, 7, 0.2)],
  // Légumes et fruits
  [/oignons? nouveaux?/i, N(32, 1.8, 7, 0.2), { pc: 15 }],
  [/oignon/i, N(40, 1.1, 9, 0.1), { pc: 110 }],
  [/gousses? d'ail/i, N(150, 6.4, 33, 0.5), { pc: 5 }],
  [/carotte/i, N(41, 0.9, 10, 0.2), { pc: 80 }],
  [/courgette/i, N(17, 1.2, 3.1, 0.3), { pc: 200 }],
  [/aubergine africaine/i, N(25, 1, 6, 0.2), { pc: 100 }],
  [/aubergine/i, N(25, 1, 6, 0.2), { pc: 300 }],
  [/poivron/i, N(26, 1, 6, 0.3), { pc: 160 }],
  [/tomates? concassées/i, N(22, 1.2, 3.5, 0.2)],
  [/tomate mûre râpée ou/i, N(20, 1, 3.7, 0.2), { pc: 110 }],
  [/tomate/i, N(18, 0.9, 3.9, 0.2), { pc: 120 }],
  [/concombre/i, N(15, 0.7, 3.6, 0.1), { pc: 300 }],
  [/avocat/i, N(160, 2, 8.5, 14.7), { pc: 150 }],
  [/patates douces/i, N(86, 1.6, 20, 0.1), { pc: 200 }],
  [/pommes? de terre/i, N(77, 2, 17, 0.1), { pc: 150 }],
  [/plantain/i, N(122, 1.3, 32, 0.4), { pc: 200 }],
  [/banane/i, N(89, 1.1, 23, 0.3), { pc: 120 }],
  [/^pommes?\b/i, N(52, 0.3, 14, 0.2), { pc: 150 }],
  [/kiwi/i, N(61, 1.1, 15, 0.5), { pc: 75 }],
  [/orange/i, N(47, 0.9, 12, 0.1), { pc: 150 }],
  [/fraises|ananas|fruits rouges|fruits frais/i, N(42, 0.8, 10, 0.3)],
  [/jus de citron/i, N(22, 0.4, 7, 0.2), { tbsp: 15, tsp: 5 }],
  [/citron/i, N(29, 1.1, 9.3, 0.3), { pc: 100 }],
  [/brocoli/i, N(34, 2.8, 7, 0.4)],
  [/champignons/i, N(22, 3.1, 3.3, 0.3)],
  [/épinards|feuilles de légumes/i, N(23, 2.9, 3.6, 0.4)],
  [/chou chinois/i, N(13, 1.5, 2.2, 0.2)],
  [/^chou/i, N(25, 1.3, 6, 0.1), { pc: 1000 }],
  [/navet/i, N(28, 0.9, 6.4, 0.1), { pc: 100 }],
  [/manioc/i, N(160, 1.4, 38, 0.3), { pc: 150 }],
  [/pousses de soja/i, N(30, 3, 6, 0.2)],
  [/laitue/i, N(15, 1.4, 2.9, 0.2), { pc: 300 }],
  [/poignée de salade/i, N(15, 1.4, 2.9, 0.2), { pc: 20 }],
  [/feuilles de salade/i, N(15, 1.4, 2.9, 0.2), { pc: 10 }],
  [/olives/i, N(115, 0.8, 6, 11)],
  [/cornichon/i, N(12, 0.3, 2, 0.2), { pc: 10 }],
  [/cacahuètes/i, N(570, 26, 16, 49)],
  [/noix/i, N(690, 15, 14, 68)],
  [/graines de sésame/i, N(570, 18, 23, 50), { tbsp: 9, tsp: 3 }],
  [/egusi/i, N(560, 28, 10, 47)],
  [/vin blanc/i, N(70, 0.1, 2.6, 0)],
];

function sizeFactor(name) {
  if (/^(petite?s?)\b/i.test(name)) return 0.65;
  if (/^(gros|grosses?|grandes?|grands?)\b/i.test(name)) return 1.4;
  return 1;
}

function gramsFor(ing, opts) {
  const q = ing.qtyMax != null ? (ing.qty + ing.qtyMax) / 2 : ing.qty;
  switch (ing.family) {
    case 'mass': return q * ing.base;
    case 'vol': return q * ing.base * (opts.density || 1);
    case 'tbsp': return q * (opts.tbsp || 15);
    case 'tsp': return q * (opts.tsp || 5);
    case 'pinch': return q * 0.4;
    default: {
      const env = ing.text.match(/environ (\d+)(?:\s*à\s*(\d+))?\s*g\b/);
      if (env) {
        const per = env[2] ? (Number(env[1]) + Number(env[2])) / 2 : Number(env[1]);
        // « (environ 500 g) » décrit le total ; « environ 250 g chacune » décrit une pièce
        return /chacun/.test(ing.text) ? q * per : per * (q / Math.max(1, ing.qty));
      }
      const each = ing.text.match(/de (\d+) à (\d+) g chacun/);
      if (each) return q * (Number(each[1]) + Number(each[2])) / 2;
      if (!opts.pc) return null;
      return q * opts.pc * sizeFactor(ing.name);
    }
  }
}

/**
 * Estime les apports pour une portion. Renvoie null si la couverture est insuffisante (< 90 % du poids).
 */
function estimate(recipe) {
  let covered = 0, uncovered = 0;
  const total = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const missing = [];
  for (const ing of recipe.ingredients) {
    if (!ing.scalable) continue; // sans quantité (sel, « quelques feuilles »…) : non comptés
    if (/facultati/i.test(ing.text)) continue;
    const rule = RULES.find(([re]) => re.test(ing.name));
    if (rule && rule[1] === null) continue; // négligeable
    const opts = (rule && rule[2]) || {};
    const g = rule ? gramsFor(ing, opts) : null;
    if (!rule || g == null) { uncovered += ing.family === 'mass' ? ing.qty * ing.base : 100; missing.push(ing.text); continue; }
    const grams = g * (opts.edible || 1);
    covered += grams;
    const [kcal, p, c, f] = rule[1];
    total.kcal += kcal * grams / 100; total.protein += p * grams / 100; total.carbs += c * grams / 100; total.fat += f * grams / 100;
  }
  const coverage = covered + uncovered ? covered / (covered + uncovered) : 0;
  const s = recipe.servings || 2;
  if (coverage < 0.9) return { available: false, coverage: Math.round(coverage * 100), missing };
  return {
    available: true,
    estimate: true,
    coverage: Math.round(coverage * 100),
    perServing: {
      kcal: Math.round(total.kcal / s / 10) * 10,
      protein: Math.round(total.protein / s),
      carbs: Math.round(total.carbs / s),
      fat: Math.round(total.fat / s),
    },
    missing,
    method: "Estimation calculée à partir des quantités de la recette et de valeurs moyennes de composition (ordres de grandeur Ciqual / USDA). Les ingrédients sans quantité précise, facultatifs ou négligeables (sel, épices, herbes, eau) ne sont pas comptés. Les valeurs réelles varient selon les produits utilisés.",
  };
}

module.exports = { estimate };
