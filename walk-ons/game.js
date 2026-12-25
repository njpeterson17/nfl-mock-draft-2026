import { Toy, INK } from './toy.js';
import { Engine, IO, PHASE, OUT } from './engine.js';
import { leaflet } from './leaflet.js';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = n => Math.round(n).toLocaleString('en-US');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

const DT = 0.05, SUB = 4, GO = 40, NEED = 10, TEMP = 0.5;
const NAMES = ['Spread', 'Trips', 'Empty', 'Bunch', 'Tight', 'Ace'];
const JERSEY = [21, 24, 28, 52, 55, 31, 33];
const CORNERS = [[-31.6, 1, 10], [31.6, 1, 10], [-31.6, 0, -53], [31.6, 0, -53], [-15.6, 15.9, -54.6], [15.6, 15.9, -54.6]];

// ------------------------------------------------------------------ loading
const bar = document.querySelector('#wait b');
let toy, eng, info, brains, wasm;
try {
  const get = async (url, kind) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} didn't load (${r.status}). Reload to try again.`); return r[kind](); };
  toy = new Toy($('table'));
  const fonts = Promise.race([Promise.all([document.fonts.load('40px "Bowlby One"'), document.fonts.load('600 40px Jost')]), new Promise(r => setTimeout(r, 2500))]).catch(() => 0);
  [info, brains, wasm] = await Promise.all([get('brains.json', 'json'), get('weights.json', 'json'), get('engine.wasm', 'arrayBuffer')]);
  const s = atob(brains.teams); brains = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) brains[i] = s.charCodeAt(i);
  brains = brains.buffer;
  bar.style.width = '30%';
  eng = await Engine.start(wasm);
  eng.w.seed(Date.now() & 0x7fffffff);
  await fonts;
  toy.print();
  await toy.mold(p => bar.style.width = 30 + p * 70 + '%');
} catch (e) {
  $('waitmsg').textContent = e.message;
  document.querySelector('#wait i').hidden = true;
  throw e;
}
const N = info.stages.length, LAST = N - 1, each = brains.byteLength / N;
const slice = i => new Uint8Array(brains, i * each, each);
for (let i = 0; i < N; i++) eng.team(slice(i));
const STUDENT = eng.w.copy_team(LAST); // the defense that learns in your browser

// ------------------------------------------------------------------- state
const YOURS = { big: 'Third and ten', small: 'from the forty' };
const S = {
  mode: 'watch', stage: 0, tour: !still, shown: 0,
  phase: 'set', clock: 0, n: 0, acc: 0, human: false, speed: 1,
  form: 0, flip: 0, spots: [], routes: [[], [], [], [], []], mine: false,
  def: 0, off: 0, tape: [], study: null, student: null, drag: null, end: null, value: 0, needle: 0,
};
const figs = [];
for (let i = 0; i < 5; i++) figs.push({ team: 0, num: i, pose: 'runner', yaw: Math.PI });
for (let i = 0; i < 7; i++) figs.push({ team: 1, num: 6 + i, pose: 'defender', yaw: 0 });
figs.push({ team: 0, num: 5, pose: 'passer', yaw: Math.PI, x: 0, y: GO - 46 });
for (const f of figs) Object.assign(f, { x: f.x ?? 0, y: f.y ?? 0, px: 0, py: 0, vx: 0, vy: 0, tx: 0, tz: 0, hop: 0, fall: 0, seed: Math.random() * 99 });
const qb = figs[12];
const ball = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, free: false };
let prev = new Float32Array(24), cur = new Float32Array(24), trail = [];
let los = 0; // board position of the line of scrimmage

// ---------------------------------------------------------------- one snap
function lineUp() {
  const w = eng.w;
  S.human = S.mode === 'play' && !S.study;
  if (S.mode === 'watch') {
    S.off = S.def = S.stage;
    w.line_up(Math.random() * 6 | 0, Math.random() < 0.5 ? 1 : 0, GO, 0.4);
  } else {
    S.off = LAST;
    S.def = S.student || S.study ? STUDENT : S.stage;
    eng.setPlay(S.spots, S.routes, GO);
    w.line_up_play(S.study ? 0.35 : 0.2);
  }
  los = 40 - eng.io[IO.D2G];
  cur.set(eng.io.subarray(0, 24)); prev.set(cur);
  trail = Array.from({ length: 5 }, (_, r) => [[cur[r * 2], cur[r * 2 + 1] + los]]);
  $('snap').hidden = !S.human;
  S.phase = 'set'; S.clock = 0; S.n = 0; S.acc = 0; S.end = null; ball.free = false;
  figs.forEach((f, i) => {
    f.fall = 0; f.falling = 0; f.glow = 0;
    f.pose = i < 5 ? 'runner' : i < 12 ? 'defender' : 'passer';
    f.face = i > 4 && i < 12 ? 0 : Math.PI;
  });
}

function pickFormation(f, flip) {
  S.form = f; S.flip = flip;
  eng.w.line_up(f, flip, GO, 0);
  S.spots = Array.from({ length: 5 }, (_, r) => [eng.io[r * 2], eng.io[r * 2 + 1]]);
  S.routes = [[], [], [], [], []];
  $('wipe').disabled = true;
}

function snap() {
  if (S.phase !== 'set') return;
  S.phase = 'live'; S.clock = 0; S.acc = DT; S.read = null; S.early = -1;
  $('snap').hidden = true;
  sound.on(true);
}

function throwTo(r) {
  if (S.phase !== 'live' || !S.human || eng.io[IO.PHASE] !== PHASE.HOLD) return;
  // Called it before the snap reached his hands? It goes the moment it does.
  if (eng.io[IO.T] < 0.599) { S.early = r; return; }
  // What did the network quarterback think of that, at the moment of release?
  const worth = [0, 1, 2, 3, 4].map(k => eng.io[IO.MIND + 2 + k]), best = worth.indexOf(Math.max(...worth));
  S.read = { r, best, gap: worth[best] - worth[r] };
  if (eng.w.throw_to(r)) sound.tick(900, 0.05);
}

function step(dt) {
  S.clock += dt;
  if (S.phase === 'set') {
    if (!S.human && S.clock > (S.study ? 0.12 : 0.85)) snap();
    return;
  }
  if (S.phase === 'after') {
    if (S.clock > (S.study ? 0.25 : S.human ? 1.5 : 1.7)) next();
    return;
  }
  S.acc += dt;
  while (S.acc >= DT && S.phase === 'live') {
    S.acc -= DT;
    if (S.n % SUB === 0) eng.w.think(S.off, S.def, TEMP, S.human ? 1 : 0);
    const was = eng.io[IO.PHASE];
    eng.w.substep(); S.n++;
    if (S.early >= 0 && eng.io[IO.T] >= 0.599) { const r = S.early; S.early = -1; throwTo(r); }
    const io = eng.io;
    prev.set(cur); cur.set(io.subarray(0, 24));
    S.value = io[IO.VALUE];
    for (let r = 0; r < 5; r++) trail[r].push([cur[r * 2], cur[r * 2 + 1] + los]);
    const now = io[IO.PHASE];
    if (was === PHASE.HOLD && now === PHASE.AIR) { sound.tick(520, 0.06); qb.throwing = 1; }
    if (was === PHASE.AIR && now === PHASE.RUN) { sound.thud(180, 0.08); figs[io[IO.CARRIER]].pose = 'carrier'; }
    if (now === PHASE.DEAD) whistle();
  }
}

function whistle() {
  const io = eng.io, o = io[IO.OUT], yds = io[IO.YDS], ran = o === OUT.TACKLED || o === OUT.OOB, made = o === OUT.TD || ran && yds >= NEED;
  // Never round a short gain up to the sticks.
  const y = yds > 0 ? Math.floor(yds) : Math.round(yds), hero = io[IO.HERO], who = hero < 12 ? JERSEY[hero - 5] : 0;
  S.phase = 'after'; S.clock = 0;
  S.end = { o, y, hero, carrier: io[IO.CARRIER], target: io[IO.TARGET] };
  sound.on(false);
  const big = made && ran ? 'First down' : { [OUT.INC]: 'No good', [OUT.TACKLED]: 'Short', [OUT.OOB]: 'Short', [OUT.TD]: 'Touchdown', [OUT.INT]: 'Picked off', [OUT.CLOCK]: 'Too slow', [OUT.AWAY]: 'Thrown away', [OUT.BROKEN]: 'Broken up' }[o];
  const gain = (y === 0 ? 'No gain' : y > 0 ? `Gain of ${y}` : `Loss of ${-y}`) + (ran && !made && y > 0 ? `, ${NEED - y} short` : '');
  const say = {
    [OUT.INC]: 'Incomplete.', [OUT.TACKLED]: `${gain}. Number ${who} made the tackle.`, [OUT.OOB]: `${gain}, out of bounds.`, [OUT.TD]: 'All the way.',
    [OUT.INT]: `Number ${who} intercepted it.`, [OUT.CLOCK]: 'Four seconds are up. The ball never came out.', [OUT.AWAY]: 'Nobody was open.', [OUT.BROKEN]: `Number ${who} knocked it down.`,
  }[o];
  if (!S.study) toy.sign({ big, small: S.mode === 'watch' ? `${fmt(info.stages[S.stage].snaps)} snaps of practice` : 'third and ten from the forty' });
  const tackled = o === OUT.TACKLED;
  if (tackled) { figs[S.end.carrier].falling = 1; sound.thud(90, 0.12); }
  if (o === OUT.INT || o === OUT.BROKEN) sound.thud(220, 0.06);
  if (o === OUT.INC || o === OUT.BROKEN || o === OUT.AWAY || o === OUT.CLOCK) {
    const d = Math.hypot(io[IO.LAND], io[IO.LAND + 1] + 6) || 1, k = o === OUT.BROKEN ? 5 : 9;
    Object.assign(ball, { free: true, vx: io[IO.LAND] / d * k + (o === OUT.BROKEN ? (Math.random() - 0.5) * 12 : 0), vy: (io[IO.LAND + 1] + 6) / d * k * (o === OUT.BROKEN ? -0.3 : 1), vz: o === OUT.BROKEN ? 7 : 1 });
    if (o === OUT.AWAY) Object.assign(ball, { vx: 26 * (Math.random() < 0.5 ? -1 : 1), vy: 10, vz: 9 });
  }
  if (S.mode === 'play' && !S.study) {
    S.tape.push({ made, k: made ? 't' : o === OUT.INT ? 'i' : '', s: o === OUT.TD ? 'TD' : o === OUT.INT ? 'INT' : (y > 0 ? '+' : '') + y });
    const q = S.read, note = !q ? '' : q.gap < 0.25 ? ' The network liked that throw too.' : q.gap < 0.9 ? ` The network leaned toward number ${q.best + 1}.` : ` The network wanted number ${q.best + 1}, by a lot.`;
    drawTape(); caption(big, say + note);
  }
}

function next() {
  if (S.mode === 'watch' && S.tour) {
    if (++S.shown >= 2) {
      S.shown = 0;
      if (S.stage < LAST) setStage(S.stage + 1, true); else S.tour = false;
    }
  }
  if (S.mode === 'watch') toy.sign({ big: fmt(info.stages[S.stage].snaps), small: 'snaps of practice' });
  else if (!S.study) toy.sign(YOURS);
  lineUp();
}

// ------------------------------------------------------------- the figures
function pose(dt) {
  const io = eng.io, a = S.phase === 'live' ? clamp(S.acc / DT, 0, 1) : 1, ph = io[IO.PHASE], t = performance.now() / 1000;
  const settle = 1 - Math.exp(-dt * (S.phase === 'set' ? 9 : 30));
  for (let i = 0; i < 12; i++) {
    const f = figs[i], gx = lerp(prev[i * 2], cur[i * 2], a), gy = lerp(prev[i * 2 + 1], cur[i * 2 + 1], a) + los;
    const ox = f.x, oy = f.y;
    if (S.phase === 'set') { f.x = lerp(f.x, gx, settle); f.y = lerp(f.y, gy, settle); }
    else if (S.phase === 'live') { f.x = gx; f.y = gy; }
    else { f.vx *= Math.exp(-dt * 5); f.vy *= Math.exp(-dt * 5); f.x = clamp(f.x + f.vx * dt, -29, 29); f.y = clamp(f.y + f.vy * dt, -12, 51); }
    if (S.phase === 'live') { f.vx = lerp(f.vx, io[IO.V + i * 2], 0.5); f.vy = lerp(f.vy, io[IO.V + i * 2 + 1], 0.5); }
    else if (S.phase === 'set') { f.vx = (f.x - ox) / Math.max(dt, 0.001); f.vy = (f.y - oy) / Math.max(dt, 0.001); }
    const sp = Math.hypot(f.vx, f.vy);
    let want = f.yaw;
    if (S.phase === 'live' && sp > 1.2) {
      want = Math.atan2(f.vx, -f.vy);
      // Backpedal: keep eyes on the quarterback while drifting away from him.
      if (i > 4 && ph === PHASE.HOLD && f.vy > 0 && sp < 7.2) want = Math.atan2(-f.x, f.y - qb.y);
    } else if (S.phase === 'set') want = i > 4 ? 0 : Math.PI;
    f.yaw = turn(f.yaw, want, 1 - Math.exp(-dt * 11));
    // The motor under the table shakes everybody a little, all the time.
    const hum = S.phase === 'live' ? 0.35 + sp * 0.09 : S.phase === 'set' && sp > 1 ? 0.4 : 0;
    const q = still ? 0 : hum;
    f.hop = Math.abs(Math.sin(t * 61 + f.seed)) * 0.07 * q;
    f.tx = lerp(f.tx, clamp(sp * 0.012, 0, 0.12), 0.2) + Math.sin(t * 47 + f.seed * 3) * 0.018 * q;
    f.tz = Math.sin(t * 53 + f.seed * 7) * 0.022 * q;
    f.glow = Math.max(0, (f.glow ?? 0) - dt * 2);
    if (f.falling) {
      f.fall = Math.min(1, f.fall + dt * 3.6);
      const k = f.fall, e = k < 0.7 ? (k / 0.7) ** 2 : 1 - Math.sin((k - 0.7) / 0.3 * Math.PI) * 0.1;
      f.tz = 1.5 * e; f.hop = Math.sin(1.5 * e) * 1.12;
    }
  }
  if (S.end?.o === OUT.TD && S.phase === 'after') { const c = figs[S.end.carrier]; c.yaw += dt * 11; c.hop = Math.abs(Math.sin(S.clock * 9)) * 1.1; c.glow = 0.7; }
  qb.x = 0; qb.y = los - 6;
  qb.throwing = Math.max(0, (qb.throwing ?? 0) - dt * 3);
  const aim = ph === PHASE.HOLD ? 0 : Math.atan2(io[IO.LAND], io[IO.LAND + 1] + 6);
  qb.yaw = turn(qb.yaw, Math.PI - clamp(aim, -0.9, 0.9) - qb.throwing * 0.7, 1 - Math.exp(-dt * 10));
  qb.tx = qb.throwing * 0.22;
  qb.hop = still || S.phase !== 'live' ? 0 : Math.abs(Math.sin(t * 61)) * 0.03;

  // the ball
  const hold = (f, lx, ly, lz) => {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw), k = 1.3;
    let y = ly;
    let x = lx;
    if (f.fall) { const g = f.tz; x = lx * Math.cos(g) - ly * Math.sin(g); y = lx * Math.sin(g) + ly * Math.cos(g); }
    ball.x = f.x + (x * c + lz * s) * k; ball.y = f.y - (-x * s + lz * c) * k; ball.z = y * k + f.hop; ball.yaw = f.yaw; ball.pitch = 0; ball.roll = 0;
  };
  if (ball.free) {
    ball.vz -= 26 * dt; ball.x = clamp(ball.x + ball.vx * dt, -29, 29); ball.y = clamp(ball.y + ball.vy * dt, -12, 51); ball.z += ball.vz * dt;
    if (ball.z < 0.32) { ball.z = 0.32; ball.vz = Math.abs(ball.vz) * 0.45; ball.vx = ball.vx * 0.6 + (Math.random() - 0.5) * 2 * Math.abs(ball.vz); ball.vy *= 0.6; if (ball.vz < 1) ball.vz = 0; }
    ball.pitch += dt * Math.hypot(ball.vx, ball.vy) * 1.4; ball.yaw += dt * ball.vx * 0.3;
  } else if (S.phase === 'set' || ph === PHASE.HOLD && S.phase !== 'after') hold(qb, -0.84, 3.05, -0.24);
  else if (S.end?.o === OUT.INT) hold(figs[S.end.hero], 0, 1.75, 0.95);
  else if (ph === PHASE.RUN || S.end) hold(figs[io[IO.CARRIER]], 0.42, 1.72, 0.56);
  else if (ph === PHASE.AIR) {
    const s = Math.min(io[IO.AIR] + S.acc, io[IO.TOTAL]), T = io[IO.TOTAL], f = s / T;
    const ox = qb.x + 1, oy = qb.y, lx = io[IO.LAND], ly = io[IO.LAND + 1] + los;
    ball.x = lerp(ox, lx, f); ball.y = lerp(oy, ly, f);
    ball.z = lerp(3.6, 2.2, f) + 0.5 * 10.7 * s * (T - s) * 1.15;
    const vz = -1.4 / T + 5.35 * (T - 2 * s) * 1.15, vh = Math.hypot(lx - ox, ly - oy) / T;
    ball.yaw = Math.atan2(lx - ox, -(ly - oy)); ball.pitch = -Math.atan2(vz, vh); ball.roll += dt * 22;
  }
}

function marks() {
  const io = eng.io, ph = io[IO.PHASE], live = S.phase === 'live';
  toy.stroke([[-26.6, los], [26.6, los]], 0.2, INK.blue, 0.9, 0, 0.035);
  toy.stroke([[-26.6, los + NEED], [26.6, los + NEED]], 0.24, INK.yellow, 1, 0, 0.036);
  if (S.mode === 'play' && !S.study) {
    // routes in grease pencil
    S.routes.forEach((pts, r) => { if (pts.length) route([S.spots[r], ...pts], live || S.phase === 'after' ? 0.4 : 0.95); });
    if (S.drag) route([S.spots[S.drag.r], ...S.drag.pts], 0.95);
    if (S.phase === 'set' || live && ph === PHASE.HOLD) for (let r = 0; r < 5; r++) toy.disc(figs[r].x, figs[r].y, 2.1, INK.yellow, S.hover === r ? 1 : 0.55, 3, 0.05);
  }
  if (S.mode === 'watch' && S.phase !== 'set') for (const p of trail) if (p.length > 2) toy.stroke(p, 0.13, INK.white, 0.5, 2, 0.045);
  if ($('eyes').checked && live && ph === PHASE.HOLD && S.n > 1) {
    if (!S.human) {
      let b = 0;
      for (let r = 1; r < 5; r++) if (io[IO.MIND + 2 + r] > io[IO.MIND + 2 + b]) b = r;
      toy.disc(figs[b].x, figs[b].y, 2.1, INK.yellow, 0.95, 3, 0.05);
    }
    for (let d = 0; d < 7; d++) for (let r = 0; r < 5; r++) {
      const k = io[IO.LOOK + d * 5 + r];
      if (k < 0.24) continue;
      const a = figs[5 + d], b = figs[r];
      toy.stroke([[a.x, a.y], [b.x, b.y]], 0.09 + 0.2 * k, INK.blue, 0.35 + 0.6 * k, 0, 0.042);
      toy.stroke([[a.x, a.y], [b.x, b.y]], 0.035 + 0.075 * k, [0.75, 0.88, 1], 0.3 + 0.7 * k, 0, 0.046);
    }
  }
  if (ph === PHASE.AIR && live) {
    const x = io[IO.LAND], y = io[IO.LAND + 1] + los, k = io[IO.AIR] / io[IO.TOTAL];
    toy.disc(x, y, 2.6 - 1.2 * k, INK.white, 0.85, 3, 0.055);
    toy.disc(ball.x, ball.y, 1.1, INK.black, 0.6, 1, 0.05);
  }
}

function route(pts, al) {
  const p = pts.map(q => [q[0], q[1] + los]);
  toy.stroke(p, 0.27, INK.yellow, al, 2, 0.05);
  const n = p.length;
  if (n < 2) return;
  const [a, b] = [p[n - 2], p[n - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  for (const s of [1, -1]) toy.stroke([b, [b[0] - u[0] * 1.6 + s * u[1] * 1.2, b[1] - u[1] * 1.6 - s * u[0] * 1.2]], 0.25, INK.yellow, al, 2, 0.05);
}

// --------------------------------------------------------------- the panel
const drums = $('drums');
function count(n) {
  // seven digits, two commas
  const full = String(Math.round(n)).padStart(7, '0'), lead = 7 - String(Math.round(n)).length;
  if (!drums.children.length) drums.innerHTML = [...'d,ddd,ddd'].map(c => c === ',' ? '<span class="c">,</span>' : `<span><b>${[...'0123456789'].map(x => x + '<br>').join('')}</b></span>`).join('');
  let k = 0;
  for (const c of drums.children) {
    if (c.classList.contains('c')) { c.classList.toggle('dim', k <= lead && k < 6); continue; }
    c.firstChild.style.transform = `translateY(${-28 * +full[k]}px)`;
    c.classList.toggle('dim', k < lead && k < 6);
    k++;
  }
}

const A0 = -132, A1 = 132, ang = i => A0 + (A1 - A0) * i / LAST;
function buildDial() {
  const c = [118, 108], at = (a, r) => [c[0] + Math.sin(a * Math.PI / 180) * r, c[1] - Math.cos(a * Math.PI / 180) * r];
  let h = `<defs><radialGradient id="k" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#5a5049"/><stop offset=".45" stop-color="#2a2320"/><stop offset="1" stop-color="#0e0b0a"/></radialGradient><linearGradient id="ch" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#8f8a83"/><stop offset="1" stop-color="#e9e5dd"/></linearGradient></defs>`;
  info.stages.forEach((s, i) => {
    const a = ang(i), [x0, y0] = at(a, 73), [x1, y1] = at(a, 82), [tx, ty] = at(a, 89), side = Math.sin(a * Math.PI / 180);
    h += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="#f7f3e8" stroke-width="3" stroke-linecap="round"/>`;
    if (s.tick) h += `<text x="${tx}" y="${ty + 5 - 4 * Math.cos(a * Math.PI / 180)}" text-anchor="${side > 0.3 ? 'start' : side < -0.3 ? 'end' : 'middle'}">${s.tick}</text>`;
  });
  h += `<circle cx="118" cy="112" r="66" fill="#5d0f0a" opacity=".55"/><circle cx="118" cy="108" r="66" fill="url(#ch)"/><circle cx="118" cy="108" r="61" fill="#120e0c"/><g id="knob">`;
  for (let i = 0; i < 30; i++) { const [x0, y0] = at(i * 12, 52), [x1, y1] = at(i * 12, 60); h += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="#4a403a" stroke-width="3"/>`; }
  h += `<circle cx="118" cy="108" r="51" fill="url(#k)"/><path d="M118 52v34" stroke="#ffcf3a" stroke-width="6" stroke-linecap="round"/></g>`;
  $('dial').innerHTML = h;
  $('dial').setAttribute('aria-valuemax', LAST);
}
let knobA = 0;
function setStage(i, auto) {
  S.stage = clamp(i, 0, LAST);
  if (!auto) S.tour = false;
  const s = info.stages[S.stage];
  count(s.snaps);
  $('dial').setAttribute('aria-valuenow', S.stage);
  $('dial').setAttribute('aria-valuetext', `${fmt(s.snaps)} snaps of practice`);
  if (S.mode === 'watch') { caption(s.title, s.note); if (S.phase !== 'live' || !auto) toy.sign({ big: fmt(s.snaps), small: 'snaps of practice' }); }
  else intro();
  drawTape();
}
function dialTo(i) {
  i = clamp(Math.round(i), 0, LAST);
  if (S.study) return;
  if (i === S.stage && !S.student) { S.tour = false; return; }
  S.student = null; showLab(false); $('study').textContent = 'Practice against this play';
  S.tape = []; setStage(i);
  sound.tick(1600, 0.02);
  if (S.phase !== 'live' || S.mode === 'watch') lineUp();
}
const dial = $('dial');
const spin = e => {
  const b = dial.getBoundingClientRect(), k = b.width / 236, a = Math.atan2(e.clientX - b.left - 118 * k, -(e.clientY - b.top - 108 * k)) * 180 / Math.PI;
  dialTo((clamp(a, A0, A1) - A0) / (A1 - A0) * LAST);
};
dial.addEventListener('pointerdown', e => { dial.setPointerCapture(e.pointerId); spin(e); });
dial.addEventListener('pointermove', e => { if (dial.hasPointerCapture(e.pointerId)) spin(e); });
dial.addEventListener('keydown', e => {
  const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -99, End: 99 }[e.key];
  if (k) { e.preventDefault(); dialTo(S.stage + k); }
});

$('meter').innerHTML = `<path d="M14 104a86 86 0 0 1 172 0z" fill="#f7f3e8" stroke="#cfcac0" stroke-width="4"/><path d="M44.6 72.0A64 64 0 0 1 82.4 42.5" fill="none" stroke="#1f4fa0" stroke-width="9"/><path d="M117.6 42.5A64 64 0 0 1 155.4 72.0" fill="none" stroke="#c42a22" stroke-width="9"/><path d="M86.7 41.4A64 64 0 0 1 113.3 41.4" fill="none" stroke="#b9b4aa" stroke-width="9"/><text x="55" y="95" text-anchor="middle">Defense</text><text x="145" y="95" text-anchor="middle">Offense</text><g id="needle"><path d="M100 104L98.4 40h3.2z" fill="#1a1411"/></g><circle cx="100" cy="104" r="8" fill="#1a1411"/>`;

const showLab = v => { $('lab').hidden = !v; $('gauge').hidden = v; };
const caption = (t, p) => { $('callT').textContent = t; $('callP').textContent = p; $('callT').hidden = !t; };
function intro() {
  const s = info.stages[S.stage], who = S.student ? `a defense that has practiced against your ${S.student.stale ? 'last play' : 'play'} ${fmt(S.student.reps)} times` : `a defense with ${fmt(s.snaps)} snaps of practice`;
  const touch = matchMedia('(pointer:coarse)').matches;
  caption('You have the ball', `Third and ten, against ${who}. Press Snap, then ${touch ? 'tap a red player' : 'click a red player or press his number'} to throw. You have four seconds to reach the yellow line. Drag from a red player before the snap to draw his route.`);
}
function legend() {
  $('key').textContent = !$('eyes').checked ? '' : 'Blue lines show who each defender is watching.' + (S.mode === 'watch' ? ' The yellow ring is the quarterback’s favorite right now.' : '');
}
$('eyes').onchange = legend;
function drawTape() {
  const t = S.tape, n = t.length, el = $('tape'), s = info.stages[S.stage];
  if (S.mode === 'watch') { el.textContent = `At this point they convert ${Math.round(s.own * 100)}% of third downs.`; return; }
  el.replaceChildren(...t.slice(-9).map(x => Object.assign(document.createElement('span'), { textContent: x.s, className: x.k })));
  const base = S.student?.stale ? 'They crammed for your last play, not this one. Turn the dial for a fresh defense.' : `Their own quarterback converts ${Math.round((S.student ? S.student.after : s.house) * 100)}% ${S.student ? 'with this play now' : 'against this defense'}.`;
  el.append(n ? ` You’re ${t.filter(x => x.made).length} for ${n}. ${base}` : base);
}

function setMode(m) {
  if (S.study) return;
  // Straight from the tour? Face the best defense there is; the dial makes it easier.
  if (m === 'play' && S.tour) S.stage = LAST;
  S.mode = m; S.tour = false; S.student = null; $('study').textContent = 'Practice against this play';
  $('watch').setAttribute('aria-pressed', m === 'watch'); $('be').setAttribute('aria-pressed', m === 'play');
  $('qb').hidden = m !== 'play'; $('tags').hidden = m !== 'play'; $('snap').hidden = m !== 'play'; showLab(false);
  S.tape = [];
  if (m === 'play') { pickFormation(0, 0); toy.sign(YOURS); }
  drawTape(); legend(); setStage(S.stage); lineUp(); sound.on(false);
}
$('watch').onclick = () => setMode('watch');
$('be').onclick = () => setMode('play');
$('snap').onclick = () => { if (S.phase === 'after') next(); snap(); };
$('form').onclick = () => { if (S.phase === 'live' || S.study) return; const k = S.form * 2 + S.flip + 1; pickFormation((k >> 1) % 6, k & 1); changed(); lineUp(); $('form').textContent = `Formation: ${NAMES[S.form]}`; };
$('wipe').onclick = () => { S.routes = [[], [], [], [], []]; $('wipe').disabled = true; changed(); if (S.phase !== 'live') lineUp(); };

// ------------------------------------------- pointing, throwing, drawing
const stage = $('stage'), tags = $('tags');
for (let r = 0; r < 5; r++) {
  const b = Object.assign(document.createElement('button'), { textContent: r + 1 });
  b.setAttribute('aria-label', `Throw to receiver ${r + 1}`);
  b.onclick = () => throwTo(r);
  tags.append(b);
}
const near = e => {
  const b = stage.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
  let best = -1, d = e.pointerType === 'touch' ? 62 : 48;
  for (let r = 0; r < 5; r++) {
    const [px, py] = toy.project(figs[r].x, 1.7, figs[r].y), l = Math.hypot(px - x, py - y);
    if (l < d) { d = l; best = r; }
  }
  return best;
};
stage.addEventListener('pointerdown', e => {
  if (S.mode !== 'play' || S.study) return;
  const r = near(e);
  if (S.phase === 'live') { if (r >= 0) throwTo(r); return; }
  if (r < 0) return;
  if (S.phase === 'after') next();
  S.drag = { r, pts: [], id: e.pointerId };
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('draw');
});
stage.addEventListener('touchmove', e => { if (S.drag) e.preventDefault(); }, { passive: false });
stage.addEventListener('pointermove', e => {
  if (!S.drag) { S.hover = S.mode === 'play' && !S.study ? near(e) : -1; stage.classList.toggle('hot', S.hover >= 0); return; }
  const b = stage.getBoundingClientRect(), [x, y] = toy.pick(e.clientX - b.left, e.clientY - b.top);
  const q = [clamp(x, -26, 26), clamp(y - los, -9, 49)], p = S.drag.pts, last = p.at(-1) ?? S.spots[S.drag.r];
  if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.7) p.push(q);
});
const drop = () => {
  if (!S.drag) return;
  const { r, pts } = S.drag;
  S.drag = null; stage.classList.remove('draw');
  S.routes[r] = pts.length > 1 ? simplify([S.spots[r], ...pts]).slice(1) : [];
  $('wipe').disabled = !S.routes.some(p => p.length);
  changed(); lineUp();
};
/** The play is different now. A defense that studied the last one keeps what it learned. */
function changed() {
  if (S.student && !S.student.stale) { S.student.stale = true; S.tape = []; showLab(false); $('study').textContent = 'Practice against this play'; toy.sign(YOURS); }
  intro(); drawTape();
}
stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);

/** Keep the corners of a scribble, drop the wobble, never more than 20 points. */
function simplify(p) {
  for (let tol = 0.5; ; tol *= 1.4) {
    const keep = new Set([0, p.length - 1]), go = (a, b) => {
      let m = 0, k = -1; const [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, l = Math.hypot(dx, dy) || 1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((p[i][0] - ax) * dy - (p[i][1] - ay) * dx) / l; if (d > m) { m = d; k = i; } }
      if (m > tol) { keep.add(k); go(a, k); go(k, b); }
    };
    go(0, p.length - 1);
    if (keep.size <= 20) return p.filter((_, i) => keep.has(i));
  }
}

addEventListener('keydown', e => {
  if (S.mode !== 'play' || S.study || /INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  if (e.key >= '1' && e.key <= '5') { throwTo(+e.key - 1); e.preventDefault(); }
  if (e.key === ' ' && e.target.tagName !== 'BUTTON' && e.target.type !== 'checkbox') { e.preventDefault(); if (S.phase === 'after') next(); snap(); }
});

// -------------------------------------------------------------- film study
const ROUNDS = 28, LOOSE = 0.4;
const ask = (w, m, tr) => new Promise((ok, no) => {
  w.onmessage = ({ data }) => data.cmd === 'error' ? no(new Error(data.message)) : ok(data);
  w.onerror = e => no(new Error(e.message || 'A practice worker stopped.'));
  w.postMessage(m, tr);
});
/** Start one worker, from its own file or, where that is refused, from the same source as a blob. */
let blob;
async function hire(job) {
  if (!blob) {
    let w;
    try { w = new Worker('coach.js', { type: 'module' }); await ask(w, job); return w; } catch { w?.terminate(); }
    const src = await Promise.all(['engine.js', 'coach.js'].map(f => fetch(f).then(r => r.text())));
    blob = URL.createObjectURL(new Blob([src.join('\n').replace(/^import .*$/gm, '').replace(/^export /gm, '')], { type: 'text/javascript' }));
  }
  const w = new Worker(blob);
  await ask(w, job);
  return w;
}
$('study').onclick = async () => {
  if (S.study) { S.study.stop = true; return; }
  if (S.phase === 'live') return;
  const from = S.student ? STUDENT : S.stage, before = S.student?.reps ?? 0;
  const st = S.study = { reps: 0, line: [], stop: false }, W = clamp((navigator.hardwareConcurrency || 4) - 1, 1, 4) | 0;
  let weights = eng.defenders(from);
  eng.defenders(STUDENT, weights);
  $('study').textContent = 'Stop practice'; $('snap').hidden = true; $('form').disabled = $('wipe').disabled = true;
  showLab(true); tags.hidden = true;
  $('labmsg').textContent = 'Running your play to see how it does now.'; strip(st);
  caption('Film study', 'The defense is running your play over and over in this browser tab, with the same learning code that trained it.');
  toy.sign({ big: 'Practice', small: 'your play, again and again' });
  const crew = [];
  try {
    const seed = Math.random() * 1e9 | 0, job = i => ({ cmd: 'start', wasm, seed: seed + i * 7919, off: slice(LAST), def: slice(S.stage), weights, spots: S.spots, routes: S.routes, d2g: GO, groups: 1, lr: 1.2e-3 });
    crew.push(await hire(job(0)));
    crew.push(...await Promise.all(Array.from({ length: W - 1 }, (_, i) => hire(job(i + 1)))));
    // Every point on the chart is the defense as it stands, on fresh plays, exactly as you would face it.
    const test = async n => { const t = await Promise.all(crew.map(w => ask(w, { cmd: 'test', n, temp: TEMP, weights }))); const s = t.reduce((a, x) => a + x.tally.snaps, 0); return t.reduce((a, x) => a + x.tally.firsts, 0) / s; };
    st.before = await test(700);
    st.line.push([0, st.before]);
    // Fresh from two million snaps they are too sure of themselves to try anything new.
    if (!S.student) { eng.w.soften(STUDENT, LOOSE); weights = eng.defenders(STUDENT); }
    lineUp();
    for (let k = 0; k < ROUNDS && !st.stop; k++) {
      const got = await Promise.all(crew.map(w => ask(w, { cmd: 'round', weights })));
      const mean = new Float32Array(weights.length);
      let n = 0;
      for (const g of got) { for (let i = 0; i < mean.length; i++) mean[i] += g.weights[i] / W; n += g.tally.snaps; }
      weights = mean; eng.defenders(STUDENT, weights);
      st.reps += n; st.line.push([st.reps, await test(160)]);
      $('labmsg').textContent = `${fmt(st.reps)} reps of your play so far.`;
      strip(st);
    }
    st.after = await test(700);
    st.line.push([st.reps, st.after]); strip(st);
    S.student = { reps: before + st.reps, before: st.before, after: st.after };
    const pc = v => Math.round(v * 100) + '%';
    $('labmsg').textContent = `Your play converted ${pc(st.before)} of the time before practice. After ${fmt(st.reps)} reps it converts ${pc(st.after)}.${st.before - st.after < 0.05 ? ' They haven’t solved it.' : ''}`;
  } catch (e) {
    $('labmsg').textContent = `Practice stopped early. ${e.message}`;
  }
  crew.forEach(w => w.terminate());
  S.study = null; S.tape = [];
  $('study').textContent = S.student ? 'Practice some more' : 'Practice against this play';
  $('snap').hidden = $('form').disabled = false; $('wipe').disabled = !S.routes.some(p => p.length); tags.hidden = false;
  toy.sign({ big: 'Third and ten', small: 'they know this one now' });
  intro(); drawTape(); lineUp();
};

function strip(st) {
  const el = $('strip'), W = el.clientWidth || 400, H = 124, p = st.line, X1 = Math.max(p.at(-1)?.[0] ?? 0, 3000), top = Math.min(1, Math.max(0.4, ...p.map(q => q[1])) * 1.1);
  const x = v => 46 + v / X1 * (W - 62), y = v => 100 - v / top * 76;
  // Light smoothing so the trend reads through round-to-round noise.
  const sm = p.map((q, i) => { const s = p.slice(Math.max(0, i - 2), i + 3); return i === 0 || i === p.length - 1 ? q : [q[0], s.reduce((a, b) => a + b[1], 0) / s.length]; });
  let h = '';
  for (const v of [0, 0.25, 0.5, 0.75, 1]) if (v <= top) h += `<line x1="46" x2="${W - 12}" y1="${y(v)}" y2="${y(v)}" stroke="#d5d9e2"/><text x="40" y="${y(v) + 4}" text-anchor="end" font-size="13" fill="#4d5b78">${v * 100}%</text>`;
  h += `<text x="46" y="118" font-size="13" fill="#4d5b78">0 reps</text><text x="${W - 12}" y="118" text-anchor="end" font-size="13" fill="#4d5b78">${fmt(X1)}</text><text x="12" y="15" font-size="13" font-weight="600" fill="#15294f">Your play converts</text>`;
  if (sm.length) h += `<polyline points="${sm.map(q => x(q[0]).toFixed(1) + ',' + y(q[1]).toFixed(1)).join(' ')}" fill="none" stroke="#1f4fa0" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(sm.at(-1)[0])}" cy="${y(sm.at(-1)[1])}" r="5" fill="#1f4fa0" stroke="#fbfaf5" stroke-width="2"/>`;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.innerHTML = h;
}

// ------------------------------------------------------------------- sound
const sound = {
  start() {
    const c = this.c = new (window.AudioContext || window.webkitAudioContext)(), g = this.g = c.createGain(), f = c.createBiquadFilter();
    g.gain.value = 0; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.8;
    // A 60-cycle motor rattling a sheet of tin.
    for (const [hz, v] of [[60, 0.5], [120.6, 0.35], [241, 0.12]]) { const o = c.createOscillator(), q = c.createGain(); o.type = 'sawtooth'; o.frequency.value = hz; q.gain.value = v; o.connect(q).connect(f); o.start(); }
    f.connect(g).connect(c.destination);
  },
  on(v) { if (this.c && $('buzz').checked) this.g.gain.setTargetAtTime(v && S.phase === 'live' ? 0.05 : 0, this.c.currentTime, 0.03); },
  blip(type, hz, len, v) { if (!this.c || !$('buzz').checked || S.study) return; const c = this.c, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(hz, c.currentTime); o.frequency.exponentialRampToValueAtTime(hz * 0.6, c.currentTime + len); g.gain.setValueAtTime(v, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + len); o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + len); },
  tick(hz, v) { this.blip('triangle', hz, 0.06, v); },
  thud(hz, v) { this.blip('sine', hz, 0.16, v * 2); },
};
$('buzz').onchange = () => { if ($('buzz').checked) { if (!sound.c) sound.start(); sound.c.resume(); sound.on(true); } else sound.g?.gain.setTargetAtTime(0, sound.c.currentTime, 0.02); };

// -------------------------------------------------------------- every frame
let visible = true, last = performance.now(), slow = 0, dpr = Math.min(devicePixelRatio || 1, 1.75);
const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.02 });
seen.observe(stage);
function fit() {
  toy.size(stage.clientWidth, stage.clientHeight, dpr);
  const tall = toy.css[0] / toy.css[1] < 1.15;
  toy.frame(CORNERS, tall ? 0.92 : 0.66, 0.6, [0, 0, -20], tall ? [6, 6, 6, 8] : [10, 10, 14, 6]);
}
const sized = new ResizeObserver(fit);
sized.observe(stage);
// Drawing the table is real work, and it heats the computer. So: thirty pictures a second unless you are
// running a play or drawing one, and after three minutes without a touch the table switches itself off.
const REST = 180e3, SHARE = 1000 / 30;
let on = true, due = 0;
S.touched = performance.now();
function rest() {
  on = false; sound.on(false);
  stage.classList.add('off'); $('power').hidden = false;
  caption('Switched off', 'Nobody had touched it for three minutes, so it stopped to keep your computer cool.');
}
function wake() {
  on = true; last = performance.now(); due = 0;
  stage.classList.remove('off'); $('power').hidden = true;
  if (S.mode === 'play') intro(); else caption(info.stages[S.stage].title, info.stages[S.stage].note);
  requestAnimationFrame(frame);
}
for (const k of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(k, e => {
  if (k === 'pointermove' && !e.movementX && !e.movementY) return;
  S.touched = performance.now();
  if (!on && (k === 'pointerdown' || k === 'keydown')) wake();
}, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => { S.touched = performance.now(); });

function frame(now) {
  if (now - S.touched > REST && !S.study && !document.hidden) return rest();
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  if (now < due) return;
  due = now + (S.drag || S.human && S.phase === 'live' ? 0 : SHARE - 5);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // The knob turns even when the table has scrolled out of sight.
  if (Math.abs(knobA - ang(S.stage)) > 0.05) {
    knobA = lerp(knobA, ang(S.stage), still ? 1 : 1 - Math.exp(-dt * 9));
    $('knob').setAttribute('transform', `rotate(${knobA.toFixed(1)} 118 108)`);
  }
  if (!visible || !toy.css) return;
  step(dt * (S.study ? 3.2 : S.human ? 0.8 : 1));
  if (S.study) for (let i = 0; i < 2; i++) step(dt * 3);
  pose(dt); marks();
  const up = S.phase === 'live' && eng.io[IO.PHASE] === PHASE.AIR;
  ball.s = lerp(ball.s ?? 1.25, up ? 2.3 : 1.25, 1 - Math.exp(-dt * 12));
  toy.draw(figs, ball, dt, still);
  if (S.mode === 'play' && !tags.hidden) for (let r = 0; r < 5; r++) {
    const [x, y] = toy.project(figs[r].x, 5.4, figs[r].y);
    tags.children[r].style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }
  if (!$('snap').hidden) {
    // on the empty turf beside the quarterback
    const [x, y] = toy.project(15.5, 0, los - 7);
    $('snap').style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }
  const v = S.phase === 'set' ? 0 : S.value;
  S.needle = lerp(S.needle, clamp(v / 2.2, -1, 1), 1 - Math.exp(-dt * 7));
  $('needle').setAttribute('transform', `rotate(${(S.needle * 60).toFixed(1)} 100 104)`);
  // Drop resolution on machines that can't keep up.
  slow = lerp(slow, dt, 0.04);
  if (slow > 0.045 && dpr > 0.8 && now > 6000) { dpr = Math.max(0.8, dpr * 0.8); slow = 0.016; fit(); }
}

buildDial(); legend(); leaflet($('sheet'), info);
const hot = window.claude?.hot, kept = await (hot?.ready ? Promise.race([new Promise(r => hot.ready(r)), new Promise(r => setTimeout(r, 800))]) : hot?.data) ?? {};
hot?.snapshot?.(() => ({ mode: S.mode, stage: S.stage, tour: S.tour, spots: S.spots, routes: S.routes, form: S.form, flip: S.flip }));
S.tour = kept.tour ?? S.tour;
fit(); toy.view = structuredClone(toy.cam);
setStage(kept.stage ?? (S.tour ? 0 : LAST), S.tour);
if (kept.mode === 'play') { setMode('play'); Object.assign(S, { spots: kept.spots, routes: kept.routes, form: kept.form, flip: kept.flip }); $('wipe').disabled = !S.routes.some(p => p.length); }
lineUp();
figs.forEach((f, i) => { if (i < 12) { f.x = cur[i * 2]; f.y = cur[i * 2 + 1] + los; } });
$('wait').style.opacity = 0; setTimeout(() => $('wait').hidden = true, 600);
requestAnimationFrame(frame);
window.walkons = { S, eng, toy, figs, setMode, dialTo, snap, throwTo, lineUp };
