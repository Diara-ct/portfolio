#!/usr/bin/env node
'use strict';
// Installe le module natif de l'app iPhone (alerte de capture d'écran) dans le projet Xcode généré par Capacitor.
// À lancer sur le Mac après `npx cap add ios` (et à nouveau sans risque après chaque `npx cap sync ios`) :
//   npm run ios:native
// Le code Swift est ajouté à la fin de AppDelegate.swift (fichier déjà compilé par Xcode : aucune manipulation
// du projet n'est nécessaire), puis l'app est pointée vers GirlySpaceViewController.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'ios', 'App', 'App');
const MARK = 'GIRLYSPACE-SCREENSHOT-GUARD';
const die = m => { console.error(`✗ ${m}`); process.exit(1); };

if (!fs.existsSync(APP)) die("Projet iOS introuvable. Lance d'abord : npx cap add ios");

// 1. Code Swift
const delegate = path.join(APP, 'AppDelegate.swift');
if (!fs.existsSync(delegate)) die('AppDelegate.swift introuvable dans ios/App/App.');
const swift = fs.readFileSync(path.join(ROOT, 'native', 'ios', 'ScreenshotGuard.swift'), 'utf8');
let src = fs.readFileSync(delegate, 'utf8');
const start = src.indexOf(`// ${MARK}`);
if (start !== -1) src = src.slice(0, start).trimEnd() + '\n'; // remplace une version précédente
const body = swift.replace(/^import (UIKit|Capacitor)\s*$/gm, line => (src.includes(line.trim()) ? '' : line));
fs.writeFileSync(delegate, `${src.trimEnd()}\n\n${body.trim()}\n`);
console.log('✓ Module ScreenshotGuard ajouté à AppDelegate.swift');

// 2. Contrôleur principal : CapacitorView.swift (modèle SwiftUI de Capacitor 9) ou Main.storyboard (anciens modèles)
const view = path.join(APP, 'CapacitorView.swift');
const board = path.join(APP, 'Base.lproj', 'Main.storyboard');
if (fs.existsSync(view)) {
  const v = fs.readFileSync(view, 'utf8');
  if (v.includes('GirlySpaceViewController()')) console.log('✓ CapacitorView.swift déjà configuré');
  else {
    const next = v.replace(/\bCAPBridgeViewController\(\)/, 'GirlySpaceViewController()');
    if (next === v) die('CAPBridgeViewController() introuvable dans CapacitorView.swift : remplace-le à la main par GirlySpaceViewController().');
    fs.writeFileSync(view, next);
    console.log('✓ CapacitorView.swift utilise GirlySpaceViewController');
  }
} else if (fs.existsSync(board)) {
  const xml = fs.readFileSync(board, 'utf8');
  if (xml.includes('customClass="GirlySpaceViewController"')) console.log('✓ Main.storyboard déjà configuré');
  else {
    const next = xml.replace(/customClass="CAPBridgeViewController"\s+customModule="Capacitor"/, 'customClass="GirlySpaceViewController" customModule="App" customModuleProvider="target"');
    if (next === xml) die('Contrôleur CAPBridgeViewController non trouvé dans Main.storyboard : dans Xcode, choisis la classe GirlySpaceViewController (module App).');
    fs.writeFileSync(board, next);
    console.log('✓ Main.storyboard utilise GirlySpaceViewController');
  }
} else die('Ni CapacitorView.swift ni Main.storyboard trouvés dans ios/App/App.');
console.log('Terminé. Ouvre le projet : npx cap open ios');
