// Bibliothèque des mouvements animés (vue de profil, tournée vers la droite, sauf mention « front »).
// Coordonnées : sol à y = 204, chevilles debout à y = 198. Les cibles (ank*, hand*) sont résolues par cinématique inverse.

const STAND = { hip: [115, 118], t: 0, ankF: [118, 198], ankB: [113, 198], handF: [119, 117], handB: [113, 117] };
const P = o => ({ ...STAND, ...o });
const MAT = { type: 'mat', x: 15, w: 210 };

// Planche haute (bras tendus) : chevilles en (40,196), épaules au-dessus des mains
const PLANK_HI = { hip: [113, 161], t: 64, ankF: [40, 194], ankB: [42, 194], fF: 25, fB: 25, handF: [160, 192], handB: [156, 192], h: -5 };
const QUAD = { hip: [92, 150], t: 88, ankF: [50, 197], ankB: [54, 197], fF: -90, fB: -90, handF: [143, 199], handB: [139, 199], kn: 1, h: 5 };
const LYING = { hip: [118, 194], t: -92, h: 2, ankF: [150, 198], ankB: [146, 198], handF: [92, 197], handB: [96, 197], el: 1, fF: 90, fB: 90 };

export const MOVES = {
  squat: {
    focus: ['glutes', 'quads'],
    frames: [
      P({ hip: [112, 118], t: 4, ankF: [122, 198], ankB: [118, 198], handF: [164, 74], handB: [160, 76], label: 'Debout, pieds largeur de hanches' }),
      P({ hip: [90, 160], t: 42, ankF: [122, 198], ankB: [118, 198], handF: [176, 120], handB: [172, 122], label: 'Descends hanches en arrière, dos droit', hold: .35 }),
    ],
  },
  goblet: {
    focus: ['glutes', 'quads'],
    props: [{ type: 'dumbbell', at: 'haF', vertical: true, layer: 'front' }],
    frames: [
      P({ hip: [112, 118], t: 4, ankF: [122, 198], ankB: [118, 198], handF: [131, 88], handB: [129, 90], label: 'Haltère contre la poitrine' }),
      P({ hip: [90, 160], t: 38, ankF: [122, 198], ankB: [118, 198], handF: [146, 142], handB: [144, 144], label: 'Descends, coudes entre les genoux', hold: .35 }),
    ],
  },
  backsquat: {
    focus: ['glutes', 'quads'],
    props: [{ type: 'barbell', at: 'sh', layer: 'front' }],
    frames: [
      P({ hip: [112, 118], t: 4, ankF: [122, 198], ankB: [118, 198], handF: [104, 70], handB: [102, 70], el: 1, label: 'Barre sur les trapèzes, gainée' }),
      P({ hip: [88, 160], t: 40, ankF: [122, 198], ankB: [118, 198], handF: [114, 126], handB: [112, 126], el: 1, label: 'Descends sous contrôle', hold: .35 }),
    ],
  },
  sumo: {
    view: 'front', focus: ['glutes', 'adductors'],
    props: [{ type: 'kettlebell', at: 'haL', layer: 'front' }],
    frames: [
      { at: [120], lL: 22, kL: 22, lR: 22, kR: 22, aL: -17, eL: -17, aR: -17, eR: -17, label: 'Pieds écartés, pointes vers l’extérieur' },
      { at: [120], lL: 62, kL: 8, lR: 62, kR: 8, aL: -17, eL: -17, aR: -17, eR: -17, label: 'Descends genoux vers l’extérieur', hold: .35 },
    ],
  },
  lunge: {
    focus: ['glutes', 'quads'],
    frames: [
      P({ hip: [112, 122], t: 0, ankF: [150, 198], ankB: [78, 190], fB: 40, handF: [122, 124], handB: [118, 124], label: 'Grand pas, buste droit' }),
      P({ hip: [110, 154], t: 4, ankF: [150, 198], ankB: [78, 190], fB: 40, handF: [120, 156], handB: [116, 156], label: 'Descends, genou arrière vers le sol', hold: .35 }),
    ],
  },
  bulgarian: {
    focus: ['glutes', 'quads'],
    props: [{ type: 'bench', x: 20, y: 160, w: 62 }],
    frames: [
      P({ hip: [118, 120], t: 6, ankF: [156, 198], ankB: [70, 150], fB: -100, handF: [124, 120], handB: [120, 120], label: 'Pied arrière posé sur le banc' }),
      P({ hip: [114, 152], t: 14, ankF: [156, 198], ankB: [70, 150], fB: -100, handF: [124, 152], handB: [120, 152], label: 'Descends sur la jambe avant', hold: .3 }),
    ],
  },
  stepup: {
    focus: ['glutes', 'quads'],
    props: [{ type: 'box', x: 140, w: 56, h: 30 }],
    frames: [
      P({ hip: [118, 122], t: 12, ankF: [160, 168], ankB: [114, 198], handF: [124, 120], handB: [118, 120], label: 'Pied entier sur la marche' }),
      P({ hip: [156, 90], t: 2, ankF: [160, 168], ankB: [150, 156], kn: 1, handF: [160, 90], handB: [154, 90], label: 'Pousse dans le talon et monte', hold: .3 }),
    ],
  },
  rdl: {
    focus: ['hamstrings', 'glutes'],
    props: [{ type: 'dumbbell', at: 'haF', layer: 'front' }, { type: 'dumbbell', at: 'haB' }],
    frames: [
      P({ hip: [112, 118], ankF: [120, 198], ankB: [116, 198], handF: [119, 118], handB: [115, 118], label: 'Debout, genoux légèrement fléchis' }),
      P({ hip: [94, 124], t: 74, ankF: [120, 198], ankB: [116, 198], handF: [142, 162], handB: [138, 162], label: 'Pousse les hanches en arrière, dos plat', hold: .35 }),
    ],
  },
  deadlift: {
    focus: ['hamstrings', 'glutes', 'back'],
    props: [{ type: 'barbell', at: 'haF', r: 15, layer: 'front' }],
    frames: [
      P({ hip: [112, 118], ankF: [124, 198], ankB: [120, 198], handF: [126, 116], handB: [124, 116], label: 'Verrouille hanches et genoux' }),
      P({ hip: [90, 146], t: 64, ankF: [124, 198], ankB: [120, 198], handF: [134, 182], handB: [132, 182], label: 'Barre près des jambes, dos neutre', hold: .35 }),
    ],
  },
  kbswing: {
    focus: ['glutes', 'hamstrings'],
    props: [{ type: 'kettlebell', at: 'haF', layer: 'front' }],
    frames: [
      P({ hip: [96, 126], t: 64, ankF: [124, 198], ankB: [118, 198], handF: [114, 168], handB: [112, 168], label: 'Charnière de hanche', d: .55, hold: .05 }),
      P({ hip: [114, 118], t: -2, ankF: [124, 198], ankB: [118, 198], handF: [166, 72], handB: [164, 74], label: 'Claque les hanches vers l’avant', d: .55, hold: .1 }),
    ],
  },
  hipthrust: {
    focus: ['glutes'],
    props: [{ type: 'bench', x: 10, y: 150, w: 70 }, { type: 'barbell', at: 'hip', r: 14, layer: 'front' }],
    frames: [
      { hip: [98, 190], t: -34, h: 30, ankF: [150, 198], ankB: [146, 198], handF: [100, 184], handB: [98, 184], el: 1, label: 'Omoplates sur le banc' },
      { hip: [112, 152], t: -80, h: 60, ankF: [150, 198], ankB: [146, 198], handF: [112, 148], handB: [110, 148], el: 1, label: 'Pousse les hanches, serre les fessiers', hold: .5 },
    ],
  },
  bridge: {
    focus: ['glutes'],
    props: [MAT],
    frames: [
      { hip: [102, 192], t: -94, h: 4, ankF: [142, 198], ankB: [138, 198], handF: [98, 199], handB: [100, 199], el: 1, label: 'Allongée, pieds à plat' },
      { hip: [106, 162], t: -122, h: 32, ankF: [142, 198], ankB: [138, 198], handF: [108, 199], handB: [110, 199], el: 1, label: 'Monte le bassin, serre les fessiers', hold: .5 },
    ],
  },
  pushup: {
    focus: ['chest', 'triceps'],
    props: [MAT],
    frames: [
      { ...PLANK_HI, el: -1, label: 'Corps aligné, gainage serré' },
      { ...PLANK_HI, hip: [120, 181], t: 79, el: -1, label: 'Descends la poitrine vers le sol', hold: .3 },
    ],
  },
  pushupknees: {
    focus: ['chest', 'triceps'],
    props: [MAT],
    frames: [
      { hip: [114, 174], t: 58, ankF: [52, 172], ankB: [54, 172], kn: 1, fF: 160, fB: 160, handF: [160, 194], handB: [156, 194], el: -1, h: -5, label: 'Sur les genoux, dos droit' },
      { hip: [118, 186], t: 76, ankF: [52, 172], ankB: [54, 172], kn: 1, fF: 160, fB: 160, handF: [160, 194], handB: [156, 194], el: -1, h: -5, label: 'Fléchis les coudes', hold: .3 },
    ],
  },
  plank: {
    focus: ['core'],
    props: [MAT],
    frames: [
      { hip: [117, 179], t: 79, h: -6, ankF: [38, 194], ankB: [40, 194], fF: 25, fB: 25, handF: [190, 196], handB: [186, 196], el: -1, label: 'Coudes sous les épaules', d: 1.6 },
      { hip: [117, 177], t: 79, h: -6, ankF: [38, 194], ankB: [40, 194], fF: 25, fB: 25, handF: [190, 196], handB: [186, 196], el: -1, label: 'Respire, bassin aligné', d: 1.6 },
    ],
  },
  mountain: {
    focus: ['core'],
    props: [MAT],
    frames: [
      { ...PLANK_HI, ankF: [124, 184], kn: 1, el: 1, label: 'Genou vers la poitrine', d: .35, hold: .05 },
      { ...PLANK_HI, ankB: [124, 184], kn: 1, el: 1, label: 'Alterne rapidement', d: .35, hold: .05 },
    ],
  },
  crunch: {
    focus: ['core'],
    props: [MAT],
    frames: [
      { ...LYING, hip: [100, 194], ankF: [140, 198], ankB: [136, 198], handF: [74, 190], handB: [76, 190], label: 'Allongée, genoux fléchis' },
      { ...LYING, hip: [100, 194], t: -66, h: -8, ankF: [140, 198], ankB: [136, 198], handF: [78, 176], handB: [80, 176], label: 'Enroule le buste, expire', hold: .35 },
    ],
  },
  bicycle: {
    focus: ['core'],
    props: [MAT],
    frames: [
      { ...LYING, hip: [108, 194], t: -70, ankF: [150, 150], ankB: [196, 178], kn: -1, handF: [96, 170], handB: [92, 168], label: 'Coude vers genou opposé', d: .5 },
      { ...LYING, hip: [108, 194], t: -70, ankB: [150, 150], ankF: [196, 178], kn: -1, handF: [96, 170], handB: [92, 168], label: 'Change de côté', d: .5 },
    ],
  },
  legraise: {
    focus: ['core'],
    props: [MAT],
    frames: [
      { ...LYING, hip: [120, 194], handF: [112, 199], handB: [114, 199], ankF: [200, 195], ankB: [199, 195], kn: -1, label: 'Jambes tendues, bas du dos au sol' },
      { ...LYING, hip: [120, 194], handF: [112, 199], handB: [114, 199], ankF: [128, 114], ankB: [126, 114], kn: -1, label: 'Monte les jambes à la verticale', hold: .3 },
    ],
  },
  deadbug: {
    focus: ['core'],
    props: [MAT],
    frames: [
      { ...LYING, hip: [122, 194], ankF: [160, 154], ankB: [158, 154], kn: -1, handF: [72, 144], handB: [70, 144], label: 'Genoux à 90°, bras vers le plafond' },
      { ...LYING, hip: [122, 194], ankF: [200, 184], ankB: [158, 154], kn: -1, handF: [20, 186], handB: [70, 144], label: 'Allonge bras et jambe opposés', hold: .35 },
    ],
  },
  birddog: {
    focus: ['core', 'back'],
    props: [MAT],
    frames: [
      { ...QUAD, hip: [102, 150], ankF: [60, 197], ankB: [64, 197], handF: [153, 199], handB: [149, 199], label: 'À quatre pattes, dos plat' },
      { ...QUAD, hip: [102, 150], ankF: [60, 197], handF: [206, 144], handB: [149, 199], ankB: [22, 146], label: 'Allonge bras et jambe opposés', hold: .5 },
    ],
  },
  kickback: {
    focus: ['glutes'],
    props: [MAT],
    frames: [
      { ...QUAD, label: 'À quatre pattes, gainée' },
      { ...QUAD, ankB: [48, 112], kn: 1, fB: 180, label: 'Pousse le talon vers le plafond', hold: .4 },
    ],
  },
  cablekick: {
    focus: ['glutes'],
    props: [{ type: 'cable', at: 'anB', to: [214, 192] }, { type: 'tower', x: 210, y: 30 }],
    frames: [
      P({ hip: [118, 120], t: 22, ankF: [122, 198], ankB: [116, 194], handF: [190, 100], handB: [186, 100], label: 'Mains sur la machine, buste incliné' }),
      P({ hip: [118, 120], t: 26, ankF: [122, 198], ankB: [56, 168], kn: -1, handF: [190, 100], handB: [186, 100], label: 'Tends la jambe vers l’arrière', hold: .4 }),
    ],
  },
  abduction: {
    view: 'front', focus: ['abductors'],
    props: [{ type: 'loop', a: 'anL', b: 'anR' }],
    frames: [
      { at: [120], lL: 4, kL: 4, lR: 4, kR: 4, aL: 40, eL: -50, aR: 40, eR: -50, label: 'Élastique aux chevilles, gainée' },
      { at: [120], lL: 4, kL: 4, lR: 34, kR: 34, aL: 40, eL: -50, aR: 40, eR: -50, label: 'Écarte la jambe sur le côté', hold: .35 },
    ],
  },
  adduction: {
    view: 'front', focus: ['adductors'],
    props: [{ type: 'band', at: 'anR', to: [206, 199] }],
    frames: [
      { at: [120], lL: 4, kL: 4, lR: 28, kR: 28, aL: 40, eL: -50, aR: 40, eR: -50, label: 'Jambe ouverte, buste stable' },
      { at: [120], lL: 4, kL: 4, lR: -8, kR: -8, aL: 40, eL: -50, aR: 40, eR: -50, label: 'Ramène la jambe vers l’intérieur', hold: .35 },
    ],
  },
  calfraise: {
    focus: ['calves'],
    frames: [
      P({ label: 'Debout, poids sur l’avant du pied' }),
      P({ hip: [117, 108], ankF: [120, 188], ankB: [115, 188], fF: 48, fB: 48, handF: [121, 107], handB: [115, 107], label: 'Monte sur la pointe des pieds', hold: .4 }),
    ],
  },
  jumpingjack: {
    view: 'front', focus: ['core'],
    frames: [
      { at: [120], lL: 3, kL: 3, lR: 3, kR: 3, aL: 8, eL: 8, aR: 8, eR: 8, label: 'Pieds joints', d: .4, hold: .02 },
      { at: [120], lL: 20, kL: 20, lR: 20, kR: 20, aL: 165, eL: 172, aR: 165, eR: 172, label: 'Saute en écartant bras et jambes', d: .4, hold: .02 },
    ],
  },
  highknees: {
    focus: ['quads', 'core'],
    frames: [
      P({ hip: [115, 114], ankF: [140, 160], ankB: [113, 196], handF: [100, 96], handB: [142, 84], label: 'Monte les genoux', d: .3, hold: .02 }),
      P({ hip: [115, 114], ankB: [140, 160], ankF: [113, 196], handB: [100, 96], handF: [142, 84], label: 'Rythme rapide, sur l’avant du pied', d: .3, hold: .02 }),
    ],
  },
  squatjump: {
    focus: ['glutes', 'quads'],
    frames: [
      P({ hip: [92, 158], t: 40, ankF: [122, 198], ankB: [118, 198], handF: [86, 142], handB: [84, 142], label: 'Squat, bras en arrière', d: .45, hold: .1 }),
      P({ hip: [114, 108], t: 0, ankF: [118, 189], ankB: [114, 189], fF: 55, fB: 55, handF: [122, 13], handB: [118, 13], label: 'Saute en poussant fort', d: .45, hold: .05 }),
    ],
  },
  burpee: {
    focus: ['quads', 'chest', 'core'],
    frames: [
      P({ hip: [118, 118], ankF: [122, 198], ankB: [118, 198], handF: [124, 18], handB: [120, 18], label: 'Debout, bras en haut', d: .45, hold: .05 }),
      P({ hip: [104, 166], t: 58, ankF: [128, 198], ankB: [124, 198], handF: [160, 194], handB: [156, 194], el: 1, label: 'Mains au sol', d: .45, hold: .05 }),
      { ...PLANK_HI, el: 1, label: 'Saute en planche', d: .45, hold: .1 },
      P({ hip: [104, 166], t: 58, ankF: [128, 198], ankB: [124, 198], handF: [160, 194], handB: [156, 194], el: 1, label: 'Ramène les pieds', d: .45, hold: .05 }),
    ],
  },
  row: {
    focus: ['back', 'biceps'],
    props: [{ type: 'dumbbell', at: 'haF', layer: 'front' }, { type: 'dumbbell', at: 'haB' }],
    frames: [
      P({ hip: [100, 128], t: 68, ankF: [120, 198], ankB: [114, 198], handF: [152, 164], handB: [148, 164], label: 'Buste incliné, dos plat' }),
      P({ hip: [100, 128], t: 68, ankF: [120, 198], ankB: [114, 198], handF: [130, 136], handB: [126, 136], el: 1, label: 'Tire les coudes vers les hanches', hold: .35 }),
    ],
  },
  seatedrow: {
    focus: ['back', 'biceps'],
    props: [{ type: 'cable', at: 'haF', to: [214, 168] }, { type: 'footplate', at: 'anF', rot: -10 }, { type: 'sled', x: 60, y: 182, w: 70 }],
    frames: [
      { hip: [92, 176], t: 14, ankF: [166, 172], ankB: [162, 172], kn: 1, handF: [154, 128], handB: [150, 128], label: 'Bras tendus, dos droit' },
      { hip: [92, 176], t: -4, ankF: [166, 172], ankB: [162, 172], kn: 1, handF: [110, 140], handB: [106, 140], el: 1, label: 'Tire vers le nombril, serre les omoplates', hold: .35 },
    ],
  },
  pulldown: {
    focus: ['back', 'biceps'],
    props: [{ type: 'cable', at: 'haF', to: [112, 6] }, { type: 'bar', at: 'haF', layer: 'front' }, { type: 'chair', x: 86, y: 162, w: 52 }],
    frames: [
      { hip: [110, 158], t: -8, ankF: [152, 198], ankB: [148, 198], kn: 1, handF: [108, 58], handB: [104, 58], label: 'Bras tendus, poitrine sortie' },
      { hip: [110, 158], t: -14, ankF: [152, 198], ankB: [148, 198], kn: 1, handF: [114, 102], handB: [110, 102], el: 1, label: 'Tire la barre vers le haut de la poitrine', hold: .35 },
    ],
  },
  press: {
    focus: ['shoulders', 'triceps'],
    props: [{ type: 'dumbbell', at: 'haF', layer: 'front' }, { type: 'dumbbell', at: 'haB' }],
    frames: [
      P({ handF: [124, 66], handB: [120, 66], el: -1, label: 'Haltères à hauteur d’épaules' }),
      P({ handF: [120, 16], handB: [116, 16], label: 'Pousse au-dessus de la tête', hold: .3 }),
    ],
  },
  latraise: {
    view: 'front', focus: ['shoulders'],
    props: [{ type: 'dumbbell', at: 'haL', layer: 'front' }, { type: 'dumbbell', at: 'haR', layer: 'front' }],
    frames: [
      { at: [120], aL: 8, eL: 10, aR: 8, eR: 10, label: 'Bras le long du corps' },
      { at: [120], aL: 84, eL: 88, aR: 84, eR: 88, label: 'Monte jusqu’à hauteur d’épaules', hold: .35 },
    ],
  },
  frontraise: {
    focus: ['shoulders'],
    props: [{ type: 'dumbbell', at: 'haF', layer: 'front' }],
    frames: [
      P({ sF: 8, eF: 10, handF: null, label: 'Bras devant les cuisses' }),
      P({ sF: 88, eF: 90, handF: null, label: 'Monte bras tendu à l’horizontale', hold: .35 }),
    ],
  },
  bench: {
    focus: ['chest', 'triceps'],
    props: [{ type: 'bench', x: 30, y: 160, w: 120 }, { type: 'barbell', at: 'haF', r: 14, layer: 'front' }],
    frames: [
      { hip: [120, 152], t: -90, h: 0, ankF: [162, 198], ankB: [158, 198], handF: [72, 100], handB: [70, 100], label: 'Bras tendus au-dessus des épaules' },
      { hip: [120, 152], t: -90, h: 0, ankF: [162, 198], ankB: [158, 198], handF: [78, 138], handB: [76, 138], el: 1, label: 'Descends vers la poitrine', hold: .3 },
    ],
  },
  incline: {
    focus: ['chest', 'shoulders'],
    props: [{ type: 'sled', x: 60, y: 170, w: 70, rot: -40 }, { type: 'dumbbell', at: 'haF', layer: 'front' }, { type: 'dumbbell', at: 'haB' }],
    frames: [
      { hip: [104, 162], t: -42, h: 10, ankF: [158, 198], ankB: [154, 198], handF: [94, 64], handB: [92, 64], label: 'Banc incliné, bras tendus' },
      { hip: [104, 162], t: -42, h: 10, ankF: [158, 198], ankB: [154, 198], handF: [92, 104], handB: [90, 104], el: 1, label: 'Descends sous contrôle', hold: .3 },
    ],
  },
  chestpress: {
    focus: ['chest', 'triceps'],
    props: [{ type: 'chair', x: 74, y: 162, w: 50, back: true, backLeft: true }, { type: 'bar', at: 'haF', layer: 'front' }],
    frames: [
      { hip: [100, 156], t: -6, ankF: [146, 198], ankB: [142, 198], handF: [118, 112], handB: [114, 112], el: 1, label: 'Poignées à hauteur de poitrine' },
      { hip: [100, 156], t: -6, ankF: [146, 198], ankB: [142, 198], handF: [146, 110], handB: [142, 110], label: 'Pousse vers l’avant', hold: .3 },
    ],
  },
  curl: {
    focus: ['biceps'],
    props: [{ type: 'dumbbell', at: 'haF', layer: 'front' }, { type: 'dumbbell', at: 'haB' }],
    frames: [
      P({ label: 'Coudes collés au corps' }),
      P({ handF: [124, 72], handB: [120, 72], label: 'Monte en contractant le biceps', hold: .3 }),
    ],
  },
  overheadext: {
    focus: ['triceps'],
    props: [{ type: 'dumbbell', at: 'haF', vertical: true, dy: 9, layer: 'front' }],
    frames: [
      P({ handF: null, handB: null, sF: 172, eF: -18, sB: 170, eB: -20, label: 'Coudes vers le plafond' }),
      P({ handF: null, handB: null, sF: 172, eF: -186, sB: 170, eB: -188, label: 'Tends les bras', hold: .3 }),
    ],
  },
  pushdown: {
    focus: ['triceps'],
    props: [{ type: 'cable', at: 'haF', to: [150, 10] }, { type: 'tower', x: 150, y: 10 }],
    frames: [
      P({ t: 8, handF: [138, 92], handB: [134, 92], label: 'Coudes fixes le long du corps' }),
      P({ t: 8, handF: [128, 136], handB: [124, 136], label: 'Pousse jusqu’à bras tendus', hold: .3 }),
    ],
  },
  dips: {
    focus: ['triceps'],
    props: [{ type: 'bench', x: 30, y: 160, w: 70 }],
    frames: [
      { hip: [110, 168], t: -4, ankF: [186, 196], ankB: [182, 196], kn: 1, handF: [94, 160], handB: [92, 160], el: 1, label: 'Mains sur le banc, bras tendus' },
      { hip: [108, 194], t: -6, ankF: [186, 196], ankB: [182, 196], kn: 1, handF: [94, 160], handB: [92, 160], el: 1, label: 'Fléchis les coudes vers l’arrière', hold: .3 },
    ],
  },
  legpress: {
    focus: ['quads', 'glutes'],
    props: [{ type: 'sled', x: 44, y: 182, w: 70, rot: -38 }, { type: 'footplate', at: 'anF', rot: -50 }],
    frames: [
      { hip: [84, 162], t: -52, h: 10, ankF: [166, 108], ankB: [162, 108], kn: -1, handF: [96, 166], handB: [94, 166], label: 'Jambes presque tendues' },
      { hip: [84, 162], t: -52, h: 10, ankF: [130, 132], ankB: [126, 132], kn: -1, handF: [96, 166], handB: [94, 166], label: 'Fléchis les genoux sous contrôle', hold: .3 },
    ],
  },
  legext: {
    focus: ['quads'],
    props: [{ type: 'chair', x: 90, y: 156, w: 54, back: true, backLeft: true }, { type: 'pad', at: 'anF', layer: 'front' }],
    frames: [
      { hip: [104, 150], t: -6, hF: 88, kF: 2, hB: 88, kB: 2, handF: [130, 152], handB: [128, 152], label: 'Assise, dos contre le dossier' },
      { hip: [104, 150], t: -6, hF: 88, kF: 86, hB: 88, kB: 86, handF: [130, 152], handB: [128, 152], label: 'Tends les jambes', hold: .4 },
    ],
  },
  legcurl: {
    focus: ['hamstrings'],
    props: [{ type: 'bench', x: 40, y: 160, w: 120 }, { type: 'pad', at: 'anF', layer: 'front' }],
    frames: [
      { hip: [112, 152], t: -90, h: -10, hF: 90, kF: 92, hB: 90, kB: 92, handF: [52, 162], handB: [50, 162], label: 'Allongée sur le ventre' },
      { hip: [112, 152], t: -90, h: -10, hF: 90, kF: 172, hB: 90, kB: 172, handF: [52, 162], handB: [50, 162], label: 'Ramène les talons vers les fessiers', hold: .35 },
    ],
  },
  seatedcalf: {
    focus: ['calves'],
    props: [{ type: 'chair', x: 70, y: 152, w: 48 }, { type: 'dumbbell', at: 'knF', layer: 'front' }],
    frames: [
      { hip: [96, 146], t: 0, ankF: [138, 198], ankB: [134, 198], handF: [136, 150], handB: [132, 150], label: 'Assise, charge sur les genoux' },
      { hip: [96, 146], t: 0, ankF: [138, 188], ankB: [134, 188], fF: 50, fB: 50, handF: [136, 140], handB: [132, 140], label: 'Monte les talons', hold: .4 },
    ],
  },
  bike: {
    focus: ['quads'],
    props: [{ type: 'bike', x: 80 }],
    frames: [
      { hip: [104, 114], t: 34, ankF: [129, 156], ankB: [99, 156], handF: [154, 120], handB: [150, 120], d: .22, hold: 0, label: 'Pédale à rythme régulier' },
      { hip: [104, 114], t: 34, ankF: [114, 171], ankB: [114, 141], handF: [154, 120], handB: [150, 120], d: .22, hold: 0, label: 'Pédale à rythme régulier' },
      { hip: [104, 114], t: 34, ankF: [99, 156], ankB: [129, 156], handF: [154, 120], handB: [150, 120], d: .22, hold: 0, label: 'Pédale à rythme régulier' },
      { hip: [104, 114], t: 34, ankF: [114, 141], ankB: [114, 171], handF: [154, 120], handB: [150, 120], d: .22, hold: 0, label: 'Pédale à rythme régulier' },
    ],
  },
  rower: {
    focus: ['back', 'quads'],
    props: [{ type: 'rower', x: 10 }, { type: 'seat', at: 'hip' }, { type: 'cable', at: 'haF', to: [200, 176] }],
    frames: [
      { hip: [112, 178], t: 30, ankF: [176, 178], ankB: [172, 178], kn: 1, handF: [178, 154], handB: [174, 154], label: 'Attaque : genoux pliés, bras tendus', d: .6, hold: .05 },
      { hip: [80, 178], t: -22, ankF: [176, 178], ankB: [172, 178], kn: 1, handF: [92, 140], handB: [88, 140], el: 1, label: 'Jambes, buste, puis bras', d: .6, hold: .1 },
    ],
  },
  treadmill: {
    focus: ['quads', 'calves'],
    props: [{ type: 'tread' }],
    frames: [
      P({ hip: [115, 112], ankF: [142, 192], ankB: [94, 190], fB: 60, handF: [102, 108], handB: [130, 104], d: .45, hold: 0, label: 'Marche dynamique, buste droit' }),
      P({ hip: [115, 110], ankB: [142, 192], ankF: [94, 190], fF: 60, handB: [102, 108], handF: [130, 104], d: .45, hold: 0, label: 'Marche dynamique, buste droit' }),
    ],
  },
  stepper: {
    focus: ['glutes', 'quads'],
    props: [{ type: 'stepper' }],
    frames: [
      P({ hip: [114, 106], t: 8, ankF: [124, 168], ankB: [116, 186], handF: [160, 104], handB: [156, 104], d: .45, hold: 0, label: 'Pousse avec toute la plante du pied' }),
      P({ hip: [114, 106], t: 8, ankB: [124, 168], ankF: [116, 186], handF: [160, 104], handB: [156, 104], d: .45, hold: 0, label: 'Pousse avec toute la plante du pied' }),
    ],
  },
  hamstretch: {
    focus: ['hamstrings'],
    props: [MAT],
    frames: [
      { hip: [78, 190], t: 12, ankF: [158, 194], ankB: [156, 194], fF: 170, fB: 170, handF: [110, 186], handB: [106, 186], label: 'Assise, jambes tendues', d: 1.4 },
      { hip: [78, 190], t: 62, h: 10, ankF: [158, 194], ankB: [156, 194], fF: 170, fB: 170, handF: [146, 186], handB: [142, 186], label: 'Penche-toi en gardant le dos long', hold: 1.4, d: 1.4 },
    ],
  },
  quadstretch: {
    focus: ['quads'],
    frames: [
      P({ ankF: [101, 123], kn: 1, fF: -150, handF: [100, 123], label: 'Attrape la cheville', d: 1.2 }),
      P({ ankF: [100, 122], kn: 1, fF: -150, handF: [99, 122], label: 'Genoux serrés, bassin neutre', hold: 1.2, d: 1.2 }),
    ],
  },
  childpose: {
    focus: ['back'],
    props: [MAT],
    frames: [
      { hip: [66, 176], t: 92, h: 10, ankF: [60, 197], ankB: [62, 197], kn: 1, fF: -95, fB: -95, handF: [164, 196], handB: [160, 196], label: 'Fesses vers les talons', d: 1.5 },
      { hip: [62, 180], t: 96, h: 10, ankF: [60, 197], ankB: [62, 197], kn: 1, fF: -95, fB: -95, handF: [162, 197], handB: [158, 197], label: 'Respire lentement', d: 1.5, hold: 1 },
    ],
  },
  catcow: {
    focus: ['back'],
    props: [MAT],
    frames: [
      { ...QUAD, t: 82, h: 30, label: 'Vache : creuse, regard devant', d: 1.1, hold: .4 },
      { ...QUAD, hip: [92, 146], t: 96, h: -40, label: 'Chat : arrondis, menton rentré', d: 1.1, hold: .4 },
    ],
  },
  hipflexor: {
    focus: ['quads'],
    props: [MAT],
    frames: [
      { hip: [104, 150], t: 0, ankF: [156, 198], ankB: [50, 196], kn: 1, knB: 1, fB: -90, handF: [112, 150], handB: [108, 150], label: 'Genou arrière au sol', d: 1.3 },
      { hip: [116, 156], t: -4, ankF: [156, 198], ankB: [50, 196], kn: 1, knB: 1, fB: -90, handF: [124, 156], handB: [120, 156], label: 'Avance le bassin doucement', d: 1.3, hold: 1 },
    ],
  },
  cobra: {
    focus: ['back', 'core'],
    props: [MAT],
    frames: [
      { hip: [104, 194], t: 90, h: 8, hF: -90, kF: -90, hB: -90, kB: -90, fF: -90, fB: -90, handF: [146, 201], handB: [142, 201], el: -1, label: 'À plat ventre, mains sous les épaules', d: 1.2 },
      { hip: [96, 194], t: 62, h: -14, hF: -90, kF: -90, hB: -90, kB: -90, fF: -90, fB: -90, handF: [150, 201], handB: [146, 201], el: -1, label: 'Ouvre la poitrine, épaules basses', d: 1.2, hold: 1 },
    ],
  },
  superman: {
    focus: ['back', 'glutes'],
    props: [MAT],
    frames: [
      { hip: [104, 194], t: 90, h: 8, hF: -90, kF: -90, hB: -90, kB: -90, fF: -90, fB: -90, sF: 92, eF: 92, sB: 92, eB: 92, label: 'À plat ventre, bras devant' },
      { hip: [104, 194], t: 80, h: 4, hF: -100, kF: -100, hB: -100, kB: -100, fF: -100, fB: -100, sF: 104, eF: 104, sB: 104, eB: 104, label: 'Décolle bras et jambes', hold: .5 },
    ],
  },
  twist: {
    focus: ['core'],
    props: [MAT],
    frames: [
      { hip: [104, 192], t: -30, h: 10, ankF: [156, 176], ankB: [152, 176], kn: -1, handF: [150, 150], handB: [148, 152], label: 'Buste incliné, pieds légers', d: .6 },
      { hip: [104, 192], t: -30, h: 10, ankF: [156, 176], ankB: [152, 176], kn: -1, handF: [120, 164], handB: [118, 166], label: 'Tourne le buste d’un côté puis de l’autre', d: .6 },
    ],
  },
  armcircles: {
    focus: ['shoulders'],
    frames: [
      P({ handF: null, handB: null, sF: 90, eF: 90, sB: 90, eB: 90, d: .5, hold: 0, label: 'Petits cercles avec les bras' }),
      P({ handF: null, handB: null, sF: 150, eF: 150, sB: 150, eB: 150, d: .5, hold: 0, label: 'Petits cercles avec les bras' }),
      P({ handF: null, handB: null, sF: 120, eF: 120, sB: 120, eB: 120, d: .5, hold: 0, label: 'Épaules basses, mouvement ample' }),
      P({ handF: null, handB: null, sF: 60, eF: 60, sB: 60, eB: 60, d: .5, hold: 0, label: 'Épaules basses, mouvement ample' }),
    ],
  },
  wallsit: {
    focus: ['quads'],
    props: [{ type: 'box', x: 40, w: 20, h: 190 }],
    frames: [
      { hip: [72, 158], t: 0, ankF: [112, 198], ankB: [108, 198], handF: [104, 152], handB: [100, 152], label: 'Dos contre le mur, genoux à 90°', d: 1.5 },
      { hip: [72, 157], t: 0, ankF: [112, 198], ankB: [108, 198], handF: [104, 151], handB: [100, 151], label: 'Tiens la position, respire', d: 1.5 },
    ],
  },
};

export const MOVE_KEYS = Object.keys(MOVES);
