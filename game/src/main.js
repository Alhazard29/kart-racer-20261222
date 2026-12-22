// Turbo Tiki Kart Grand Prix — a top-down kart racer in plain canvas + WebAudio.
// 3 tracks, 8 racers, 3 laps: drift-boost, item boxes, bananas, stars, boost pads,
// live standings, minimap, countdown, results. No libraries, no network, seeded RNG.
'use strict';

const W = 1280, H = 720, TAU = Math.PI * 2;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function mulberry(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const fmtTime = (s) => { if (!isFinite(s)) return '--:--.-'; const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');

// ---------------------------------------------------------------- tracks
const TRACKS = [
  { name: 'Palm Bay Circuit', sub: 'Sunset beach loop', width: 176, seed: 1101,
    sky: ['#ffd98a', '#ff9e64'], ground: '#f2d492', ground2: '#e8c67e', water: '#2fb3c9',
    road: '#4a4f5e', shoulder: '#c96f4a', decor: 'palm', kerbA: '#e63946', kerbB: '#fff6ea',
    pts: [[0,-820],[720,-780],[1180,-430],[990,40],[1280,540],[770,880],[130,770],[-430,960],[-1080,650],[-920,70],[-1280,-390],[-710,-830]] },
  { name: 'Neon Harbor', sub: 'Night docks & chicanes', width: 158, seed: 2202,
    sky: ['#141b3d', '#232a5e'], ground: '#232946', ground2: '#1c2138', water: '#123a5e',
    road: '#333a52', shoulder: '#00c2a8', decor: 'lamp', kerbA: '#ff2e88', kerbB: '#e8f6ff',
    pts: [[0,-760],[560,-700],[900,-980],[1330,-620],[1050,-120],[1330,330],[900,700],[420,430],[-60,820],[-620,560],[-1040,880],[-1300,300],[-980,-160],[-1240,-640],[-620,-900]] },
  { name: 'Cactus Canyon', sub: 'Long desert sweeps', width: 190, seed: 3303,
    sky: ['#ffe3b3', '#f7b267'], ground: '#e9b872', ground2: '#dd9f52', water: '#c96f4a',
    road: '#5d4a3a', shoulder: '#a85732', decor: 'cactus', kerbA: '#f4f1de', kerbB: '#bc4749',
    pts: [[0,-900],[820,-860],[1400,-480],[1150,120],[1480,700],[820,1020],[80,860],[-560,1080],[-1250,760],[-1050,60],[-1420,-520],[-780,-950]] },
];
const RACERS = [
  { name: 'YOU', color: '#00c2a8', dark: '#00796b', helmet: '#fff3b0' },
  { name: 'Mango', color: '#ff9f1c', dark: '#c96f00', helmet: '#ffffff' },
  { name: 'Pepper', color: '#e63946', dark: '#a41623', helmet: '#ffe5d9' },
  { name: 'Coco', color: '#8a5a2b', dark: '#5e3c1a', helmet: '#f1fa8c' },
  { name: 'Ziggy', color: '#8338ec', dark: '#5a1fb8', helmet: '#caf0f8' },
  { name: 'Ruby', color: '#ff2e88', dark: '#b3125e', helmet: '#ffffff' },
  { name: 'Bolt', color: '#3a86ff', dark: '#1d4fa1', helmet: '#ffd60a' },
  { name: 'Fern', color: '#43aa3f', dark: '#2a6e27', helmet: '#fefae0' },
];
const DIFFS = [{ name: 'Rookie', ai: 0.88 }, { name: 'Pro', ai: 0.962 }, { name: 'Legend', ai: 1.022 }];
const LAPS = 3, STEP = 1 / 60;

// Catmull-Rom closed spline -> sampled centreline with tangents.
function buildTrack(def) {
  const P = def.pts, per = 44, pts = [];
  for (let i = 0; i < P.length; i++) {
    const p0 = P[(i - 1 + P.length) % P.length], p1 = P[i], p2 = P[(i + 1) % P.length], p3 = P[(i + 2) % P.length];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      pts.push({
        x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
  const n = pts.length;
  let length = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], c = pts[(i - 1 + n) % n];
    const dx = b.x - c.x, dy = b.y - c.y, m = Math.hypot(dx, dy) || 1;
    a.tx = dx / m; a.ty = dy / m; a.nx = -a.ty; a.ny = a.tx;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  // curvature ahead, for AI braking + racing-line offsets
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 46) % n];
    a.curve = Math.abs(angDiff(Math.atan2(b.ty, b.tx), Math.atan2(a.ty, a.tx)));
  }
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { def, pts, n, length, width: def.width,
    minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
function pointAt(track, idx, lane = 0) {
  const n = track.n, i = ((Math.round(idx) % n) + n) % n, p = track.pts[i];
  return { x: p.x + p.nx * lane, y: p.y + p.ny * lane, angle: Math.atan2(p.ty, p.tx), p, i };
}

// ---------------------------------------------------------------- state
const G = {
  screen: 'title', // title | countdown | race | finish
  trackIdx: 0, diffIdx: 1, track: null, karts: [], player: null,
  time: 0, raceTime: 0, countT: 0, finishT: 0, paused: false, help: false,
  boxes: [], pads: [], bananas: [], particles: [], skids: [], decor: [], patches: [],
  message: '', messageT: 0, shake: 0, cam: { x: 0, y: 0, zoom: 1 }, demo: true,
  rng: mulberry(7), muted: false, bestLap: Infinity, lastLap: 0, lapStart: 0,
};
const keys = { left: false, right: false, gas: false, brake: false, drift: false, item: false };
let itemQueued = false;

function makeKart(i, gridPos) {
  const track = G.track, row = Math.floor(gridPos / 2), lane = (gridPos % 2 === 0 ? -1 : 1) * track.width * 0.24;
  const back = 30 + row * 23; // samples behind the start line
  const at = pointAt(track, -back, lane);
  return {
    id: i, ...RACERS[i], isPlayer: i === 0, x: at.x, y: at.y, angle: at.angle,
    vx: 0, vy: 0, idx: at.i, total: -back, lap: 1, finished: false, finishTime: 0,
    skill: i === 0 ? 1 : 0.94 + G.rng() * 0.09, lanePref: (G.rng() - 0.5) * track.width * 0.55,
    wobble: G.rng() * TAU, item: null, itemT: 0, boostT: 0, starT: 0, spinT: 0,
    drifting: false, driftCharge: 0, offroad: false, distC: 0, wrongT: 0, pos: gridPos + 1,
    aiItemT: 2 + G.rng() * 5, stuckT: 0, lapTimes: [],
  };
}

function resetRace(demo) {
  G.track = buildTrack(TRACKS[G.trackIdx]);
  G.rng = mulberry(TRACKS[G.trackIdx].seed + G.diffIdx * 131);
  G.demo = !!demo; G.raceTime = 0; G.finishT = 0; G.paused = false;
  G.bananas = []; G.particles = []; G.skids = []; G.message = ''; G.messageT = 0;
  G.bestLap = Infinity; G.lastLap = 0; G.lapStart = 0;
  // grid: player starts 4th, AI shuffled around them
  const order = [1, 2, 3, 0, 4, 5, 6, 7];
  G.karts = order.map((racer, grid) => makeKart(racer, grid));
  G.karts.sort((a, b) => a.id - b.id);
  G.player = G.karts[0];
  const n = G.track.n, w = G.track.width;
  G.boxes = [];
  for (const f of [0.16, 0.38, 0.58, 0.82]) for (const lane of [-0.28, 0, 0.28]) {
    const at = pointAt(G.track, f * n, lane * w);
    G.boxes.push({ x: at.x, y: at.y, idx: at.i, active: true, respawn: 0, phase: G.rng() * TAU });
  }
  G.pads = [];
  for (const f of [0.07, 0.29, 0.5, 0.7, 0.93]) {
    const at = pointAt(G.track, f * n, (G.rng() - 0.5) * w * 0.4);
    G.pads.push({ x: at.x, y: at.y, angle: at.angle, idx: at.i });
  }
  buildDecor();
  updatePositions();
  const c = demo ? overviewCam() : { x: G.player.x, y: G.player.y, zoom: 1.02 };
  G.cam = { ...c };
}
function overviewCam() {
  const t = G.track, zw = W / (t.maxX - t.minX + 420), zh = H / (t.maxY - t.minY + 420);
  return { x: (t.minX + t.maxX) / 2, y: (t.minY + t.maxY) / 2, zoom: Math.min(zw, zh) };
}
function buildDecor() {
  const rng = mulberry(TRACKS[G.trackIdx].seed * 3 + 5), t = G.track;
  G.decor = []; G.patches = [];
  for (let i = 0; i < 18; i++) G.patches.push({ x: t.minX + rng() * (t.maxX - t.minX), y: t.minY + rng() * (t.maxY - t.minY), r: 120 + rng() * 260, a: 0.05 + rng() * 0.07 });
  let tries = 0;
  while (G.decor.length < 240 && tries++ < 4000) {
    const x = t.minX - 260 + rng() * (t.maxX - t.minX + 520), y = t.minY - 260 + rng() * (t.maxY - t.minY + 520);
    let clear = true;
    for (let i = 0; i < t.n; i += 6) { const p = t.pts[i]; if ((p.x - x) ** 2 + (p.y - y) ** 2 < (t.width * 0.98) ** 2) { clear = false; break; } }
    if (clear) G.decor.push({ x, y, s: 0.7 + rng() * 0.9, r: rng() * TAU, v: rng() });
  }
}

// nearest centreline sample, searched in a window around the kart's last index
function locate(k) {
  const t = G.track, n = t.n;
  let best = k.idx, bestD = Infinity;
  for (let o = -70; o <= 70; o += 2) {
    const i = ((k.idx + o) % n + n) % n, p = t.pts[i];
    const d = (p.x - k.x) ** 2 + (p.y - k.y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  for (let o = -2; o <= 2; o++) {
    const i = ((best + o) % n + n) % n, p = t.pts[i];
    const d = (p.x - k.x) ** 2 + (p.y - k.y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  let delta = best - k.idx;
  if (delta > n / 2) delta -= n; if (delta < -n / 2) delta += n;
  k.total += delta; k.idx = best; k.distC = Math.sqrt(bestD);
  k.offroad = k.distC > t.width / 2 - 6;
}
function updatePositions() {
  const sorted = [...G.karts].sort((a, b) =>
    (a.finished && b.finished) ? a.finishTime - b.finishTime :
    a.finished ? -1 : b.finished ? 1 : b.total - a.total);
  sorted.forEach((k, i) => k.pos = i + 1);
  return sorted;
}
function say(msg, secs = 2.2) { G.message = msg; G.messageT = secs; }

// ---------------------------------------------------------------- driving
// control = {steer:-1..1, gas:bool, brake:bool, drift:bool}
function driveKart(k, c, dt) {
  const fx = Math.cos(k.angle), fy = Math.sin(k.angle);
  let vf = k.vx * fx + k.vy * fy;              // forward speed
  let vl = -k.vx * fy + k.vy * fx;             // lateral (slide) speed
  const boosting = k.boostT > 0 || k.starT > 0;
  let maxSpeed = 438 * (k.isPlayer ? 1 : k.skill * DIFFS[G.diffIdx].ai * (k.rubber || 1));
  if (boosting) maxSpeed += 150;
  if (k.offroad && !boosting) maxSpeed = Math.min(maxSpeed, 205);

  if (k.spinT > 0) {
    k.spinT -= dt; k.angle += dt * 11; vf *= Math.pow(0.12, dt); vl *= Math.pow(0.12, dt);
  } else {
    // steering: needs some speed, sharper while drifting
    const speedFac = clamp(Math.abs(vf) / 130, 0, 1) * (vf < 0 ? -1 : 1);
    const wantDrift = c.drift && Math.abs(c.steer) > 0.2 && vf > 190;
    if (wantDrift && !k.drifting) { k.drifting = true; k.driftCharge = 0; }
    if (k.drifting) {
      if (!c.drift || vf < 130) { // release -> boost payoff
        if (k.driftCharge > 0.45) { k.boostT = Math.max(k.boostT, 0.55 + k.driftCharge * 0.75); if (k.isPlayer) { sfx('boost'); say('DRIFT BOOST!', 1.1); } }
        k.drifting = false; k.driftCharge = 0;
      } else k.driftCharge = Math.min(1.4, k.driftCharge + dt * (0.55 + Math.abs(c.steer) * 0.5));
    }
    k.angle += c.steer * (k.drifting ? 3.15 : 2.25) * speedFac * dt;
    if (c.gas) vf += (boosting ? 560 : 385) * dt * (1 - clamp(vf / (maxSpeed * 1.25), 0, 0.85));
    if (c.brake) vf -= (vf > 12 ? 620 : 240) * dt; // brake, then reverse
    vf = clamp(vf, -135, maxSpeed + 90);
  }
  // grip: kill lateral slide (much less while drifting), drag + rolling resistance
  const grip = k.drifting ? 1.7 : 8.5;
  vl *= Math.exp(-grip * dt);
  vf *= Math.exp(-(k.offroad ? 0.85 : 0.16) * dt);
  if (!c.gas && !boosting) vf *= Math.exp(-0.35 * dt);
  const nfx = Math.cos(k.angle), nfy = Math.sin(k.angle);
  k.vx = nfx * vf - nfy * vl; k.vy = nfy * vf + nfx * vl;
  k.x += k.vx * dt; k.y += k.vy * dt;
  k.speed = vf;
  if (k.boostT > 0) k.boostT -= dt;
  if (k.starT > 0) k.starT -= dt;
  // soft barrier well outside the kerbs keeps everyone in the world
  const limit = G.track.width / 2 + 130;
  if (k.distC > limit) {
    const p = G.track.pts[k.idx], dx = k.x - p.x, dy = k.y - p.y, d = Math.hypot(dx, dy) || 1;
    k.x = p.x + dx / d * limit; k.y = p.y + dy / d * limit;
    const out = k.vx * dx / d + k.vy * dy / d;
    if (out > 0) { k.vx -= out * dx / d; k.vy -= out * dy / d; }
  }
  if (k.drifting && Math.abs(vl) > 40 && G.particles.length < 420)
    G.particles.push({ x: k.x - nfx * 16, y: k.y - nfy * 16, vx: -k.vx * 0.15 + (G.rng() - 0.5) * 40, vy: -k.vy * 0.15 + (G.rng() - 0.5) * 40, life: 0.55, max: 0.55, r: 7 + G.rng() * 9, col: 'smoke' });
  if (boosting && G.particles.length < 420)
    G.particles.push({ x: k.x - nfx * 24, y: k.y - nfy * 24, vx: -nfx * 190, vy: -nfy * 190, life: 0.3, max: 0.3, r: 9 + G.rng() * 8, col: k.starT > 0 ? 'star' : 'flame' });
  if ((k.drifting || Math.abs(vl) > 150) && Math.abs(vf) > 120) {
    G.skids.push({ x: k.x, y: k.y, a: k.angle, life: 4 });
    if (G.skids.length > 500) G.skids.splice(0, 60);
  }
}

function aiControl(k, dt) {
  const t = G.track;
  const look = 17 + Math.abs(k.speed || 0) * 0.062;
  // racing line: swing to the outside before a bend, clip the inside through it
  const ahead = t.pts[(k.idx + 52) % t.n];
  const bendSide = Math.sign(angDiff(Math.atan2(ahead.ty, ahead.tx), Math.atan2(t.pts[k.idx].ty, t.pts[k.idx].tx))) || 1;
  let lane = k.lanePref * 0.4 + Math.sin(G.time * 0.35 + k.wobble) * 10 - bendSide * ahead.curve * t.width * 0.24;
  lane = clamp(lane, -t.width * 0.36, t.width * 0.36);
  // dodge bananas just ahead
  for (const b of G.bananas) {
    const dx = b.x - k.x, dy = b.y - k.y;
    if (dx * dx + dy * dy < 130 * 130 && dx * Math.cos(k.angle) + dy * Math.sin(k.angle) > 0) lane += (lane > 0 ? -1 : 1) * 46;
  }
  // overtake: shift lane away from a kart directly ahead
  for (const o of G.karts) {
    if (o === k) continue;
    const dx = o.x - k.x, dy = o.y - k.y, d2 = dx * dx + dy * dy;
    if (d2 < 110 * 110 && dx * Math.cos(k.angle) + dy * Math.sin(k.angle) > 30)
      lane = clamp(lane + (lane >= 0 ? -1 : 1) * 34, -t.width * 0.38, t.width * 0.38);
  }
  const target = pointAt(t, k.idx + look, lane);
  const want = Math.atan2(target.y - k.y, target.x - k.x);
  const diff = angDiff(want, k.angle);
  const curve = Math.max(t.pts[(k.idx + 30) % t.n].curve, ahead.curve);
  const cornerSpeed = clamp(438 - curve * 345, 152, 438) + (k.isPlayer ? 22 : 0);
  const spd = k.speed || 0;
  // recovery: a slow or beached kart always drives toward the racing line again
  const gas = spd < 70 || spd < cornerSpeed + 60 || Math.abs(diff) < 0.4;
  // items: boost on straights, banana when chased, star when behind
  k.aiItemT -= dt;
  if (k.item && k.aiItemT <= 0 && !G.demo) {
    if (k.item === 'boost' && curve < 0.35) useItem(k);
    else if (k.item === 'banana' && G.karts.some(o => o !== k && k.total - o.total > 0 && k.total - o.total < 40)) useItem(k);
    else if (k.item === 'star' && k.pos >= 5) useItem(k);
    else if (k.aiItemT < -6) useItem(k);
  }
  // rubber-banding keeps the pack honest but beatable
  const gap = G.player ? (k.total - G.player.total) : 0;
  k.rubber = G.demo ? 1 : clamp(1 - gap / 2600, 0.94, 1.05);
  return { steer: clamp(diff * 3.1, -1, 1), gas, brake: (k.speed || 0) > cornerSpeed + 70 && curve > 0.45,
           drift: Math.abs(diff) > 0.42 && (k.speed || 0) > 300 && curve > 0.5 };
}
function playerControl() {
  return { steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), gas: keys.gas, brake: keys.brake, drift: keys.drift };
}

// ---------------------------------------------------------------- items
const ITEMS = { boost: { icon: '»', label: 'Turbo' }, banana: { icon: '◐', label: 'Banana' }, star: { icon: '★', label: 'Star' } };
function grantItem(k) {
  const r = G.rng();
  // trailing racers draw stronger items, leaders mostly bananas
  k.item = k.pos <= 2 ? (r < 0.62 ? 'banana' : 'boost') : k.pos <= 5 ? (r < 0.45 ? 'boost' : r < 0.8 ? 'banana' : 'star') : (r < 0.42 ? 'star' : 'boost');
  k.aiItemT = 1.5 + G.rng() * 4;
  if (k.isPlayer && !G.demo) { sfx('pickup'); say(ITEMS[k.item].label + ' — Space to use', 1.4); }
}
function useItem(k) {
  if (!k.item || k.finished) return;
  if (k.item === 'boost') { k.boostT = Math.max(k.boostT, 1.5); if (k.isPlayer) sfx('boost'); }
  else if (k.item === 'star') { k.starT = 5; if (k.isPlayer) sfx('star'); }
  else G.bananas.push({ x: k.x - Math.cos(k.angle) * 34, y: k.y - Math.sin(k.angle) * 34, owner: k.id, armT: 0.8 });
  k.item = null;
}
function spinOut(k, byStar) {
  if (k.starT > 0 || k.spinT > 0) return;
  k.spinT = byStar ? 1.1 : 1.35; k.drifting = false; k.driftCharge = 0;
  for (let i = 0; i < 14; i++) G.particles.push({ x: k.x, y: k.y, vx: (G.rng() - 0.5) * 260, vy: (G.rng() - 0.5) * 260, life: 0.5, max: 0.5, r: 5 + G.rng() * 6, col: 'spark' });
  if (k.isPlayer) { sfx('crash'); G.shake = 9; say(byStar ? 'STAR HIT!' : 'BANANA! 🍌', 1.4); }
  else if (Math.hypot(k.x - G.player.x, k.y - G.player.y) < 520) sfx('crash');
}

function stepRace(dt, autopilotPlayer) {
  G.time += dt;
  if (G.screen === 'race' || G.screen === 'finish') G.raceTime += dt;
  for (const k of G.karts) {
    const c = (k.isPlayer && !autopilotPlayer && !G.demo) ? playerControl() : aiControl(k, dt);
    if (k.isPlayer && itemQueued) { useItem(k); itemQueued = false; }
    const prevLap = Math.floor(k.total / G.track.n);
    driveKart(k, c, dt);
    locate(k);
    const lapNow = Math.floor(k.total / G.track.n);
    if (lapNow > prevLap && lapNow >= 1 && lapNow <= LAPS && !k.finished) {
      k.lap = lapNow + 1;
      if (k.isPlayer && !G.demo) {
        G.lastLap = G.raceTime - G.lapStart; G.lapStart = G.raceTime;
        if (G.lastLap > 5) G.bestLap = Math.min(G.bestLap, G.lastLap);
        if (lapNow === LAPS - 1) { say('FINAL LAP!', 2.4); sfx('lap'); }
        else if (lapNow < LAPS) { say('Lap ' + (lapNow + 1) + '  ·  ' + fmtTime(G.lastLap), 2); sfx('lap'); }
      }
    }
    if (!k.finished && k.total >= LAPS * G.track.n) {
      k.finished = true; k.finishTime = G.raceTime;
      if (k.isPlayer && !G.demo && G.screen === 'race') {
        G.screen = 'finish'; G.finishT = 0; sfx('fanfare');
        say(ordinal(k.pos) + ' PLACE!', 3);
        for (let i = 0; i < 90; i++) G.particles.push({ x: k.x + (G.rng() - 0.5) * 320, y: k.y - 120 - G.rng() * 160, vx: (G.rng() - 0.5) * 90, vy: 60 + G.rng() * 130, life: 2.2, max: 2.2, r: 4 + G.rng() * 5, col: 'confetti', hue: G.rng() * 360 });
      }
    }
    // wrong-way detection for the player
    if (k.isPlayer) {
      const p = G.track.pts[k.idx];
      const along = k.vx * p.tx + k.vy * p.ty;
      k.wrongT = (along < -60 && G.screen === 'race') ? k.wrongT + dt : 0;
    }
  }
  // kart-vs-kart bumps
  for (let i = 0; i < G.karts.length; i++) for (let j = i + 1; j < G.karts.length; j++) {
    const a = G.karts[i], b = G.karts[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 > 44 * 44 || d2 === 0) continue;
    const d = Math.sqrt(d2), push = (44 - d) / 2, ux = dx / d, uy = dy / d;
    a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
    if (a.starT > 0) spinOut(b, true); else if (b.starT > 0) spinOut(a, true);
    else {
      // exchange only the closing velocity along the contact normal (a gentle
      // shove), never a per-step speed tax that would freeze a touching pack
      const closing = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
      if (closing > 0) {
        const imp = closing * 0.42;
        a.vx -= imp * ux; a.vy -= imp * uy; b.vx += imp * ux; b.vy += imp * uy;
        if ((a.isPlayer || b.isPlayer) && closing > 150) { sfx('crash'); G.shake = Math.max(G.shake, 5); }
      }
    }
  }
  // pickups
  for (const box of G.boxes) {
    if (!box.active) { box.respawn -= dt; if (box.respawn <= 0) box.active = true; continue; }
    for (const k of G.karts) if (!k.item && Math.hypot(k.x - box.x, k.y - box.y) < 40) {
      grantItem(k); box.active = false; box.respawn = 6; break;
    }
  }
  for (const pad of G.pads) for (const k of G.karts)
    if (Math.hypot(k.x - pad.x, k.y - pad.y) < 46 && k.boostT < 0.55) { k.boostT = 0.95; if (k.isPlayer && !G.demo) sfx('boost'); }
  for (let i = G.bananas.length - 1; i >= 0; i--) {
    const b = G.bananas[i]; b.armT -= dt;
    for (const k of G.karts) {
      if (b.armT > 0 && k.id === b.owner) continue;
      if (Math.hypot(k.x - b.x, k.y - b.y) < 30) { spinOut(k, false); G.bananas.splice(i, 1); break; }
    }
  }
  for (let i = G.particles.length - 1; i >= 0; i--) { const p = G.particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.life <= 0) G.particles.splice(i, 1); }
  for (let i = G.skids.length - 1; i >= 0; i--) { G.skids[i].life -= dt; if (G.skids[i].life <= 0) G.skids.splice(i, 1); }
  if (G.messageT > 0) G.messageT -= dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
  updatePositions();
  // camera
  const p = G.player;
  if (G.screen === 'title') { const o = overviewCam(); G.cam.x = lerp(G.cam.x, o.x, 0.04); G.cam.y = lerp(G.cam.y, o.y, 0.04); G.cam.zoom = lerp(G.cam.zoom, o.zoom, 0.04); }
  else {
    const look = 0.32, tx = p.x + p.vx * look, ty = p.y + p.vy * look;
    G.cam.x = lerp(G.cam.x, tx, 1 - Math.exp(-5 * dt)); G.cam.y = lerp(G.cam.y, ty, 1 - Math.exp(-5 * dt));
    G.cam.zoom = lerp(G.cam.zoom, 1.06 - clamp(Math.abs(p.speed || 0) / 2600, 0, 0.17), 1 - Math.exp(-2.5 * dt));
  }
}

// ---------------------------------------------------------------- audio (synth only)
let AC = null, engine = null;
function audio() {
  if (AC || SHOT) return AC;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const osc = AC.createOscillator(), osc2 = AC.createOscillator(), gain = AC.createGain(), filt = AC.createBiquadFilter();
    osc.type = 'sawtooth'; osc2.type = 'square'; filt.type = 'lowpass'; filt.frequency.value = 700; gain.gain.value = 0;
    osc.connect(filt); osc2.connect(filt); filt.connect(gain); gain.connect(AC.destination);
    osc.start(); osc2.start(); engine = { osc, osc2, gain };
  } catch (e) { AC = null; }
  return AC;
}
function tone(freq, dur, type = 'sine', vol = 0.16, slide = 0) {
  if (!audio() || G.muted) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
function sfx(name) {
  if (SHOT || G.muted) return;
  if (name === 'count') tone(440, 0.16, 'square', 0.14);
  else if (name === 'go') tone(880, 0.45, 'square', 0.18);
  else if (name === 'pickup') { tone(660, 0.1, 'triangle', 0.16); setTimeout(() => tone(990, 0.14, 'triangle', 0.16), 70); }
  else if (name === 'boost') tone(240, 0.4, 'sawtooth', 0.1, 620);
  else if (name === 'star') [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'triangle', 0.15), i * 80));
  else if (name === 'crash') tone(160, 0.3, 'square', 0.16, -110);
  else if (name === 'lap') { tone(784, 0.14, 'triangle', 0.16); setTimeout(() => tone(1046, 0.2, 'triangle', 0.16), 110); }
  else if (name === 'fanfare') [523, 659, 784, 1046, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.26, 'triangle', 0.18), i * 140));
}
function engineSound() {
  if (!engine || G.muted || G.screen === 'title') { if (engine) engine.gain.gain.value = 0; return; }
  const sp = Math.abs(G.player.speed || 0);
  engine.osc.frequency.value = 62 + sp * 0.34; engine.osc2.frequency.value = 31 + sp * 0.17;
  engine.gain.gain.value = G.paused ? 0 : 0.028 + clamp(sp / 500, 0, 1) * 0.03;
}

// ---------------------------------------------------------------- rendering
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function text(str, x, y, size, col, align = 'center', weight = 900, font = 'Arial') {
  ctx.font = weight + ' ' + size + 'px ' + font + ', Arial, sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = 'rgba(8,12,26,0.72)';
  ctx.strokeText(str, x, y); ctx.fillStyle = col; ctx.fillText(str, x, y);
}
function drawDecor(d, def) {
  ctx.save(); ctx.translate(d.x, d.y); ctx.scale(d.s, d.s);
  ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.beginPath(); ctx.ellipse(7, 9, 26, 10, 0, 0, TAU); ctx.fill();
  if (def.decor === 'palm') {
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(0, 12); ctx.quadraticCurveTo(6, -8, 12, -22); ctx.stroke();
    ctx.strokeStyle = d.v > 0.5 ? '#2e9e5b' : '#37b24d'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) { const a = d.r + i * TAU / 6; ctx.beginPath(); ctx.moveTo(12, -22); ctx.quadraticCurveTo(12 + Math.cos(a) * 24, -22 + Math.sin(a) * 24 - 8, 12 + Math.cos(a) * 40, -22 + Math.sin(a) * 40 + 8); ctx.stroke(); }
    ctx.fillStyle = '#6d4c2f'; ctx.beginPath(); ctx.arc(8, -18, 5, 0, TAU); ctx.arc(17, -16, 5, 0, TAU); ctx.fill();
  } else if (def.decor === 'lamp') {
    ctx.fillStyle = '#39406b'; rr(-16, -12, 32, 24, 4); ctx.fill();
    ctx.fillStyle = d.v > 0.5 ? '#ff2e88' : '#00c2ff'; ctx.globalAlpha = 0.85; rr(-16, -12, 32, 6, 3); ctx.fill(); ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 52);
    g.addColorStop(0, 'rgba(255,230,150,0.5)'); g.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 52, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe69a'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
  } else {
    ctx.strokeStyle = '#2f7d4f'; ctx.lineWidth = 11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 16); ctx.lineTo(0, -26); ctx.stroke();
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(-16, -6); ctx.lineTo(-16, -20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(16, 2); ctx.lineTo(16, -14); ctx.stroke();
    ctx.fillStyle = '#ff8fab'; ctx.beginPath(); ctx.arc(0, -30, 5, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function drawKart(k) {
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(4, 7, 27, 17, k.angle, 0, TAU); ctx.fill();
  ctx.rotate(k.angle);
  // wheels
  ctx.fillStyle = '#14161f';
  for (const [wx, wy] of [[14, -17], [14, 17], [-15, -18], [-15, 18]]) { rr(wx - 8, wy - 5, 16, 10, 4); ctx.fill(); }
  ctx.fillStyle = '#9aa3b2';
  for (const [wx, wy] of [[14, -17], [14, 17], [-15, -18], [-15, 18]]) { ctx.beginPath(); ctx.arc(wx, wy, 3.4, 0, TAU); ctx.fill(); }
  // body
  const grad = ctx.createLinearGradient(-24, 0, 28, 0);
  grad.addColorStop(0, k.dark); grad.addColorStop(0.55, k.color); grad.addColorStop(1, k.color);
  ctx.fillStyle = grad; rr(-24, -15, 50, 30, 11); ctx.fill();
  ctx.strokeStyle = 'rgba(8,12,26,0.55)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = k.dark; rr(12, -10, 17, 20, 8); ctx.fill();               // nose cone
  ctx.fillStyle = '#ffffff'; rr(-6, -15, 9, 30, 4); ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1; // stripe
  ctx.fillStyle = k.dark; rr(-27, -19, 8, 38, 4); ctx.fill();               // spoiler
  ctx.fillStyle = '#1c2030'; rr(-16, -10, 17, 20, 7); ctx.fill();           // seat
  // driver
  ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(-6, 0, 10, 0, TAU); ctx.fill(); // shoulders
  ctx.fillStyle = k.helmet; ctx.beginPath(); ctx.arc(-4, 0, 8.6, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(8,12,26,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#14213d'; rr(0, -6.4, 6.5, 12.8, 3); ctx.fill();          // visor
  ctx.fillStyle = k.color; rr(-12, -2.4, 8, 4.8, 2); ctx.fill();             // helmet stripe
  if (k.starT > 0) {
    ctx.strokeStyle = 'rgba(255,214,10,' + (0.55 + 0.4 * Math.sin(G.time * 14)) + ')'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 33 + Math.sin(G.time * 10) * 3, 0, TAU); ctx.stroke();
  }
  ctx.restore();
  if (!k.isPlayer && G.screen !== 'title') text(k.name, k.x, k.y - 36, 14, '#ffffff');
  if (k.isPlayer && G.screen !== 'title') {
    const bob = Math.sin(G.time * 6) * 4;
    ctx.fillStyle = '#ffd60a'; ctx.strokeStyle = 'rgba(8,12,26,0.8)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(k.x, k.y - 40 + bob); ctx.lineTo(k.x - 11, k.y - 58 + bob); ctx.lineTo(k.x + 11, k.y - 58 + bob); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}
function drawWorld() {
  const t = G.track, def = t.def;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, def.sky[0]); g.addColorStop(1, def.sky[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save();
  const shx = G.shake ? (G.rng() - 0.5) * G.shake : 0, shy = G.shake ? (G.rng() - 0.5) * G.shake : 0;
  ctx.translate(W / 2 + shx, H / 2 + shy); ctx.scale(G.cam.zoom, G.cam.zoom); ctx.translate(-G.cam.x, -G.cam.y);
  // ground slab + patches (view-culled roughly by the slab bounds)
  ctx.fillStyle = def.ground;
  rr(t.minX - 700, t.minY - 700, (t.maxX - t.minX) + 1400, (t.maxY - t.minY) + 1400, 160); ctx.fill();
  for (const p of G.patches) { ctx.globalAlpha = p.a; ctx.fillStyle = def.water; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r, p.r * 0.55, p.x * 0.01, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.fillStyle = def.ground2;
  for (let i = 0; i < G.decor.length; i += 3) { const d = G.decor[i]; ctx.beginPath(); ctx.ellipse(d.x + 40, d.y + 30, 34 * d.s, 15 * d.s, d.r, 0, TAU); ctx.fill(); }
  const view = { x0: G.cam.x - W / G.cam.zoom * 0.62, x1: G.cam.x + W / G.cam.zoom * 0.62, y0: G.cam.y - H / G.cam.zoom * 0.62, y1: G.cam.y + H / G.cam.zoom * 0.62 };
  const inView = (x, y, m = 90) => x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;
  for (const d of G.decor) if (inView(d.x, d.y)) drawDecor(d, def);
  // skid marks under the road paint edges but over asphalt: draw after road below via queue
  // road layers
  const path = (from, to) => { ctx.beginPath(); for (let i = from; i <= to; i++) { const p = t.pts[((i % t.n) + t.n) % t.n]; i === from ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); } };
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = def.shoulder; ctx.lineWidth = t.width + 34; path(0, t.n); ctx.stroke();
  for (let i = 0; i < t.n; i += 7) { ctx.strokeStyle = (Math.floor(i / 7) % 2) ? def.kerbA : def.kerbB; ctx.lineWidth = t.width + 15; path(i, i + 7); ctx.stroke(); }
  ctx.strokeStyle = def.road; ctx.lineWidth = t.width; path(0, t.n); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = t.width * 0.62; path(0, t.n); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 5; ctx.setLineDash([26, 30]); path(0, t.n); ctx.stroke(); ctx.setLineDash([]);
  for (const s of G.skids) if (inView(s.x, s.y, 40)) { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.globalAlpha = clamp(s.life / 4, 0, 0.5); ctx.fillStyle = '#10121a'; rr(-16, -15, 30, 6, 3); ctx.fill(); rr(-16, 9, 30, 6, 3); ctx.fill(); ctx.restore(); }
  ctx.globalAlpha = 1;
  // start/finish checker band
  const s0 = t.pts[0];
  ctx.save(); ctx.translate(s0.x, s0.y); ctx.rotate(Math.atan2(s0.ty, s0.tx));
  const cell = t.width / 8;
  for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) { ctx.fillStyle = (r + c) % 2 ? '#11131c' : '#ffffff'; ctx.fillRect(-cell / 2 + r * cell / 2, -t.width / 2 + c * cell, cell / 2, cell); }
  ctx.restore();
  // gantry posts
  for (const side of [-1, 1]) {
    const gx = s0.x + s0.nx * side * (t.width / 2 + 26), gy = s0.y + s0.ny * side * (t.width / 2 + 26);
    ctx.fillStyle = '#22263a'; rr(gx - 9, gy - 9, 18, 18, 5); ctx.fill();
    ctx.fillStyle = '#ffd60a'; ctx.beginPath(); ctx.arc(gx, gy, 6, 0, TAU); ctx.fill();
  }
  // boost pads
  for (const pad of G.pads) {
    if (!inView(pad.x, pad.y)) continue;
    ctx.save(); ctx.translate(pad.x, pad.y); ctx.rotate(pad.angle);
    ctx.fillStyle = 'rgba(0,194,255,0.30)'; rr(-34, -30, 68, 60, 12); ctx.fill();
    ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const o of [-18, 2, 22]) { ctx.beginPath(); ctx.moveTo(o - 10, -20); ctx.lineTo(o + 8, 0); ctx.lineTo(o - 10, 20); ctx.stroke(); }
    ctx.restore();
  }
  // item boxes
  for (const box of G.boxes) {
    if (!box.active || !inView(box.x, box.y)) continue;
    const bob = Math.sin(G.time * 3.4 + box.phase) * 5, s = 21 + Math.sin(G.time * 5 + box.phase) * 2;
    ctx.save(); ctx.translate(box.x, box.y + bob); ctx.rotate(Math.sin(G.time * 2 + box.phase) * 0.25);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; rr(-s + 3, -s + 7, s * 2, s * 2, 9); ctx.fill();
    const bg = ctx.createLinearGradient(-s, -s, s, s);
    bg.addColorStop(0, '#ffe66d'); bg.addColorStop(0.5, '#ff9f1c'); bg.addColorStop(1, '#ff2e88');
    ctx.fillStyle = bg; rr(-s, -s, s * 2, s * 2, 9); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4; ctx.stroke();
    text('?', 0, 2, 34, '#ffffff');
    ctx.restore();
  }
  // bananas
  for (const b of G.bananas) {
    if (!inView(b.x, b.y, 50)) continue;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.x * 0.05);
    ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, -4, 14, 0.25 * Math.PI, 0.95 * Math.PI); ctx.stroke();
    ctx.strokeStyle = '#e0a800'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, -4, 9, 0.3 * Math.PI, 0.9 * Math.PI); ctx.stroke();
    ctx.restore();
  }
  // particles under karts (smoke) then karts sorted by y
  for (const p of G.particles) {
    if (p.col === 'confetti') continue;
    const a = clamp(p.life / p.max, 0, 1);
    ctx.globalAlpha = p.col === 'smoke' ? a * 0.4 : a * 0.85;
    ctx.fillStyle = p.col === 'smoke' ? '#e8ecf4' : p.col === 'flame' ? '#ff7b00' : p.col === 'star' ? '#ffd60a' : '#ffe66d';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (p.col === 'smoke' ? (1.7 - a) : a), 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  [...G.karts].sort((a, b) => a.y - b.y).forEach(drawKart);
  for (const p of G.particles) if (p.col === 'confetti') {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.x * 0.1 + G.time * 4);
    ctx.fillStyle = 'hsl(' + p.hue + ',90%,60%)'; ctx.fillRect(-5, -3, 10, 6); ctx.restore();
  }
  ctx.restore();
}

function panel(x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = 'rgba(9,14,30,' + alpha + ')'; rr(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 2; ctx.stroke();
}
function drawMinimap(x, y, w, h) {
  const t = G.track, sc = Math.min(w / (t.maxX - t.minX), h / (t.maxY - t.minY));
  const ox = x + w / 2 - (t.minX + t.maxX) / 2 * sc, oy = y + h / 2 - (t.minY + t.maxY) / 2 * sc;
  panel(x - 8, y - 8, w + 16, h + 16, 0.5);
  ctx.beginPath();
  for (let i = 0; i <= t.n; i += 4) { const p = t.pts[i % t.n]; const px = ox + p.x * sc, py = oy + p.y * sc; i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = 'rgba(30,36,58,0.95)'; ctx.lineWidth = 4; ctx.stroke();
  for (const k of G.karts) {
    ctx.fillStyle = k.color; ctx.strokeStyle = k.isPlayer ? '#ffd60a' : '#fff'; ctx.lineWidth = k.isPlayer ? 3 : 1.6;
    ctx.beginPath(); ctx.arc(ox + k.x * sc, oy + k.y * sc, k.isPlayer ? 7 : 5, 0, TAU); ctx.fill(); ctx.stroke();
  }
}
function drawHUD() {
  const p = G.player;
  // position + lap, top-left
  panel(18, 16, 196, 104);
  text(ordinal(p.pos), 74, 56, 56, p.pos === 1 ? '#ffd60a' : '#ffffff');
  text('of 8', 146, 66, 22, '#c9d4f2');
  text('LAP ' + clamp(p.lap, 1, LAPS) + '/' + LAPS, 116, 102, 24, '#8ef6e4');
  // clock + laps, top-right
  panel(W - 252, 16, 234, 104);
  text(fmtTime(G.raceTime), W - 135, 50, 40, '#ffffff');
  text('BEST ' + fmtTime(G.bestLap), W - 135, 88, 19, '#c9d4f2');
  text(TRACKS[G.trackIdx].name, W - 135, 108, 15, '#8ef6e4', 'center', 700);
  // standings, left under position
  const sorted = updatePositions();
  panel(18, 132, 172, 8 * 27 + 14, 0.46);
  sorted.forEach((k, i) => {
    const y = 152 + i * 27;
    if (k.isPlayer) { ctx.fillStyle = 'rgba(255,214,10,0.22)'; rr(24, y - 12, 160, 24, 7); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(42, y, 8, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke();
    text((i + 1) + '  ' + k.name, 58, y + 1, 17, k.isPlayer ? '#ffd60a' : '#eef2ff', 'left', 800);
    if (k.finished) text('✓', 172, y, 16, '#7bf1a8');
  });
  drawMinimap(W - 238, H - 196, 204, 158);
  // speed + item + drift meter, bottom-left
  panel(18, H - 128, 238, 110);
  const kmh = Math.round(Math.abs(p.speed || 0) * 0.42);
  text(kmh + '', 92, H - 88, 52, '#ffffff');
  text('km/h', 92, H - 48, 17, '#c9d4f2');
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 3; rr(158, H - 112, 78, 62, 12); ctx.stroke();
  if (p.item) { text(ITEMS[p.item].icon, 197, H - 88, 40, p.item === 'star' ? '#ffd60a' : '#8ef6e4'); text(ITEMS[p.item].label, 197, H - 60, 14, '#ffffff'); }
  else text('ITEM', 197, H - 81, 15, 'rgba(255,255,255,0.45)');
  // drift charge bar
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(34, H - 36, 206, 12, 6); ctx.fill();
  const charge = p.drifting ? clamp(p.driftCharge / 1.1, 0, 1) : 0;
  if (charge > 0) { ctx.fillStyle = charge >= 0.45 ? '#00e5ff' : '#ff9f1c'; rr(34, H - 36, 206 * charge, 12, 6); ctx.fill(); }
  text(p.drifting ? (charge >= 0.45 ? 'RELEASE FOR BOOST!' : 'DRIFTING…') : 'SHIFT = drift', 137, H - 50 + 22, 13, 'rgba(255,255,255,0.75)');
  if (p.wrongT > 0.45 && Math.floor(G.time * 3) % 2 === 0) text('⚠ WRONG WAY!', W / 2, 120, 44, '#ff5964');
  if (G.messageT > 0 && G.screen === 'race') text(G.message, W / 2, 150, 42, '#ffd60a', 'center', 900, '"Arial Black"');
}
function drawTitle() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(8,12,30,0.52)'); grad.addColorStop(0.55, 'rgba(8,12,30,0.18)'); grad.addColorStop(1, 'rgba(8,12,30,0.72)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  text('TURBO TIKI KART', W / 2, 104, 84, '#ffd60a', 'center', 900, '"Arial Black"');
  text('★  G R A N D   P R I X  ★', W / 2, 164, 34, '#8ef6e4', 'center', 900, '"Arial Black"');
  text('8 racers · 3 laps · drift-boost · bananas · stars', W / 2, 204, 21, '#ffffff', 'center', 700);
  // track cards
  TRACKS.forEach((tr, i) => {
    const x = W / 2 - 408 + i * 278, y = 452, sel = i === G.trackIdx;
    ctx.fillStyle = sel ? 'rgba(255,214,10,0.92)' : 'rgba(9,14,30,0.66)'; rr(x, y, 258, 96, 16); ctx.fill();
    ctx.strokeStyle = sel ? '#ffffff' : 'rgba(255,255,255,0.3)'; ctx.lineWidth = sel ? 4 : 2; ctx.stroke();
    text((i + 1) + '. ' + tr.name, x + 129, y + 30, 23, sel ? '#14213d' : '#ffffff');
    text(tr.sub, x + 129, y + 60, 16, sel ? '#3a4a6b' : '#c9d4f2', 'center', 700);
    if (sel) text('▲ SELECTED', x + 129, y + 82, 14, '#14213d');
  });
  const pulse = 0.75 + 0.25 * Math.sin(G.time * 5);
  ctx.globalAlpha = pulse;
  text('PRESS ENTER TO RACE', W / 2, 592, 38, '#ffffff', 'center', 900, '"Arial Black"');
  ctx.globalAlpha = 1;
  text('◀ ▶ track    ▲ ▼ difficulty: ' + DIFFS[G.diffIdx].name + '    ·    WASD/arrows drive · SHIFT drift · SPACE item · P pause · H help · M mute', W / 2, 640, 19, '#e8ecff', 'center', 700);
  text('Grab ? boxes, ride the blue pads, release a drift for boost — and mind the bananas.', W / 2, 674, 17, '#c9d4f2', 'center', 600);
}
function drawCountdown() {
  drawHUD();
  const n = Math.ceil(G.countT);
  ctx.fillStyle = 'rgba(8,12,30,0.25)'; ctx.fillRect(0, 0, W, H);
  if (G.countT > 0.12) {
    const frac = G.countT - Math.floor(G.countT);
    ctx.save(); ctx.translate(W / 2, 300); const s = 1 + frac * 0.55; ctx.scale(s, s);
    text(n + '', 0, 0, 150, '#ffd60a', 'center', 900, '"Arial Black"'); ctx.restore();
    text('Get ready… hold ▲ / W', W / 2, 428, 26, '#ffffff');
  } else text('GO!', W / 2, 300, 150, '#7bf1a8', 'center', 900, '"Arial Black"');
}
function drawFinish() {
  const sorted = updatePositions(), p = G.player;
  ctx.fillStyle = 'rgba(8,12,30,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 300, 66, 600, 556, 0.82);
  text(p.pos === 1 ? '🏆 CHAMPION!' : p.pos <= 3 ? '🏁 PODIUM FINISH!' : '🏁 RACE COMPLETE', W / 2, 122, 46, '#ffd60a', 'center', 900, '"Arial Black"');
  text('You finished ' + ordinal(p.pos) + '  ·  ' + fmtTime(p.finishTime) + '  ·  best lap ' + fmtTime(G.bestLap), W / 2, 168, 21, '#ffffff', 'center', 700);
  sorted.forEach((k, i) => {
    const y = 222 + i * 42;
    if (k.isPlayer) { ctx.fillStyle = 'rgba(255,214,10,0.2)'; rr(W / 2 - 262, y - 19, 524, 38, 10); ctx.fill(); }
    text(ordinal(i + 1), W / 2 - 210, y, 24, i === 0 ? '#ffd60a' : '#ffffff');
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(W / 2 - 138, y, 13, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    text(k.name, W / 2 - 112, y, 24, k.isPlayer ? '#ffd60a' : '#eef2ff', 'left');
    text(k.finished ? fmtTime(k.finishTime) : 'Lap ' + clamp(k.lap, 1, LAPS) + ' · racing', W / 2 + 238, y, 20, '#c9d4f2', 'right', 700);
  });
  text('ENTER — race again      T — change track', W / 2, 586, 22, '#8ef6e4');
}
function drawHelp() {
  ctx.fillStyle = 'rgba(8,12,30,0.68)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 330, 120, 660, 470, 0.9);
  text('HOW TO RACE', W / 2, 172, 40, '#ffd60a', 'center', 900, '"Arial Black"');
  const lines = [
    '▲ ▼ ◀ ▶  or  W A S D — drive & steer',
    'SHIFT (hold while steering) — drift; release for a boost',
    'SPACE — use item: Turbo », Banana ◐, Star ★',
    'Blue chevron pads boost you. Grass/sand slows you down.',
    '? boxes refill every few seconds — trailing racers draw better items.',
    'A Star makes you fast and untouchable: ram rivals to spin them!',
    'P / Esc pause · R restart · M mute · H close help',
    'Finish 3 laps ahead of Mango, Pepper, Coco, Ziggy, Ruby, Bolt & Fern.',
  ];
  lines.forEach((l, i) => text(l, W / 2, 232 + i * 42, 21, '#eef2ff', 'center', 700));
}
function render() {
  drawWorld();
  if (G.screen === 'title') drawTitle();
  else if (G.screen === 'countdown') drawCountdown();
  else if (G.screen === 'race') drawHUD();
  else if (G.screen === 'finish') { drawHUD(); if (G.finishT > 0.9) drawFinish(); }
  if (G.paused && G.screen === 'race') {
    ctx.fillStyle = 'rgba(8,12,30,0.55)'; ctx.fillRect(0, 0, W, H);
    text('⏸ PAUSED', W / 2, 320, 64, '#ffffff', 'center', 900, '"Arial Black"');
    text('P resume · R restart · T title', W / 2, 386, 24, '#c9d4f2');
  }
  if (G.help) drawHelp();
}

// ---------------------------------------------------------------- flow + input
function startRace() {
  resetRace(false);
  G.screen = 'countdown'; G.countT = 3.4; G.lastCount = 4;
  statusEl.textContent = 'Race starting on ' + TRACKS[G.trackIdx].name;
}
function toTitle() { resetRace(true); G.screen = 'title'; G.help = false; }
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas',
  ArrowDown: 'brake', KeyS: 'brake', ShiftLeft: 'drift', ShiftRight: 'drift', Space: 'item' };
addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = true; if (e.code === 'Space' && !e.repeat) itemQueued = true; e.preventDefault(); }
  if (e.repeat) return;
  audio(); if (AC && AC.state === 'suspended') AC.resume();
  if (G.screen === 'title') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { G.trackIdx = (G.trackIdx + TRACKS.length - 1) % TRACKS.length; toTitle(); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { G.trackIdx = (G.trackIdx + 1) % TRACKS.length; toTitle(); }
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') G.diffIdx = (G.diffIdx + 1) % DIFFS.length;
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') G.diffIdx = (G.diffIdx + DIFFS.length - 1) % DIFFS.length;
    else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') { G.trackIdx = +e.code.slice(-1) - 1; toTitle(); }
    else if (e.code === 'Enter') startRace();
  } else if (e.code === 'KeyP' || e.code === 'Escape') { if (G.screen === 'race') G.paused = !G.paused; }
  else if (e.code === 'KeyR' && G.screen !== 'countdown') startRace();
  else if (e.code === 'KeyT') toTitle();
  else if (e.code === 'Enter' && G.screen === 'finish') startRace();
  if (e.code === 'KeyH') G.help = !G.help;
  if (e.code === 'KeyM') { G.muted = !G.muted; say(G.muted ? 'Sound off' : 'Sound on', 1); }
});
addEventListener('keyup', (e) => { if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false; });
canvas.addEventListener('pointerdown', () => {
  audio(); if (AC && AC.state === 'suspended') AC.resume();
  if (G.screen === 'title') startRace();
  else if (G.screen === 'finish' && G.finishT > 1) startRace();
});
document.querySelectorAll('.touch button').forEach((b) => {
  const k = b.dataset.k;
  const on = (e) => { e.preventDefault(); keys[k] = true; if (k === 'item') itemQueued = true; };
  const off = (e) => { e.preventDefault(); keys[k] = false; };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off);
  b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
});

// ---------------------------------------------------------------- main loop / shots / tests
function frame() {
  if (!G.paused && !G.help) {
    if (G.screen === 'title') stepRace(STEP, true);
    else if (G.screen === 'countdown') {
      G.countT -= STEP;
      const n = Math.ceil(G.countT);
      if (n !== G.lastCount && n >= 1) { G.lastCount = n; sfx('count'); }
      // revving on the grid: small shake, no movement until GO
      if (G.countT <= 0) { G.screen = 'race'; G.lapStart = 0; sfx('go'); say('GO!', 0.9); }
      G.time += STEP;
    } else if (G.screen === 'race' || G.screen === 'finish') {
      stepRace(STEP, false);
      if (G.screen === 'finish') G.finishT += STEP;
    }
  }
  render(); engineSound();
  requestAnimationFrame(frame);
}
function summary() {
  const p = G.player;
  return { screen: G.screen, track: TRACKS[G.trackIdx].name, raceTime: +G.raceTime.toFixed(1),
    playerPos: p.pos, playerLap: p.lap, playerFinished: p.finished,
    standings: updatePositions().map(k => k.name + (k.finished ? ' ' + fmtTime(k.finishTime) : ' lap' + clamp(k.lap, 1, LAPS))) };
}
window.__kart = { G, startRace, toTitle, summary,
  step: (n, auto = true) => { for (let i = 0; i < n; i++) stepRace(STEP, auto); render(); return summary(); } };

function stageShot(name) {
  if (name === 'play' || name === 'drift' || name === 'end') {
    resetRace(false); G.screen = 'race'; G.lapStart = 0;
    const secs = name === 'play' ? 17 : name === 'drift' ? 11 : 300;
    for (let i = 0; i < secs / STEP; i++) {
      stepRace(STEP, true);
      if (name === 'end' && G.screen === 'finish') break;
    }
    if (name === 'drift') { // freeze a textbook drift-boost moment
      const p = G.player; p.drifting = true; p.driftCharge = 1.05; p.boostT = 1.1; p.item = 'star';
      for (let i = 0; i < 26; i++) G.particles.push({ x: p.x - Math.cos(p.angle) * (18 + i * 3), y: p.y - Math.sin(p.angle) * (18 + i * 3) + (G.rng() - 0.5) * 26, vx: 0, vy: 0, life: 0.5, max: 0.55, r: 8 + G.rng() * 10, col: i % 3 ? 'smoke' : 'flame' });
      say('DRIFT BOOST!', 2);
    }
    if (name === 'end') G.finishT = 2;
    render();
  } else {
    toTitle();
    for (let i = 0; i < 5 / STEP; i++) stepRace(STEP, true);
    render();
  }
  statusEl.textContent = JSON.stringify(summary());
}
if (SHOT) stageShot(SHOT);
else if (params.get('test')) { // headless full-race check: autopilot vs the field
  G.trackIdx = clamp(parseInt(params.get('track') || '0', 10) || 0, 0, TRACKS.length - 1);
  G.diffIdx = clamp(parseInt(params.get('diff') || '1', 10) || 0, 0, DIFFS.length - 1);
  resetRace(false); G.screen = 'race';
  for (let i = 0; i < 300 / STEP && G.screen !== 'finish'; i++) stepRace(STEP, true);
  render(); statusEl.textContent = 'TEST ' + JSON.stringify(summary());
} else { toTitle(); requestAnimationFrame(frame); }
