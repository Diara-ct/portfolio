// GirlySpace — démonstrations animées des exercices (SVG, sans dépendance).
// Chaque mouvement est décrit par des positions clés (angles des articulations) interpolées en boucle.
// Une vidéo réelle téléversée par l'administratrice remplace automatiquement l'animation.

const L = { torso: 52, neck: 7, head: 10, upper: 27, fore: 25, thigh: 41, shin: 40, foot: 13 };
const GROUND = 204;
const C = {
  skin: '#8a5a44', skinFar: '#6f4634', top: '#D9AEB9', topFar: '#c493a1', legs: '#581F32', legsFar: '#43172a',
  hair: '#292329', prop: '#292329', propSoft: '#81777A', metal: '#b9b1b4', mat: '#ead9df', focus: '#f2a7bb',
};
const rad = d => d * Math.PI / 180;
const dir = a => [Math.sin(rad(a)), Math.cos(rad(a))]; // 0 = vers le bas, + = vers l'avant
const up = a => [Math.sin(rad(a)), -Math.cos(rad(a))]; // 0 = vers le haut, + = penché vers l'avant
const add = (p, v, k) => [p[0] + v[0] * k, p[1] + v[1] * k];
const sub = (p, v, k) => [p[0] - v[0] * k, p[1] - v[1] * k];

const DEFAULT_POSE = { t: 0, h: 0, sF: 0, eF: 0, sB: 0, eB: 0, hF: 0, kF: 0, hB: 0, kB: 0, fF: 90, fB: 90 };

// ---------- Vue de profil ----------
const toAng = (vx, vy) => Math.atan2(vx, vy) * 180 / Math.PI; // inverse de dir()
// Cinématique inverse à deux segments : renvoie [angle segment 1, angle segment 2]
function ik(root, target, a, b, sign) {
  const dx = target[0] - root[0], dy = target[1] - root[1];
  const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(a - b) + 0.01), a + b - 0.01);
  const base = toAng(dx, dy);
  const off = Math.acos((a * a + d * d - b * b) / (2 * a * d)) * 180 / Math.PI;
  const a1 = base + sign * off;
  const j = add(root, dir(a1), a);
  return [a1, toAng(target[0] - j[0], target[1] - j[1])];
}

function solveSide(p) {
  p = { ...DEFAULT_POSE, ...p };
  const hip = p.hip || p.at || [120, 118];
  const J = { hip };
  J.sh = add(hip, up(p.t), L.torso);
  J.neck = add(J.sh, up(p.t + p.h), L.neck);
  J.head = add(J.sh, up(p.t + p.h), L.neck + L.head);
  for (const s of ['F', 'B']) {
    if (p['ank' + s]) [p['h' + s], p['k' + s]] = ik(hip, p['ank' + s], L.thigh, L.shin, p['kn' + s] ?? p.kn ?? 1);
    if (p['hand' + s]) [p['s' + s], p['e' + s]] = ik(J.sh, p['hand' + s], L.upper, L.fore, p['el' + s] ?? p.el ?? -1);
    J['el' + s] = add(J.sh, dir(p['s' + s]), L.upper);
    J['ha' + s] = add(J['el' + s], dir(p['e' + s]), L.fore);
    J['kn' + s] = add(hip, dir(p['h' + s]), L.thigh);
    J['an' + s] = add(J['kn' + s], dir(p['k' + s]), L.shin);
    J['to' + s] = add(J['an' + s], dir(p['f' + s]), L.foot);
  }
  J.t = p.t; J.h = p.h;
  return J;
}

// ---------- Vue de face ----------
function solveFront(p) {
  p = { t: 0, aL: 8, eL: 8, aR: 8, eR: 8, lL: 4, kL: 4, lR: 4, kR: 4, ...p };
  const cx = (p.at || [120])[0];
  const J = {};
  const legDrop = s => Math.cos(rad(p['l' + s])) * L.thigh + Math.cos(rad(p['k' + s])) * L.shin;
  const hipY = (p.anchor === 'hip' && p.at) ? p.at[1] : GROUND - 3 - Math.max(legDrop('L'), legDrop('R'));
  J.hip = [cx, hipY];
  J.sh = [cx, hipY - L.torso];
  J.head = [cx, hipY - L.torso - L.neck - L.head];
  for (const [s, sign] of [['L', -1], ['R', 1]]) {
    const shp = [cx + sign * 15, J.sh[1] + 3];
    const hp = [cx + sign * 8, hipY];
    J['sh' + s] = shp; J['hp' + s] = hp;
    J['el' + s] = [shp[0] + sign * Math.sin(rad(p['a' + s])) * L.upper, shp[1] + Math.cos(rad(p['a' + s])) * L.upper];
    J['ha' + s] = [J['el' + s][0] + sign * Math.sin(rad(p['e' + s])) * L.fore, J['el' + s][1] + Math.cos(rad(p['e' + s])) * L.fore];
    J['kn' + s] = [hp[0] + sign * Math.sin(rad(p['l' + s])) * L.thigh, hp[1] + Math.cos(rad(p['l' + s])) * L.thigh];
    J['an' + s] = [J['kn' + s][0] + sign * Math.sin(rad(p['k' + s])) * L.shin, J['kn' + s][1] + Math.cos(rad(p['k' + s])) * L.shin];
  }
  return J;
}

// ---------- Dessin ----------
const seg = (a, b, w, col, extra = '') => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const circ = (c, r, col, extra = '') => `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${r}" fill="${col}" ${extra}/>`;
const glow = 'filter="url(#gsGlow)"';

function drawDumbbell(h, vertical) {
  const [x, y] = h;
  return vertical
    ? `<g><rect x="${x - 2}" y="${y - 9}" width="4" height="18" rx="2" fill="${C.metal}"/><rect x="${x - 5}" y="${y - 12}" width="10" height="6" rx="2" fill="${C.prop}"/><rect x="${x - 5}" y="${y + 6}" width="10" height="6" rx="2" fill="${C.prop}"/></g>`
    : `<g><rect x="${x - 6}" y="${y - 5}" width="12" height="10" rx="3" fill="${C.prop}"/></g>`;
}
function drawProps(list, J, layer) {
  let s = '';
  for (const pr of list || []) {
    if ((pr.layer || 'back') !== layer) continue;
    switch (pr.type) {
      case 'mat': s += `<rect x="${pr.x ?? 30}" y="${GROUND - 1}" width="${pr.w ?? 180}" height="5" rx="2.5" fill="${C.mat}"/>`; break;
      case 'bench': {
        const x = pr.x, y = pr.y ?? GROUND - 42, w = pr.w ?? 90;
        s += `<rect x="${x}" y="${y}" width="${w}" height="9" rx="4" fill="${C.legs}"/><rect x="${x + 10}" y="${y + 9}" width="6" height="${GROUND - y - 9}" fill="${C.propSoft}"/><rect x="${x + w - 16}" y="${y + 9}" width="6" height="${GROUND - y - 9}" fill="${C.propSoft}"/>`; break;
      }
      case 'box': s += `<rect x="${pr.x}" y="${GROUND - (pr.h ?? 34)}" width="${pr.w ?? 46}" height="${pr.h ?? 34}" rx="4" fill="${C.propSoft}" opacity=".85"/>`; break;
      case 'chair': s += `<rect x="${pr.x}" y="${pr.y}" width="${pr.w ?? 40}" height="7" rx="3" fill="${C.legs}"/><rect x="${pr.x + 4}" y="${pr.y + 7}" width="5" height="${GROUND - pr.y - 7}" fill="${C.propSoft}"/><rect x="${pr.x + (pr.w ?? 40) - 9}" y="${pr.y + 7}" width="5" height="${GROUND - pr.y - 7}" fill="${C.propSoft}"/>${pr.back ? `<rect x="${pr.x + (pr.backLeft ? 0 : (pr.w ?? 40) - 6)}" y="${pr.y - 50}" width="6" height="52" rx="3" fill="${C.legs}"/>` : ''}`; break;
      case 'dumbbell': s += drawDumbbell(J[pr.at], pr.vertical); break;
      case 'kettlebell': { const h = J[pr.at]; s += `<g><path d="M${h[0] - 5} ${h[1] + 2} q5 -10 10 0" stroke="${C.prop}" stroke-width="3" fill="none"/><circle cx="${h[0]}" cy="${h[1] + 11}" r="9" fill="${C.prop}"/></g>`; break; }
      case 'barbell': { const h = J[pr.at]; s += `<g><circle cx="${h[0]}" cy="${h[1]}" r="${pr.r ?? 17}" fill="${C.prop}" opacity=".92"/><circle cx="${h[0]}" cy="${h[1]}" r="3" fill="${C.metal}"/></g>`; break; }
      case 'band': { const h = J[pr.at]; const to = pr.to ? (typeof pr.to === 'string' ? J[pr.to] : pr.to) : [h[0], GROUND]; s += seg(h, to, 2.5, '#c2185b', 'opacity=".75"'); break; }
      case 'loop': { const a = J[pr.a], b = J[pr.b]; s += seg(a, b, 3, '#c2185b', 'opacity=".7"'); break; }
      case 'cable': { const h = J[pr.at]; s += seg(h, pr.to, 1.5, C.propSoft) + `<rect x="${pr.to[0] - 5}" y="${pr.to[1] - 5}" width="10" height="10" rx="2" fill="${C.prop}"/>`; break; }
      case 'bar': { const h = J[pr.at]; s += `<rect x="${h[0] - 4}" y="${h[1] - 3}" width="8" height="6" rx="2" fill="${C.prop}"/>`; break; }
      case 'tower': s += `<rect x="${pr.x}" y="${pr.y ?? 20}" width="8" height="${GROUND - (pr.y ?? 20)}" fill="${C.propSoft}" opacity=".6"/><rect x="${pr.x - 30}" y="${pr.y ?? 20}" width="38" height="6" fill="${C.propSoft}" opacity=".6"/>`; break;
      case 'pad': { const h = J[pr.at]; s += `<circle cx="${h[0]}" cy="${h[1]}" r="6" fill="${C.prop}"/>`; break; }
      case 'sled': s += `<rect x="${pr.x}" y="${pr.y}" width="${pr.w ?? 60}" height="10" rx="3" fill="${C.legs}" transform="rotate(${pr.rot ?? 0} ${pr.x} ${pr.y})"/>`; break;
      case 'plate': { const h = J[pr.at]; s += `<rect x="${h[0] - 3}" y="${h[1] - 14}" width="6" height="28" rx="2" fill="${C.prop}"/>`; break; }
      case 'footplate': { const h = J[pr.at]; s += `<g transform="rotate(${pr.rot ?? -45} ${h[0]} ${h[1]})"><rect x="${h[0] - 2}" y="${h[1] - 22}" width="8" height="44" rx="3" fill="${C.prop}"/></g>`; break; }
      case 'bike': { const x = pr.x ?? 90; s += `<g fill="none" stroke="${C.propSoft}" stroke-width="5" stroke-linecap="round"><path d="M${x} ${GROUND} L${x + 20} ${GROUND - 80} M${x + 20} ${GROUND - 80} L${x + 72} ${GROUND - 84} M${x + 60} ${GROUND} L${x + 70} ${GROUND - 112}"/><circle cx="${x + 34}" cy="${GROUND - 44}" r="15"/></g><rect x="${x + 6}" y="${GROUND - 86}" width="30" height="7" rx="3" fill="${C.prop}"/>`; break; }
      case 'rower': s += `<rect x="${pr.x ?? 20}" y="${GROUND - 14}" width="200" height="6" rx="3" fill="${C.propSoft}"/><rect x="${(pr.x ?? 20) + 182}" y="${GROUND - 40}" width="22" height="34" rx="8" fill="${C.prop}"/>`; break;
      case 'seat': { const h = J[pr.at]; s += `<rect x="${h[0] - 16}" y="${h[1] + 5}" width="32" height="7" rx="3" fill="${C.legs}"/>`; break; }
      case 'tread': s += `<rect x="20" y="${GROUND - 6}" width="200" height="8" rx="4" fill="${C.prop}"/><path d="M200 ${GROUND - 6} L215 ${GROUND - 95}" stroke="${C.propSoft}" stroke-width="5" stroke-linecap="round"/><rect x="200" y="${GROUND - 101}" width="24" height="8" rx="3" fill="${C.prop}"/>`; break;
      case 'stepper': s += `<rect x="70" y="${GROUND - 12}" width="100" height="12" rx="4" fill="${C.prop}"/><path d="M160 ${GROUND - 12} L172 ${GROUND - 110}" stroke="${C.propSoft}" stroke-width="5" stroke-linecap="round"/>`; break;
      default: break;
    }
  }
  return s;
}

function drawSide(J, focus, props) {
  const f = k => (focus || []).includes(k);
  let s = drawProps(props, J, 'back');
  // membres côté opposé (plus sombres)
  s += seg(J.hip, J.knB, 13, C.legsFar) + seg(J.knB, J.anB, 11, C.legsFar) + seg(J.anB, J.toB, 6, C.skinFar);
  s += seg(J.sh, J.elB, 9, C.topFar) + seg(J.elB, J.haB, 7.5, C.skinFar);
  s += drawProps(props, J, 'mid');
  // tronc
  const mid = [(J.hip[0] + J.sh[0]) / 2, (J.hip[1] + J.sh[1]) / 2];
  s += seg(J.hip, mid, 19, C.legs) + seg(mid, J.sh, 18, C.top);
  if (f('glutes')) s += circ(J.hip, 10, C.focus, glow + ' opacity=".9"');
  if (f('core')) s += seg(J.hip, mid, 8, C.focus, glow + ' opacity=".9"');
  if (f('back') || f('chest') || f('shoulders')) {
    const v = up(J.t); const n = [Math.cos(rad(J.t)), Math.sin(rad(J.t))];
    const k = f('chest') ? 6 : -6;
    const a = [mid[0] + n[0] * k, mid[1] + n[1] * k], b = [J.sh[0] + n[0] * k - v[0] * 4, J.sh[1] + n[1] * k - v[1] * 4];
    if (f('back') || f('chest')) s += seg(a, b, 6, C.focus, glow + ' opacity=".9"');
    if (f('shoulders')) s += circ(J.sh, 7, C.focus, glow + ' opacity=".9"');
  }
  // tête + queue de cheval
  const hv = up(J.t + J.h);
  const back = [J.head[0] - Math.cos(rad(J.t + J.h)) * 9, J.head[1] - Math.sin(rad(J.t + J.h)) * 9];
  s += seg(J.sh, J.neck, 7, C.skin);
  s += `<path d="M${(J.head[0] - Math.cos(rad(J.t + J.h)) * 6).toFixed(1)} ${(J.head[1] - Math.sin(rad(J.t + J.h)) * 6 - hv[1] * -6).toFixed(1)} Q ${(back[0] - 6).toFixed(1)} ${(back[1] + 6).toFixed(1)} ${(back[0] - 2 - hv[0] * 14).toFixed(1)} ${(back[1] - hv[1] * 14).toFixed(1)}" stroke="${C.hair}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  s += circ(J.head, L.head, C.skin);
  s += `<path d="M${(J.head[0] - Math.cos(rad(J.t + J.h)) * 10 + hv[0] * 1).toFixed(1)} ${(J.head[1] - Math.sin(rad(J.t + J.h)) * 10 + hv[1] * 1).toFixed(1)} A ${L.head} ${L.head} 0 0 1 ${(J.head[0] + hv[0] * 10).toFixed(1)} ${(J.head[1] + hv[1] * 10).toFixed(1)}" stroke="${C.hair}" stroke-width="5" fill="none"/>`;
  // membres côté visible
  s += seg(J.hip, J.knF, 14, C.legs) + seg(J.knF, J.anF, 12, C.legs) + seg(J.anF, J.toF, 6.5, C.skin);
  if (f('quads')) s += seg(add(J.hip, [0, 0], 0), J.knF, 6, C.focus, glow + ' opacity=".85"');
  if (f('hamstrings')) s += seg(J.hip, J.knF, 5, C.focus, glow + ' opacity=".7" transform="translate(-3 3)"');
  if (f('calves')) s += seg(J.knF, J.anF, 6, C.focus, glow + ' opacity=".85"');
  if (f('adductors')) s += seg(J.hip, J.knF, 4, C.focus, glow + ' opacity=".6"');
  s += seg(J.sh, J.elF, 10, C.top) + seg(J.elF, J.haF, 8, C.skin) + circ(J.haF, 4.5, C.skin);
  if (f('biceps') || f('triceps')) s += seg(J.sh, J.elF, 5, C.focus, glow + ' opacity=".9"');
  s += drawProps(props, J, 'front');
  return s;
}

function drawFront(J, focus, props) {
  const f = k => (focus || []).includes(k);
  let s = drawProps(props, J, 'back');
  for (const k of ['L', 'R']) {
    s += seg(J['hp' + k], J['kn' + k], 14, C.legs) + seg(J['kn' + k], J['an' + k], 12, C.legs);
    s += `<ellipse cx="${J['an' + k][0].toFixed(1)}" cy="${(J['an' + k][1] + 3).toFixed(1)}" rx="6" ry="3.5" fill="${C.skin}"/>`;
    if (f('abductors') || f('glutes')) s += circ(J['hp' + k], 8, C.focus, glow + ' opacity=".8"');
  }
  s += `<path d="M${J.sh[0] - 17} ${J.sh[1] + 2} L${J.sh[0] + 17} ${J.sh[1] + 2} L${J.hip[0] + 12} ${J.hip[1] - 14} L${J.hip[0] - 12} ${J.hip[1] - 14} Z" fill="${C.top}" stroke="${C.top}" stroke-width="6" stroke-linejoin="round"/>`;
  s += `<rect x="${J.hip[0] - 15}" y="${J.hip[1] - 16}" width="30" height="20" rx="8" fill="${C.legs}"/>`;
  if (f('core')) s += `<rect x="${J.hip[0] - 7}" y="${J.hip[1] - 38}" width="14" height="22" rx="6" fill="${C.focus}" ${glow} opacity=".8"/>`;
  for (const k of ['L', 'R']) {
    s += seg(J['sh' + k], J['el' + k], 10, C.top) + seg(J['el' + k], J['ha' + k], 8, C.skin) + circ(J['ha' + k], 4.5, C.skin);
    if (f('shoulders')) s += circ(J['sh' + k], 7, C.focus, glow + ' opacity=".9"');
  }
  s += seg(J.sh, [J.sh[0], J.sh[1] - 8], 7, C.skin);
  s += circ([J.head[0], J.head[1] - 3], L.head + 2, C.hair) + circ(J.head, L.head, C.skin);
  s += `<circle cx="${J.head[0]}" cy="${J.head[1] - L.head - 5}" r="5" fill="${C.hair}"/>`;
  s += drawProps(props, J, 'front');
  return s;
}

// ---------- Interpolation ----------
const ease = x => 0.5 - Math.cos(Math.PI * x) / 2;
function lerpPose(a, b, k) {
  const o = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[key] ?? b[key], vb = b[key] ?? a[key];
    if (typeof va === 'number') o[key] = va + (vb - va) * k;
    else if (Array.isArray(va)) o[key] = va.map((v, i) => v + (vb[i] - v) * k);
    else o[key] = k < 0.5 ? va : vb;
  }
  return o;
}

export function renderFrame(move, time) {
  const frames = move.frames;
  const durs = frames.map(fr => fr.d ?? 1);
  const holds = frames.map(fr => fr.hold ?? 0.25);
  const cycle = durs.reduce((x, y, i) => x + y + holds[i], 0);
  let t = (time % cycle + cycle) % cycle;
  let i = 0;
  for (; i < frames.length; i++) {
    if (t < holds[i]) { return { pose: frames[i], label: frames[i].label, idx: i }; }
    t -= holds[i];
    if (t < durs[i]) break;
    t -= durs[i];
  }
  const a = frames[i], b = frames[(i + 1) % frames.length];
  const k = ease(t / durs[i]);
  return { pose: lerpPose(a, b, k), label: k < 0.5 ? a.label : b.label, idx: i };
}

export function svgFor(move, time) {
  const { pose } = renderFrame(move, time);
  const front = move.view === 'front';
  const J = front ? solveFront(pose) : solveSide(pose);
  const props = (move.props || []).concat(pose.props || []);
  const body = front ? drawFront(J, move.focus, props) : drawSide(J, move.focus, props);
  return body;
}

const DEFS = `<defs><filter id="gsGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
<radialGradient id="gsFloor" cx="50%" cy="0%" r="70%"><stop offset="0" stop-color="#581F32" stop-opacity=".10"/><stop offset="1" stop-color="#581F32" stop-opacity="0"/></radialGradient></defs>`;

/**
 * Monte une démonstration animée dans `el`. Retourne un contrôleur { play, pause, setSpeed, destroy }.
 */
export function mountDemo(el, move, opts = {}) {
  el.innerHTML = '';
  el.classList.add('demo');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 240 220');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', opts.alt || 'Démonstration animée du mouvement');
  el.appendChild(svg);
  const cap = document.createElement('div');
  cap.className = 'demo-cap';
  el.appendChild(cap);
  let speed = opts.speed || 1, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches || opts.force;
  let t0 = performance.now(), acc = 0, raf = 0, lastLabel = null;
  const draw = () => {
    const now = performance.now();
    if (playing) acc += (now - t0) / 1000 * speed;
    t0 = now;
    const { label } = renderFrame(move, acc);
    svg.innerHTML = DEFS + `<ellipse cx="120" cy="${GROUND + 2}" rx="110" ry="14" fill="url(#gsFloor)"/><line x1="10" y1="${GROUND + 2}" x2="230" y2="${GROUND + 2}" stroke="#d8cfd2" stroke-width="1.5"/>` + svgFor(move, acc);
    if (label !== lastLabel) { cap.textContent = label || ''; lastLabel = label; }
    raf = visible ? requestAnimationFrame(draw) : 0;
  };
  // N'anime que les démonstrations visibles à l'écran (batterie et fluidité)
  let visible = true;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(([en]) => {
    const was = visible; visible = en.isIntersecting;
    if (visible && !was) { t0 = performance.now(); if (!raf) raf = requestAnimationFrame(draw); }
  }) : null;
  io?.observe(el);
  draw();
  return {
    play() { playing = true; }, pause() { playing = false; }, toggle() { playing = !playing; return playing; },
    setSpeed(s) { speed = s; }, destroy() { cancelAnimationFrame(raf); raf = 0; visible = false; io?.disconnect(); },
    get playing() { return playing; },
  };
}
