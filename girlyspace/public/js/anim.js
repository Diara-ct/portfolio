// GirlySpace — démonstrations animées des exercices (SVG, sans dépendance).
// Chaque mouvement est décrit par des positions clés (angles des articulations) interpolées en boucle.
// Une vidéo réelle téléversée par l'administratrice remplace automatiquement l'animation.

const L = { torso: 52, neck: 7, head: 10, upper: 27, fore: 25, thigh: 41, shin: 40, foot: 13 };
const GROUND = 204;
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
    const hp = [cx + sign * 7.5, hipY];
    J['sh' + s] = shp; J['hp' + s] = hp;
    J['el' + s] = [shp[0] + sign * Math.sin(rad(p['a' + s])) * L.upper, shp[1] + Math.cos(rad(p['a' + s])) * L.upper];
    J['ha' + s] = [J['el' + s][0] + sign * Math.sin(rad(p['e' + s])) * L.fore, J['el' + s][1] + Math.cos(rad(p['e' + s])) * L.fore];
    J['kn' + s] = [hp[0] + sign * Math.sin(rad(p['l' + s])) * L.thigh, hp[1] + Math.cos(rad(p['l' + s])) * L.thigh];
    J['an' + s] = [J['kn' + s][0] + sign * Math.sin(rad(p['k' + s])) * L.shin, J['kn' + s][1] + Math.cos(rad(p['k' + s])) * L.shin];
  }
  return J;
}

// ---------- Dessin : avatar modelé (volumes, lumière venant de la fenêtre en haut à gauche) ----------
const fx = n => n.toFixed(1);
const P2 = p => `${fx(p[0])} ${fx(p[1])}`;
const unit = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
const glow = 'filter="url(#gsGlow)"';
const seg = (a, b, w, col, extra = '') => `<line x1="${fx(a[0])}" y1="${fx(a[1])}" x2="${fx(b[0])}" y2="${fx(b[1])}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const circ = (c, r, col, extra = '') => `<circle cx="${fx(c[0])}" cy="${fx(c[1])}" r="${r}" fill="${col}" ${extra}/>`;

// Courbe lissée passant par une suite de points (quadratiques par les milieux)
function smooth(pts, move = true) {
  let s = (move ? 'M' : 'L') + P2(pts[0]);
  if (pts.length < 3) return s + pts.slice(1).map(p => 'L' + P2(p)).join('');
  for (let i = 1; i < pts.length - 1; i++) {
    const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
    s += `Q${P2(pts[i])} ${P2(i === pts.length - 2 ? pts[i + 1] : m)}`;
  }
  return s;
}

// Membre effilé de a vers b. prof = [[position 0..1, largeur, décalage latéral], ...]
function limbPath(a, b, prof) {
  const d = unit(a, b), n = [-d[1], d[0]];
  const L = [], R = [];
  for (const [t, w, off = 0] of prof) {
    const c = [a[0] + (b[0] - a[0]) * t + n[0] * off, a[1] + (b[1] - a[1]) * t + n[1] * off];
    L.push([c[0] + n[0] * w / 2, c[1] + n[1] * w / 2]); R.push([c[0] - n[0] * w / 2, c[1] - n[1] * w / 2]);
  }
  const r1 = prof[prof.length - 1][1] / 2, r0 = prof[0][1] / 2;
  return smooth(L) + `A${fx(r1)} ${fx(r1)} 0 0 0 ${P2(R[R.length - 1])}` + smooth(R.slice().reverse(), false).replace(/^L[^QL]*/, '') + `A${fx(r0)} ${fx(r0)} 0 0 0 ${P2(L[0])}Z`;
}
const limb = (a, b, prof, fill, extra = '') => `<path d="${limbPath(a, b, prof)}" fill="${fill}" ${extra}/>`;

const PROF = {
  thigh: [[0, 17], [0.2, 16.5, 0.6], [0.55, 13.5, 0.4], [1, 10]],
  shin: [[0, 10], [0.28, 11.5, 1.3], [0.6, 8.4, 0.5], [0.92, 6.2], [1, 6]],
  upper: [[0, 9.6], [0.18, 9.8, -0.3], [0.6, 7.4], [1, 6.4]],
  fore: [[0, 6.4], [0.28, 7, 0.3], [0.8, 5], [1, 4.6]],
  hand: [[0, 4.6], [0.45, 5.4], [1, 3.6]],
  neck: [[0, 7.4], [1, 6.4]],
};
const G = k => `url(#gs-${k})`;

function shoe(an, to, far) {
  const d = unit(an, to);
  const heel = [an[0] - d[0] * 4, an[1] - d[1] * 4 + 1.5], toe = [to[0] + d[0] * 1.5, to[1] + d[1] * 1.5 + 1.5];
  return limb(heel, toe, [[0, 7.4], [0.45, 7.2], [1, 5.4]], G(far ? 'shoeFar' : 'shoe'), 'stroke="#c9bfc3" stroke-width=".6"')
    + seg([heel[0] + d[0] * 1, heel[1] + d[1] * 1 + 3], [toe[0] - d[0] * 1, toe[1] - d[1] * 1 + 2.4], 1.6, far ? '#bdb2b6' : '#d9cfd3');
}
function hand(el, ha, fill) { const d = unit(el, ha); return limb(ha, [ha[0] + d[0] * 7, ha[1] + d[1] * 7], PROF.hand, fill); }

// Profil du tronc : [position le long de l'axe hanche→épaule, demi-largeur devant, demi-largeur derrière]
const TORSO = [[-0.1, 5.5, 8], [0, 8, 13], [0.14, 8.4, 12.6], [0.34, 7, 8.2], [0.52, 7.4, 8.4], [0.7, 11.6, 9], [0.84, 10.4, 9], [0.98, 7.6, 7.6], [1.08, 4.5, 5]];
function torsoAt(t) {
  for (let i = 0; i < TORSO.length - 1; i++) {
    const a = TORSO[i], b = TORSO[i + 1];
    if (t <= b[0] || i === TORSO.length - 2) { const k = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  }
  return [0, 0];
}
function torsoPath(J, t0, t1, len) {
  const v = up(J.t), nf = [Math.cos(rad(J.t)), Math.sin(rad(J.t))];
  const ts = TORSO.map(r => r[0]).filter(x => x > t0 && x < t1);
  const steps = [t0, ...ts, t1];
  const F = [], B = [];
  for (const t of steps) {
    const [wf, wb] = torsoAt(t);
    const c = add(J.hip, v, len * t);
    F.push(add(c, nf, wf)); B.push(sub(c, nf, wb));
  }
  return smooth(F) + 'L' + P2(B[B.length - 1]) + smooth(B.slice().reverse(), false).replace(/^L[^QL]*/, '') + 'Z';
}

function headSide(J) {
  const a = J.t + J.h, hv = up(a), nf = [Math.cos(rad(a)), Math.sin(rad(a))];
  const c = J.head, at = (x, y) => [c[0] + nf[0] * x + hv[0] * y, c[1] + nf[1] * x + hv[1] * y];
  let s = '';
  s += circ(at(-6.5, 9), 5.6, G('hair')); // chignon
  s += `<ellipse cx="${fx(c[0])}" cy="${fx(c[1])}" rx="9" ry="10.4" transform="rotate(${fx(a)} ${fx(c[0])} ${fx(c[1])})" fill="${G('skin')}"/>`;
  s += `<ellipse cx="${fx(at(3.6, -6.2)[0])}" cy="${fx(at(3.6, -6.2)[1])}" rx="5.6" ry="4" transform="rotate(${fx(a)} ${fx(at(3.6, -6.2)[0])} ${fx(at(3.6, -6.2)[1])})" fill="${G('skin')}"/>`;
  s += `<path d="M${P2(at(8.4, 1.6))} Q${P2(at(11, -1))} ${P2(at(8.6, -2.6))}Z" fill="#7a4a36"/>`; // nez
  s += `<path d="M${P2(at(5.6, 3.6))} Q${P2(at(7.4, 4.6))} ${P2(at(8.6, 3.8))}" stroke="#2b1d1f" stroke-width=".9" fill="none" stroke-linecap="round"/>`; // sourcil
  s += circ(at(6.4, 1.8), 0.95, '#1f1416'); // œil
  s += `<path d="M${P2(at(7.6, -4.6))} Q${P2(at(8.4, -4.9))} ${P2(at(8.8, -4.3))}" stroke="#6b3a2c" stroke-width="1.1" fill="none" stroke-linecap="round"/>`; // lèvres
  // cheveux : arc arrière/haut + ligne d'implantation
  const outer = [];
  for (let k = 70; k <= 238; k += 12) { const r = rad(k); outer.push(at(Math.cos(r) * 9.9 - 0.6, Math.sin(r) * 11.2 + 0.2)); }
  s += `<path d="${smooth(outer)} L${P2(at(-3.4, -4.4))} Q${P2(at(-1.2, 3.4))} ${P2(at(2.4, 6.4))} Q${P2(at(5, 8.4))} ${P2(outer[0])}Z" fill="${G('hair')}"/>`;
  s += `<ellipse cx="${fx(at(-1.6, -0.6)[0])}" cy="${fx(at(-1.6, -0.6)[1])}" rx="1.9" ry="2.7" transform="rotate(${fx(a)} ${fx(at(-1.6, -0.6)[0])} ${fx(at(-1.6, -0.6)[1])})" fill="#7a4a36"/>`; // oreille
  s += `<path d="M${P2(at(-5, 6))} Q${P2(at(-2, 9.6))} ${P2(at(3, 9.4))}" stroke="#4a3a3f" stroke-width=".8" fill="none" opacity=".6"/>`; // reflet cheveux
  return s;
}

function drawDumbbell(h, vertical, d = [1, 0]) {
  const n = vertical ? [0, 1] : [d[1] === 0 && d[0] === 0 ? 1 : Math.abs(d[1]) > Math.abs(d[0]) ? 1 : 0, 0];
  const ax = vertical ? [0, 1] : [1, 0];
  const a = [h[0] - ax[0] * 9, h[1] - ax[1] * 9], b = [h[0] + ax[0] * 9, h[1] + ax[1] * 9];
  void n;
  return seg(a, b, 2.6, '#b9b1b4') + limb([a[0] - ax[0] * 2, a[1] - ax[1] * 2], [a[0] + ax[0] * 4, a[1] + ax[1] * 4], [[0, 10], [1, 10]], G('iron')) + limb([b[0] - ax[0] * 4, b[1] - ax[1] * 4], [b[0] + ax[0] * 2, b[1] + ax[1] * 2], [[0, 10], [1, 10]], G('iron'));
}
function drawProps(list, J, layer) {
  let s = '';
  for (const pr of list || []) {
    if ((pr.layer || 'back') !== layer) continue;
    switch (pr.type) {
      case 'mat': { const x = pr.x ?? 30, w = pr.w ?? 180; s += `<rect x="${x}" y="${GROUND - 1.5}" width="${w}" height="6" rx="3" fill="${G('mat')}"/><rect x="${x + 2}" y="${GROUND - 1.5}" width="${w - 4}" height="1.4" rx=".7" fill="#fff" opacity=".55"/>`; break; }
      case 'bench': {
        const x = pr.x, y = pr.y ?? GROUND - 42, w = pr.w ?? 90;
        s += `<rect x="${x + 8}" y="${y + 9}" width="5" height="${GROUND - y - 9}" rx="1.5" fill="${G('wood')}"/><rect x="${x + w - 13}" y="${y + 9}" width="5" height="${GROUND - y - 9}" rx="1.5" fill="${G('wood')}"/>`
          + `<rect x="${x}" y="${y + 6}" width="${w}" height="5" rx="2" fill="${G('wood')}"/><rect x="${x}" y="${y}" width="${w}" height="8" rx="4" fill="${G('pad')}"/>`; break;
      }
      case 'box': { const h = pr.h ?? 34, w = pr.w ?? 46; if (h >= 80) { s += `<rect x="${pr.x}" y="${GROUND - h}" width="${w}" height="${h}" fill="#efe2d8"/><rect x="${pr.x + w - 2}" y="${GROUND - h}" width="2" height="${h}" fill="#d9c6b8"/>`; break; } s += `<rect x="${pr.x}" y="${GROUND - h}" width="${w}" height="${h}" rx="3" fill="${G('wood')}"/><rect x="${pr.x}" y="${GROUND - h}" width="${w}" height="3" rx="1.5" fill="#fff" opacity=".35"/>`; break; }
      case 'chair': {
        const w = pr.w ?? 40, x = pr.x, y = pr.y;
        s += `<rect x="${x + 3}" y="${y + 6}" width="4" height="${GROUND - y - 6}" rx="1.5" fill="${G('wood')}"/><rect x="${x + w - 7}" y="${y + 6}" width="4" height="${GROUND - y - 6}" rx="1.5" fill="${G('wood')}"/>`
          + `<rect x="${x}" y="${y}" width="${w}" height="7" rx="3" fill="${G('wood')}"/>`
          + (pr.back ? `<rect x="${x + (pr.backLeft ? 0 : w - 5)}" y="${y - 50}" width="5" height="52" rx="2" fill="${G('wood')}"/><rect x="${x + (pr.backLeft ? 0 : w - 5) - (pr.backLeft ? 0 : 0)}" y="${y - 46}" width="5" height="14" rx="2" fill="#a97f5d"/>` : ''); break;
      }
      case 'dumbbell': s += drawDumbbell(pr.dy ? [J[pr.at][0], J[pr.at][1] + pr.dy] : J[pr.at], pr.vertical); break;
      case 'kettlebell': { const h = J[pr.at]; s += `<path d="M${fx(h[0] - 6)} ${fx(h[1] + 4)} Q${fx(h[0] - 7)} ${fx(h[1] - 5)} ${fx(h[0])} ${fx(h[1] - 5)} Q${fx(h[0] + 7)} ${fx(h[1] - 5)} ${fx(h[0] + 6)} ${fx(h[1] + 4)}" stroke="#3a3437" stroke-width="2.8" fill="none"/><circle cx="${fx(h[0])}" cy="${fx(h[1] + 11)}" r="9.5" fill="${G('iron')}"/><ellipse cx="${fx(h[0] - 3)}" cy="${fx(h[1] + 7)}" rx="3" ry="2" fill="#fff" opacity=".18"/>`; break; }
      case 'barbell': { const h = J[pr.at]; s += `<circle cx="${fx(h[0])}" cy="${fx(h[1])}" r="${pr.r ?? 17}" fill="${G('iron')}"/><circle cx="${fx(h[0])}" cy="${fx(h[1])}" r="${(pr.r ?? 17) - 4}" fill="none" stroke="#4b4448" stroke-width="1"/><circle cx="${fx(h[0])}" cy="${fx(h[1])}" r="3" fill="#b9b1b4"/>`; break; }
      case 'band': { const h = J[pr.at]; const to = pr.to ? (typeof pr.to === 'string' ? J[pr.to] : pr.to) : [h[0], GROUND]; s += seg(h, to, 2.6, '#d4577f', 'opacity=".85"'); break; }
      case 'loop': { const a = J[pr.a], b = J[pr.b]; s += seg(a, b, 3.2, '#d4577f', 'opacity=".85"'); break; }
      case 'cable': { const h = J[pr.at]; s += seg(h, pr.to, 1.5, '#81777A') + `<rect x="${pr.to[0] - 5}" y="${pr.to[1] - 5}" width="10" height="10" rx="2" fill="${G('iron')}"/>`; break; }
      case 'bar': { const h = J[pr.at]; s += `<rect x="${fx(h[0] - 4)}" y="${fx(h[1] - 3)}" width="8" height="6" rx="2" fill="${G('iron')}"/>`; break; }
      case 'tower': s += `<rect x="${pr.x}" y="${pr.y ?? 20}" width="8" height="${GROUND - (pr.y ?? 20)}" fill="#9d9396" opacity=".6"/><rect x="${pr.x - 30}" y="${pr.y ?? 20}" width="38" height="6" fill="#9d9396" opacity=".6"/>`; break;
      case 'pad': { const h = J[pr.at]; s += `<circle cx="${fx(h[0])}" cy="${fx(h[1])}" r="6" fill="${G('pad')}"/>`; break; }
      case 'sled': s += `<rect x="${pr.x}" y="${pr.y}" width="${pr.w ?? 60}" height="10" rx="3" fill="${G('pad')}" transform="rotate(${pr.rot ?? 0} ${pr.x} ${pr.y})"/>`; break;
      case 'plate': { const h = J[pr.at]; s += `<rect x="${fx(h[0] - 3)}" y="${fx(h[1] - 14)}" width="6" height="28" rx="2" fill="${G('iron')}"/>`; break; }
      case 'footplate': { const h = J[pr.at]; s += `<g transform="rotate(${pr.rot ?? -45} ${fx(h[0])} ${fx(h[1])})"><rect x="${fx(h[0] - 2)}" y="${fx(h[1] - 22)}" width="8" height="44" rx="3" fill="${G('iron')}"/></g>`; break; }
      case 'bike': { const x = pr.x ?? 90; s += `<g fill="none" stroke="#9d9396" stroke-width="5" stroke-linecap="round"><path d="M${x} ${GROUND} L${x + 20} ${GROUND - 80} M${x + 20} ${GROUND - 80} L${x + 72} ${GROUND - 84} M${x + 60} ${GROUND} L${x + 70} ${GROUND - 112}"/><circle cx="${x + 34}" cy="${GROUND - 44}" r="15"/></g><rect x="${x + 6}" y="${GROUND - 86}" width="30" height="7" rx="3" fill="${G('pad')}"/>`; break; }
      case 'rower': s += `<rect x="${pr.x ?? 20}" y="${GROUND - 14}" width="200" height="6" rx="3" fill="#9d9396"/><rect x="${(pr.x ?? 20) + 182}" y="${GROUND - 40}" width="22" height="34" rx="8" fill="${G('iron')}"/>`; break;
      case 'seat': { const h = J[pr.at]; s += `<rect x="${fx(h[0] - 16)}" y="${fx(h[1] + 5)}" width="32" height="7" rx="3" fill="${G('pad')}"/>`; break; }
      case 'tread': s += `<rect x="20" y="${GROUND - 6}" width="200" height="8" rx="4" fill="${G('iron')}"/><path d="M200 ${GROUND - 6} L215 ${GROUND - 95}" stroke="#9d9396" stroke-width="5" stroke-linecap="round"/><rect x="200" y="${GROUND - 101}" width="24" height="8" rx="3" fill="${G('iron')}"/>`; break;
      case 'stepper': s += `<rect x="70" y="${GROUND - 12}" width="100" height="12" rx="4" fill="${G('iron')}"/><path d="M160 ${GROUND - 12} L172 ${GROUND - 110}" stroke="#9d9396" stroke-width="5" stroke-linecap="round"/>`; break;
      default: break;
    }
  }
  return s;
}

function shadowFor(pts) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), low = Math.max(...ys);
  const lift = Math.max(0, GROUND - low);
  const op = Math.max(0.06, 0.2 - lift / 300);
  return `<ellipse cx="${fx((x0 + x1) / 2)}" cy="${GROUND + 2.5}" rx="${fx((x1 - x0) / 2 + 12)}" ry="4.2" fill="#3b1a26" opacity="${fx(op)}" filter="url(#gsSoft)"/>`;
}

function drawSide(J, focus, props) {
  const f = k => (focus || []).includes(k);
  const len = Math.hypot(J.sh[0] - J.hip[0], J.sh[1] - J.hip[1]);
  let s = shadowFor([J.anF, J.anB, J.toF, J.toB, J.haF, J.haB, J.hip, J.head]);
  s += drawProps(props, J, 'back');
  // côté éloigné
  s += limb(J.hip, J.knB, PROF.thigh, G('legsFar')) + limb(J.knB, J.anB, PROF.shin, G('legsFar')) + shoe(J.anB, J.toB, true);
  s += limb(J.sh, J.elB, PROF.upper, G('skinFar')) + limb(J.elB, J.haB, PROF.fore, G('skinFar')) + hand(J.elB, J.haB, G('skinFar'));
  s += drawProps(props, J, 'mid');
  // tronc : peau, legging taille haute, brassière
  s += limb(J.sh, J.neck, PROF.neck, G('skin'));
  s += `<path d="${torsoPath(J, -0.1, 1.08, len)}" fill="${G('skin')}"/>`;
  s += `<path d="${torsoPath(J, -0.1, 0.42, len)}" fill="${G('legs')}"/>`;
  s += `<path d="${torsoPath(J, 0.58, 0.9, len)}" fill="${G('top')}"/>`;
  { const v = up(J.t), nf = [Math.cos(rad(J.t)), Math.sin(rad(J.t))]; const w = add(J.hip, v, len * 0.42);
    s += seg(add(w, nf, 7.2), sub(w, nf, 8.4), 1.4, '#7a2e48', 'opacity=".7"'); // ceinture du legging
    const sb = add(J.hip, v, len * 0.9), st = add(J.hip, v, len * 1.02); s += seg(add(sb, nf, 3), add(st, nf, 1), 2.2, G('top')); }
  if (f('glutes')) s += circ(sub(J.hip, [Math.cos(rad(J.t)), Math.sin(rad(J.t))], 5), 9, '#f2a7bb', glow + ' opacity=".42"');
  if (f('core')) { const v = up(J.t), nf = [Math.cos(rad(J.t)), Math.sin(rad(J.t))]; s += seg(add(add(J.hip, v, len * .3), nf, 3), add(add(J.hip, v, len * .62), nf, 3), 7, '#f2a7bb', glow + ' opacity=".42"'); }
  if (f('back') || f('chest')) { const v = up(J.t), nf = [Math.cos(rad(J.t)), Math.sin(rad(J.t))], k = f('chest') ? 5 : -5; s += seg(add(add(J.hip, v, len * .55), nf, k), add(add(J.hip, v, len * .9), nf, k), 7, '#f2a7bb', glow + ' opacity=".42"'); }
  if (f('shoulders')) s += circ(J.sh, 7, '#f2a7bb', glow + ' opacity=".42"');
  s += headSide(J);
  // côté proche
  s += limb(J.hip, J.knF, PROF.thigh, G('legs')) + limb(J.knF, J.anF, PROF.shin, G('legs')) + shoe(J.anF, J.toF, false);
  { const m = [(J.hip[0] + J.knF[0]) / 2, (J.hip[1] + J.knF[1]) / 2], d = unit(J.hip, J.knF), n = [-d[1], d[0]];
    if (f('quads')) s += circ(sub(m, n, 2.5), 6.5, '#f2a7bb', glow + ' opacity=".38"');
    if (f('hamstrings') || f('adductors')) s += circ(add(m, n, 2.5), 6, '#f2a7bb', glow + ' opacity=".38"');
    if (f('calves')) { const c = [(J.knF[0] * 2 + J.anF[0]) / 3, (J.knF[1] * 2 + J.anF[1]) / 3], dd = unit(J.knF, J.anF); s += circ(add(c, [-dd[1], dd[0]], 2), 5, '#f2a7bb', glow + ' opacity=".38"'); } }
  s += limb(J.sh, J.elF, PROF.upper, G('skin')) + limb(J.elF, J.haF, PROF.fore, G('skin')) + hand(J.elF, J.haF, G('skin'));
  if (f('biceps') || f('triceps')) s += circ([(J.sh[0] + J.elF[0]) / 2, (J.sh[1] + J.elF[1]) / 2], 5, '#f2a7bb', glow + ' opacity=".4"');
  s += drawProps(props, J, 'front');
  return s;
}

function drawFront(J, focus, props) {
  const f = k => (focus || []).includes(k);
  let s = shadowFor([J.anL, J.anR, J.haL, J.haR, J.hip]);
  s += drawProps(props, J, 'back');
  const sh = J.sh, hp = J.hip, x = sh[0], H = hp[1] - sh[1];
  const y = t => fx(sh[1] + H * t);
  const body = (t0, t1) => {
    const W = t => { const T = [[0, 15.5], [0.22, 13.6], [0.55, 10.4], [0.85, 13.2], [1.0, 13], [1.06, 9], [1.1, 3]]; for (let i = 0; i < T.length - 1; i++) if (t <= T[i + 1][0]) { const k = (t - T[i][0]) / (T[i + 1][0] - T[i][0]); return T[i][1] + (T[i + 1][1] - T[i][1]) * k; } return 11; };
    const ts = [t0, ...[0.22, 0.55, 0.85, 1.0, 1.06].filter(v => v > t0 && v < t1), t1];
    const Rp = ts.map(t => [x + W(t), +y(t)]), Lp = ts.map(t => [x - W(t), +y(t)]).reverse();
    return smooth(Rp) + 'L' + P2(Lp[0]) + smooth(Lp, false).replace(/^L[^QL]*/, '') + 'Z';
  };
  s += limb([x, sh[1] + 2], [x, sh[1] - 8], PROF.neck, G('skin'));
  s += `<path d="${body(0, 1.1)}" fill="${G('skin')}"/><path d="${body(0.66, 1.1)}" fill="${G('legs')}"/><path d="${body(0.12, 0.4)}" fill="${G('top')}"/>`;
  s += seg([x - 9, sh[1] + 1], [x - 6, +y(0.14)], 2.2, '#d9a7b4') + seg([x + 9, sh[1] + 1], [x + 6, +y(0.14)], 2.2, '#d9a7b4');
  s += seg([x - 10.4, +y(0.66)], [x + 10.4, +y(0.66)], 1.4, '#7a2e48', 'opacity=".7"');
  for (const k of ['L', 'R']) {
    s += limb([J['hp' + k][0], J['hp' + k][1] - 6], J['kn' + k], [[0, 17], [0.3, 15.5], [1, 10]], G('legs')) + limb(J['kn' + k], J['an' + k], [[0, 10], [0.3, 11], [0.9, 6.4], [1, 6.2]], G('legs'));
    s += `<path d="M${fx(J['an' + k][0] - 5)} ${fx(J['an' + k][1] - 1)} Q${fx(J['an' + k][0])} ${fx(J['an' + k][1] - 4)} ${fx(J['an' + k][0] + 5)} ${fx(J['an' + k][1] - 1)} L${fx(J['an' + k][0] + 5.6)} ${fx(J['an' + k][1] + 5)} Q${fx(J['an' + k][0])} ${fx(J['an' + k][1] + 7)} ${fx(J['an' + k][0] - 5.6)} ${fx(J['an' + k][1] + 5)}Z" fill="${G('shoe')}" stroke="#c9bfc3" stroke-width=".6"/>`;
    if (f('abductors') || f('glutes')) s += circ([J['hp' + k][0] + (k === 'L' ? -4 : 4), J['hp' + k][1] + 4], 6.5, '#f2a7bb', glow + ' opacity=".32"');
  }
  s += `<path d="M${x} ${y(0.5)} Q${x + 0.8} ${y(0.56)} ${x} ${y(0.6)}" stroke="#6e4331" stroke-width=".8" fill="none" opacity=".6"/>`; // nombril
  if (f('core')) s += `<rect x="${x - 6}" y="${y(0.42)}" width="12" height="${fx(H * 0.22)}" rx="5" fill="#f2a7bb" ${glow} opacity=".55"/>`;
  for (const k of ['L', 'R']) {
    s += limb(J['sh' + k], J['el' + k], PROF.upper, G('skin')) + limb(J['el' + k], J['ha' + k], PROF.fore, G('skin')) + hand(J['el' + k], J['ha' + k], G('skin'));
    if (f('shoulders')) s += circ(J['sh' + k], 7, '#f2a7bb', glow + ' opacity=".42"');
  }
  const c = J.head;
  s += circ([c[0], c[1] - L.head - 3.5], 5.6, G('hair'));
  s += `<ellipse cx="${c[0]}" cy="${fx(c[1] - 1)}" rx="9.8" ry="11" fill="${G('hair')}"/>`;
  s += `<ellipse cx="${c[0]}" cy="${fx(c[1] + 1)}" rx="8.2" ry="9.8" fill="${G('skin')}"/>`;
  s += `<path d="M${fx(c[0] - 8.6)} ${fx(c[1] - 2)} Q${fx(c[0] - 6)} ${fx(c[1] - 10)} ${c[0]} ${fx(c[1] - 8.6)} Q${fx(c[0] + 6)} ${fx(c[1] - 10)} ${fx(c[0] + 8.6)} ${fx(c[1] - 2)} Q${fx(c[0] + 8)} ${fx(c[1] - 12)} ${c[0]} ${fx(c[1] - 12)} Q${fx(c[0] - 8)} ${fx(c[1] - 12)} ${fx(c[0] - 8.6)} ${fx(c[1] - 2)}Z" fill="${G('hair')}"/>`;
  s += circ([c[0] - 3.2, c[1] + 0.6], 0.95, '#1f1416') + circ([c[0] + 3.2, c[1] + 0.6], 0.95, '#1f1416');
  s += `<path d="M${fx(c[0] - 2.2)} ${fx(c[1] + 5.4)} Q${c[0]} ${fx(c[1] + 6.6)} ${fx(c[0] + 2.2)} ${fx(c[1] + 5.4)}" stroke="#6b3a2c" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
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

const DEFS_HTML = `<svg id="gs-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true"><defs><linearGradient id="gs-skin" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#ad7454"/><stop offset="1" stop-color="#7a4934"/></linearGradient><linearGradient id="gs-skinFar" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#8a5a44"/><stop offset="1" stop-color="#5c3828"/></linearGradient><linearGradient id="gs-legs" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#7a3350"/><stop offset="1" stop-color="#4a1828"/></linearGradient><linearGradient id="gs-legsFar" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#5a2236"/><stop offset="1" stop-color="#33101c"/></linearGradient><linearGradient id="gs-top" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#f1c9d3"/><stop offset="1" stop-color="#c98fa0"/></linearGradient><linearGradient id="gs-hair" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#40343a"/><stop offset="1" stop-color="#141012"/></linearGradient><linearGradient id="gs-shoe" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d8d0d4"/></linearGradient><linearGradient id="gs-shoeFar" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#ebe5e8"/><stop offset="1" stop-color="#bfb5ba"/></linearGradient><linearGradient id="gs-iron" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#575055"/><stop offset="1" stop-color="#1c181a"/></linearGradient><linearGradient id="gs-wood" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#ddb994"/><stop offset="1" stop-color="#a47a58"/></linearGradient><linearGradient id="gs-pad" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#7a3350"/><stop offset="1" stop-color="#4a1828"/></linearGradient><linearGradient id="gs-mat" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="#efd7df"/><stop offset="1" stop-color="#d3adba"/></linearGradient><linearGradient id="gs-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf6"/><stop offset="1" stop-color="#f3e7df"/></linearGradient><linearGradient id="gs-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8d5c1"/><stop offset="1" stop-color="#d6bca3"/></linearGradient><linearGradient id="gs-beam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><linearGradient id="gs-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fae7e"/><stop offset="1" stop-color="#4f7346"/></linearGradient><filter id="gsGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter><filter id="gsSoft" x="-30%" y="-200%" width="160%" height="500%"><feGaussianBlur stdDeviation="2.4"/></filter><filter id="gsBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter></defs></svg>`;
function ensureDefs() { if (!document.getElementById('gs-defs')) document.body.insertAdjacentHTML('beforeend', DEFS_HTML); }
const SCENE = `<rect width="240" height="220" fill="url(#gs-wall)"/><g opacity=".55"><rect x="14" y="10" width="46" height="70" rx="2" fill="#fff"/><rect x="14" y="10" width="46" height="70" rx="2" fill="none" stroke="#eadfd8" stroke-width="2"/><line x1="37" y1="10" x2="37" y2="80" stroke="#eadfd8" stroke-width="1.6"/><line x1="14" y1="45" x2="60" y2="45" stroke="#eadfd8" stroke-width="1.6"/></g><path d="M14 80 L60 80 L150 196 L40 196 Z" fill="url(#gs-beam)" opacity=".35" filter="url(#gsBlur)"/><rect x="0" y="${GROUND - 14}" width="240" height="5" fill="#fbf6f2"/><rect x="0" y="${GROUND - 9.5}" width="240" height="1" fill="#e4d6cc"/><rect x="0" y="${GROUND - 9}" width="240" height="40" fill="url(#gs-floor)"/><g stroke="#cdb196" stroke-width=".5" opacity=".6"><line x1="0" y1="${GROUND + 4}" x2="240" y2="${GROUND + 4}"/><line x1="0" y1="${GROUND + 11}" x2="240" y2="${GROUND + 11}"/></g><g opacity=".9"><ellipse cx="222" cy="150" rx="4.2" ry="11" transform="rotate(-28 222 150)" fill="url(#gs-leaf)"/><ellipse cx="229" cy="146" rx="4.2" ry="11" transform="rotate(8 229 146)" fill="url(#gs-leaf)"/><ellipse cx="234" cy="152" rx="4.2" ry="11" transform="rotate(36 234 152)" fill="url(#gs-leaf)"/><ellipse cx="218" cy="160" rx="4.2" ry="11" transform="rotate(-55 218 160)" fill="url(#gs-leaf)"/><ellipse cx="238" cy="162" rx="4.2" ry="11" transform="rotate(60 238 162)" fill="url(#gs-leaf)"/><ellipse cx="226" cy="140" rx="4.2" ry="11" transform="rotate(-6 226 140)" fill="url(#gs-leaf)"/><path d="M216 ${GROUND - 4} L219 168 L237 168 L240 ${GROUND - 4} Z" fill="#f4eee9" stroke="#e2d6cd" stroke-width=".8"/></g>`;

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
  if (el.dataset.fit === 'bottom') { svg.setAttribute('preserveAspectRatio', 'xMidYMax slice'); svg.style.height = '100%'; }
  ensureDefs();
  svg.innerHTML = SCENE + '<g></g>';
  const fig = svg.lastChild;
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
    fig.innerHTML = svgFor(move, acc);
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
