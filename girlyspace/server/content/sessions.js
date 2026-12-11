'use strict';
// Séances MOVE : 14 à la maison, 15 en salle. Aucune charge universelle n'est imposée :
// la charge se choisit pour finir chaque série avec 1 à 3 répétitions « en réserve ».
const { BY_ID } = require('./exercises');

const WARM_HOME = { text: '5 minutes : marche sur place, cercles de bras, rotations de hanches, puis 1 série légère du premier exercice.', items: [['cercles-bras', '30 s'], ['chat-vache', '8 respirations']] };
const WARM_GYM = { text: '5 à 8 minutes de cardio léger (vélo ou tapis), mobilisation des articulations, puis 1 à 2 séries d\'approche à charge légère.', items: [['velo', '5 min'], ['cercles-bras', '30 s']] };
const MOB_LOWER = [['fente-flechisseurs', '30 s / côté'], ['chat-vache', '6 respirations']];
const MOB_UPPER = [['cercles-bras', '30 s'], ['chat-vache', '6 respirations']];
const COOL = { text: '3 à 5 minutes de marche lente et de respiration profonde pour faire redescendre le rythme cardiaque.' };
const STRETCH_LOWER = [['etirement-ischios', '30 s'], ['etirement-quadriceps', '30 s / jambe'], ['posture-enfant', '45 s']];
const STRETCH_UPPER = [['posture-enfant', '45 s'], ['cobra', '20 s'], ['chat-vache', '6 respirations']];
const STRETCH_FULL = [['etirement-ischios', '30 s'], ['fente-flechisseurs', '30 s / côté'], ['posture-enfant', '45 s']];

const X = (id, sets, reps, rest, note) => ({ id, sets, reps, rest, note });

const S = (o) => o;

const HOME = [
  S({ id: 'home-full-body-debutante', name: 'Full Body débutante', level: 'debutante', group: 'Corps entier', duration: 30,
    goal: 'Découvrir les mouvements de base et renforcer tout le corps en douceur.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('squat-poids-du-corps', 3, '12', 60), X('pompes-genoux', 3, '8 à 10', 60), X('pont-fessier', 3, '12', 45), X('bird-dog', 2, '8 / côté', 45), X('planche', 2, '20 s', 45)] }),
  S({ id: 'home-full-body-intermediaire', name: 'Full Body intermédiaire', level: 'intermediaire', group: 'Corps entier', duration: 40,
    goal: 'Progresser en force et en endurance avec des haltères.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('goblet-squat', 3, '12', 75), X('rowing-haltere', 3, '10 à 12', 75), X('fente-avant', 3, '10 / jambe', 60), X('pompes', 3, '8 à 10', 75), X('souleve-roumain', 3, '12', 75), X('dead-bug', 3, '8 / côté', 45)] }),
  S({ id: 'home-full-body-avancee', name: 'Full Body avancée', level: 'avancee', group: 'Corps entier', duration: 45,
    goal: 'Travail complet et intense pour les pratiquantes régulières.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('fente-bulgare', 4, '10 / jambe', 75), X('pompes', 4, '10 à 12', 75), X('souleve-roumain', 4, '10', 75), X('developpe-militaire', 3, '10', 75), X('squat-saute', 3, '10', 60), X('releve-jambes', 3, '12', 45)] }),
  S({ id: 'home-glutes-focus', name: 'Glutes Focus', level: 'intermediaire', group: 'Fessiers', duration: 35,
    goal: 'Cibler les fessiers sous tous les angles.',
    mobility: MOB_LOWER, stretches: STRETCH_LOWER,
    exercises: [X('pont-fessier', 4, '15', 45, 'Pause 1 s en haut'), X('squat-sumo', 3, '12', 60), X('kickback-quadrupedie', 3, '15 / jambe', 45), X('abduction-elastique', 3, '15 / côté', 45), X('step-up', 3, '10 / jambe', 60)] }),
  S({ id: 'home-legs-focus', name: 'Legs Focus', level: 'intermediaire', group: 'Jambes', duration: 35,
    goal: 'Renforcer quadriceps, ischios et mollets.',
    mobility: MOB_LOWER, stretches: STRETCH_LOWER,
    exercises: [X('goblet-squat', 4, '12', 75), X('fente-avant', 3, '10 / jambe', 60), X('souleve-roumain', 3, '12', 75), X('chaise-murale', 3, '30 à 45 s', 45), X('mollets-debout', 3, '20', 30)] }),
  S({ id: 'home-glutes-legs', name: 'Glutes & Legs', level: 'intermediaire', group: 'Fessiers et jambes', duration: 40,
    goal: 'Séance bas du corps complète, fessiers et cuisses.',
    mobility: MOB_LOWER, stretches: STRETCH_LOWER,
    exercises: [X('fente-bulgare', 3, '10 / jambe', 75), X('pont-fessier', 3, '15', 45), X('goblet-squat', 3, '12', 75), X('souleve-roumain', 3, '12', 75), X('abduction-elastique', 3, '15 / côté', 45)] }),
  S({ id: 'home-upper-body', name: 'Upper Body', level: 'intermediaire', group: 'Haut du corps', duration: 35,
    goal: 'Renforcer dos, épaules, poitrine et bras.',
    mobility: MOB_UPPER, stretches: STRETCH_UPPER,
    exercises: [X('pompes-genoux', 3, '10 à 12', 60), X('rowing-haltere', 3, '12', 60), X('developpe-militaire', 3, '10', 60), X('elevations-laterales', 3, '12 à 15', 45), X('curl-biceps', 3, '12', 45), X('extension-triceps', 3, '12', 45)] }),
  S({ id: 'home-abs-core', name: 'Abs & Core', level: 'debutante', group: 'Abdos / gainage', duration: 25,
    goal: 'Renforcer la sangle abdominale et la stabilité du tronc.',
    mobility: [['chat-vache', '8 respirations']], stretches: [['cobra', '20 s'], ['posture-enfant', '45 s']],
    exercises: [X('dead-bug', 3, '8 / côté', 40), X('crunch', 3, '15', 40), X('planche', 3, '30 s', 40), X('releve-jambes', 3, '10', 40), X('bird-dog', 2, '8 / côté', 40)] }),
  S({ id: 'home-waist-core', name: 'Waist & Core', level: 'intermediaire', group: 'Abdos / obliques', duration: 25,
    goal: 'Travailler les obliques et la ceinture abdominale. Le travail localisé renforce les muscles mais ne fait pas perdre de graisse à un endroit précis.',
    mobility: [['chat-vache', '8 respirations']], stretches: [['cobra', '20 s'], ['posture-enfant', '45 s']],
    exercises: [X('crunch-velo', 3, '20', 40), X('russian-twist', 3, '20', 40), X('planche', 3, '30 à 40 s', 40), X('mountain-climbers', 3, '30 s', 45), X('dead-bug', 2, '8 / côté', 40)] }),
  S({ id: 'home-cardio', name: 'Cardio à domicile', level: 'intermediaire', group: 'Cardio', duration: 25,
    goal: 'Faire monter le cardio sans matériel, en circuit.',
    format: 'Circuit : enchaîne les exercices, puis récupère 90 s entre les tours.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('jumping-jacks', 4, '30 s', 15), X('montees-genoux', 4, '30 s', 15), X('squat-poids-du-corps', 4, '15', 15), X('mountain-climbers', 4, '30 s', 15), X('burpees', 4, '8', 90)] }),
  S({ id: 'home-low-impact', name: 'Low Impact', level: 'debutante', group: 'Corps entier sans saut', duration: 30,
    goal: 'Bouger et renforcer tout le corps sans sauts, en préservant les articulations.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('squat-poids-du-corps', 3, '12', 45), X('pont-fessier', 3, '15', 45), X('pompes-genoux', 3, '8', 45), X('abduction-elastique', 3, '12 / côté', 30), X('dead-bug', 3, '8 / côté', 30), X('mollets-debout', 3, '15', 30)] }),
  S({ id: 'home-full-body-express', name: 'Full Body Express', level: 'intermediaire', group: 'Corps entier', duration: 20,
    goal: 'Une séance courte et efficace quand le temps manque.',
    mobility: [['cercles-bras', '30 s']], stretches: [['etirement-ischios', '30 s'], ['posture-enfant', '30 s']],
    exercises: [X('goblet-squat', 3, '12', 45), X('pompes', 3, '8', 45), X('rowing-haltere', 3, '12', 45), X('planche', 3, '30 s', 30)] }),
  S({ id: 'home-stretching-mobility', name: 'Stretching & Mobility', level: 'debutante', group: 'Mobilité', duration: 20,
    goal: 'Gagner en souplesse et relâcher les tensions.',
    noWarmup: true, mobility: [], stretches: [],
    exercises: [X('chat-vache', 2, '8 respirations', 15), X('fente-flechisseurs', 2, '30 s / côté', 15), X('etirement-ischios', 2, '30 s', 15), X('etirement-quadriceps', 2, '30 s / jambe', 15), X('cobra', 2, '20 s', 15), X('posture-enfant', 2, '45 s', 15)] }),
  S({ id: 'home-active-recovery', name: 'Active Recovery', level: 'debutante', group: 'Récupération', duration: 20,
    goal: 'Une séance douce pour récupérer entre deux entraînements.',
    noWarmup: true, mobility: [], stretches: [['posture-enfant', '45 s']],
    exercises: [X('cercles-bras', 2, '30 s', 15), X('chat-vache', 2, '8 respirations', 15), X('pont-fessier', 2, '10', 30, 'Rythme lent'), X('bird-dog', 2, '6 / côté', 30), X('etirement-ischios', 2, '30 s', 15)] }),
];

const GYM = [
  S({ id: 'gym-full-body-debutante', name: 'Full Body débutante', level: 'debutante', group: 'Corps entier', duration: 45,
    goal: 'Découvrir les machines et les mouvements de base en salle.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('presse-cuisses', 3, '12', 90), X('tirage-vertical', 3, '12', 75), X('chest-press', 3, '12', 75), X('leg-curl', 3, '12', 60), X('planche', 3, '20 à 30 s', 45)] }),
  S({ id: 'gym-full-body-intermediaire', name: 'Full Body intermédiaire', level: 'intermediaire', group: 'Corps entier', duration: 55,
    goal: 'Développer la force sur les mouvements principaux.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('goblet-squat', 4, '10', 90), X('tirage-horizontal', 3, '10 à 12', 75), X('developpe-incline', 3, '10', 75), X('souleve-roumain', 3, '10', 90), X('elevations-laterales', 3, '12 à 15', 45), X('releve-jambes', 3, '12', 45)] }),
  S({ id: 'gym-full-body-avancee', name: 'Full Body avancée', level: 'avancee', group: 'Corps entier', duration: 60,
    goal: 'Séance complète et exigeante sur les mouvements polyarticulaires.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('squat-barre', 4, '6 à 8', 120), X('developpe-couche', 4, '6 à 8', 120), X('souleve-de-terre', 3, '5 à 6', 150), X('tirage-vertical', 3, '8 à 10', 90), X('developpe-militaire', 3, '8 à 10', 90), X('planche', 3, '40 s', 45)] }),
  S({ id: 'gym-glutes-focus', name: 'Glutes Focus', level: 'intermediaire', group: 'Fessiers', duration: 50,
    goal: 'Prioriser les fessiers avec des charges progressives.',
    mobility: MOB_LOWER, stretches: STRETCH_LOWER,
    exercises: [X('hip-thrust', 4, '8 à 12', 90, 'Pause 1 s en haut'), X('fente-bulgare', 3, '10 / jambe', 75), X('kickback-poulie', 3, '12 / jambe', 45), X('squat-sumo', 3, '12', 75), X('abduction-elastique', 3, '15 / côté', 45)] }),
  S({ id: 'gym-legs-focus', name: 'Legs Focus', level: 'intermediaire', group: 'Jambes', duration: 50,
    goal: 'Travail complet des cuisses et des mollets.',
    mobility: MOB_LOWER, stretches: STRETCH_LOWER,
    exercises: [X('presse-cuisses', 4, '10 à 12', 90), X('leg-extension', 3, '12', 60), X('leg-curl', 3, '12', 60), X('fente-avant', 3, '10 / jambe', 75), X('mollets-assis', 3, '15', 45)] }),
  S({ id: 'gym-glutes-hamstrings', name: 'Glutes & Hamstrings', level: 'intermediaire', group: 'Fessiers et ischios', duration: 50,
    goal: 'Renforcer la chaîne postérieure.',
    mobility: MOB_LOWER, stretches: STRETCH_LOWER,
    exercises: [X('souleve-roumain', 4, '10', 90), X('hip-thrust', 4, '10', 90), X('leg-curl', 3, '12', 60), X('kickback-poulie', 3, '12 / jambe', 45), X('kettlebell-swing', 3, '15', 60)] }),
  S({ id: 'gym-quadriceps-focus', name: 'Quadriceps Focus', level: 'intermediaire', group: 'Quadriceps', duration: 45,
    goal: 'Cibler l\'avant des cuisses.',
    mobility: MOB_LOWER, stretches: STRETCH_LOWER,
    exercises: [X('goblet-squat', 4, '10', 90), X('presse-cuisses', 3, '12', 90), X('leg-extension', 3, '12 à 15', 60), X('fente-bulgare', 3, '8 / jambe', 75), X('chaise-murale', 2, '45 s', 45)] }),
  S({ id: 'gym-upper-body', name: 'Upper Body', level: 'intermediaire', group: 'Haut du corps', duration: 50,
    goal: 'Équilibrer le haut du corps : tirage, poussée, épaules et bras.',
    mobility: MOB_UPPER, stretches: STRETCH_UPPER,
    exercises: [X('tirage-vertical', 3, '10 à 12', 75), X('chest-press', 3, '10 à 12', 75), X('tirage-horizontal', 3, '10 à 12', 75), X('developpe-militaire', 3, '10', 75), X('curl-biceps', 2, '12', 45), X('extension-poulie', 2, '12', 45)] }),
  S({ id: 'gym-back-biceps', name: 'Back & Biceps', level: 'intermediaire', group: 'Dos et biceps', duration: 45,
    goal: 'Renforcer le dos et les biceps pour une meilleure posture.',
    mobility: MOB_UPPER, stretches: STRETCH_UPPER,
    exercises: [X('tirage-vertical', 4, '10', 75), X('tirage-horizontal', 3, '10 à 12', 75), X('rowing-haltere', 3, '10', 75), X('superman', 2, '12', 45), X('curl-biceps', 3, '12', 45)] }),
  S({ id: 'gym-chest-shoulders-triceps', name: 'Chest, Shoulders & Triceps', level: 'intermediaire', group: 'Pectoraux, épaules, triceps', duration: 45,
    goal: 'Travailler les muscles de poussée du haut du corps.',
    mobility: MOB_UPPER, stretches: STRETCH_UPPER,
    exercises: [X('developpe-incline', 4, '8 à 10', 90), X('chest-press', 3, '12', 75), X('developpe-militaire', 3, '10', 75), X('elevations-laterales', 3, '12 à 15', 45), X('extension-poulie', 3, '12', 45), X('dips-banc', 2, '10', 60)] }),
  S({ id: 'gym-abs-core', name: 'Abs & Core', level: 'intermediaire', group: 'Abdos / gainage', duration: 30,
    goal: 'Gainage et abdominaux pour un tronc solide.',
    mobility: [['chat-vache', '8 respirations']], stretches: [['cobra', '20 s'], ['posture-enfant', '45 s']],
    exercises: [X('releve-jambes', 3, '12', 45), X('crunch-velo', 3, '20', 40), X('planche', 3, '40 s', 40), X('russian-twist', 3, '20', 40), X('dead-bug', 3, '8 / côté', 40)] }),
  S({ id: 'gym-cardio-conditioning', name: 'Cardio & Conditioning', level: 'intermediaire', group: 'Cardio', duration: 40,
    goal: 'Améliorer l\'endurance avec les machines cardio et un circuit.',
    mobility: MOB_LOWER, stretches: STRETCH_FULL,
    exercises: [X('rameur', 1, '8 min', 90, 'Intensité modérée'), X('velo', 1, '10 min', 90, 'Alterne 1 min soutenue / 1 min facile'), X('kettlebell-swing', 3, '15', 60), X('stepper', 1, '8 min', 60), X('mountain-climbers', 3, '30 s', 45)] }),
  S({ id: 'gym-lower-body', name: 'Lower Body', level: 'intermediaire', group: 'Bas du corps', duration: 55,
    goal: 'Séance bas du corps complète en salle.',
    mobility: MOB_LOWER, stretches: STRETCH_LOWER,
    exercises: [X('squat-barre', 4, '8', 120), X('hip-thrust', 3, '10', 90), X('souleve-roumain', 3, '10', 90), X('leg-extension', 3, '12', 60), X('adduction-debout', 3, '12 / côté', 45), X('mollets-debout', 3, '15', 45)] }),
  S({ id: 'gym-full-body-express', name: 'Full Body Express', level: 'intermediaire', group: 'Corps entier', duration: 30,
    goal: 'Séance courte sur machines, efficace et rapide.',
    mobility: [['cercles-bras', '30 s']], stretches: [['etirement-ischios', '30 s'], ['posture-enfant', '30 s']],
    exercises: [X('presse-cuisses', 3, '12', 60), X('tirage-vertical', 3, '12', 60), X('chest-press', 3, '12', 60), X('planche', 2, '30 s', 30)] }),
  S({ id: 'gym-mobility-recovery', name: 'Mobility & Recovery', level: 'debutante', group: 'Mobilité / récupération', duration: 30,
    goal: 'Récupérer activement et entretenir la mobilité.',
    noWarmup: true, mobility: [], stretches: [],
    exercises: [X('velo', 1, '8 min', 60, 'Très facile'), X('chat-vache', 2, '8 respirations', 15), X('fente-flechisseurs', 2, '30 s / côté', 15), X('etirement-ischios', 2, '30 s', 15), X('posture-enfant', 2, '45 s', 15)] }),
];

function enrich(s, place) {
  const all = [...s.exercises.map(x => x.id), ...(s.mobility || []).map(m => m[0]), ...(s.stretches || []).map(m => m[0])];
  for (const id of all) if (!BY_ID[id]) throw new Error(`Exercice inconnu dans ${s.id} : ${id}`);
  const equipment = [...new Set(s.exercises.flatMap(x => BY_ID[x.id].equipment))];
  return {
    ...s, place,
    warmup: s.noWarmup ? { text: 'Commence lentement : les premiers mouvements servent d\'échauffement.', items: [] } : (place === 'home' ? WARM_HOME : WARM_GYM),
    cooldown: COOL,
    equipment: equipment.length ? equipment : ['Aucun matériel'],
    loadNote: 'Aucune charge n\'est imposée : choisis une charge qui te permet de finir chaque série avec 1 à 3 répétitions en réserve, sans douleur et avec une technique propre.',
  };
}

const SESSIONS = [...HOME.map(s => enrich(s, 'home')), ...GYM.map(s => enrich(s, 'gym'))];
module.exports = { SESSIONS };
