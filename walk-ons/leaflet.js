// The instruction sheet that came in the box: what they learned, measured.
const fmt = n => Math.round(n).toLocaleString('en-US');
const short = n => n === 0 ? '0' : n < 1000 ? String(n) : n < 999500 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(1)}M`;
const RED = '#c42a22', BLUE = '#1f4fa0', INK = '#15294f', PAPER = '#fbfaf5';

/** One play as a coach would chalk it: O for offense, X for defense, dashes for the ball. */
function film(f) {
  const W = 300, H = 262, k = W / 53.4, X = x => +((x + 26.7) * k).toFixed(1), Y = y => +(H - (y - f.lo) * k * 0.86).toFixed(1);
  const line = (p, c, w) => `<polyline points="${p.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  let h = `<rect width="${W}" height="${H}" fill="${PAPER}"/>`;
  if (Y(40) > 0) h += `<rect width="${W}" height="${Y(40)}" fill="${RED}" opacity=".14"/>`;
  for (let y = -10; y <= 45; y += 5) if (Y(y) > 0 && Y(y) < H) h += `<path d="M0 ${Y(y)}H${W}" stroke="${y === 0 ? INK : '#d5d9e2'}" stroke-width="${y === 0 ? 1.6 : 1}"/>`;
  h += `<path d="M0 ${Y(10)}H${W}" stroke="#dfa400" stroke-width="2.4"/>`;
  for (const p of f.d) {
    const [x, y] = [X(p[0][0]), Y(p[0][1])], e = p.at(-1);
    h += line(p, BLUE, 1.7) + `<path d="M${x - 4.5} ${y - 4.5}l9 9m0-9l-9 9" stroke="${BLUE}" stroke-width="2.4" stroke-linecap="round"/><circle cx="${X(e[0])}" cy="${Y(e[1])}" r="2.6" fill="${BLUE}"/>`;
  }
  for (const p of f.o) {
    const e = p.at(-1);
    h += line(p, RED, 2.2) + `<circle cx="${X(p[0][0])}" cy="${Y(p[0][1])}" r="5" fill="${PAPER}" stroke="${RED}" stroke-width="2.2"/><circle cx="${X(e[0])}" cy="${Y(e[1])}" r="3" fill="${RED}"/>`;
  }
  h += `<circle cx="${X(0)}" cy="${Y(-6)}" r="5.5" fill="${RED}"/>`;
  if (f.ball) h += `<path d="M${X(0)} ${Y(-6)}L${X(f.ball[0])} ${Y(f.ball[1])}" stroke="${INK}" stroke-width="1.8" stroke-dasharray="5 4"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${f.alt}">${h}</svg>`;
}

// One red, from paper to ink. Second value: the text color that reads best on it.
const RAMP = [['#fbeeea', '#3a0c08'], ['#f6d5cd', '#3a0c08'], ['#efb5a9', '#3a0c08'], ['#e58f81', '#2a0805'], ['#d9675a', '#1d0503'], ['#c0392f', '#fff'], ['#9c231c', '#fff'], ['#741511', '#fff']];

export function leaflet(el, info) {
  const g = info.grid, c = info.study, r = info.run, last = info.stages.at(-1).snaps;
  const pc = v => Math.round(v * 100) + '%', top = Math.max(...c.mine, ...c.rest);
  // Eight even steps from 0 to the best anybody managed.
  const hi = Math.max(...g.cells.map(x => x.conv)), tone = v => RAMP[Math.min(7, Math.floor(v / hi * 8))];
  const cell = (o, d) => g.cells[o * g.at.length + d];
  const bar = (v, was) => `<span><i class="${was ? 'was' : ''}" style="width:${(v / top * 74).toFixed(1)}%"></i>${pc(v)}</span>`;
  el.innerHTML = `
<section>
  <h2>What they worked out for themselves</h2>
  <p>Nobody told them what a route is, or what it means to cover one. They were told where to line up. Every snap is third and ten from the forty. When it ends each side gets one number back, how good the result was for them, and adjusts.</p>
  <div class="films">${info.film.map(f => `<figure>${film(f)}<h3>${f.title}</h3><p class="n">${fmt(f.snaps)} snaps</p><p>${f.text}</p></figure>`).join('')}</div>
  <p class="key"><span><b style="color:${RED}">O</b> offense</span><span><b style="color:${BLUE}">X</b> defense</span><span><b>- - -</b> the throw</span><span><b style="color:#dfa400">—</b> ten yards</span></p>
</section>
<section class="split">
  <div>
    <h2>Each side kept breaking the other</h2>
    <p>Every offense here played every defense, ${fmt(g.n)} snaps a pairing. Read across a row to see how much practice a defense needed before it had that offense solved.</p>
    <p id="tip" aria-live="polite">Point at a square, or tap it, for the details.</p>
  </div>
  <figure>
    <p class="axis" id="ga">Third downs converted. Across: the defense’s practice. Down: the offense’s.</p>
    <table class="grid" aria-describedby="ga"><thead><tr><td></td>${g.at.map(n => `<th scope="col">${short(n)}</th>`).join('')}</tr></thead>
    <tbody>${g.at.map((n, o) => `<tr><th scope="row">${short(n)}</th>${g.at.map((_, d) => { const v = cell(o, d), [bg, ink] = tone(v.conv); return `<td data-o="${o}" data-d="${d}" style="background:${bg};color:${ink}">${pc(v.conv)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>
  </figure>
</section>
<section class="split">
  <div>
    <h2>Cramming works</h2>
    <p>The practice button runs real training in your browser: the same learner that made the players, on your play only. Tested on ${c.plays} random plays with about ${fmt(c.reps)} reps each, it helped every time, by as much as ${c.best} points. It didn’t make them any worse at stopping everything else.</p>
  </div>
  <div class="bars">
    <p>Third downs allowed on average, before practice (pale) and after (dark).</p>
    <div><b>Against the play they practiced</b>${bar(c.mine[0], 1)}${bar(c.mine[1])}</div>
    <div><b>Against everything else</b>${bar(c.rest[0], 1)}${bar(c.rest[1])}</div>
  </div>
</section>
<section>
  <h2>How it was made</h2>
  <div class="facts">
    <div><h3>The players</h3><p>Four small neural networks, ${fmt(r.params)} numbers in all: one shared by the five receivers, one by the seven defenders, one for the quarterback, and one that watches and judges how the play is going. Each player sees where everybody is and picks a direction five times a second.</p></div>
    <div><h3>The practice</h3><p>${fmt(last)} snaps in ${r.minutes} minutes on a laptop processor, with no graphics card. Both sides learned from the same snaps, and some of them were against older versions of the other team, so nobody could forget how to stop an old trick.</p></div>
    <div><h3>The help they got</h3><p>Starting spots, a value for each result, and the rules. A quarter of the practice was the defense facing ordinary football routes picked at random, so that it would be ready for yours. The receivers learned nothing from those. On some snaps the quarterback was made to wait, or told who to throw to, so that everybody got work.</p></div>
    <div><h3>What’s missing</h3><p>There are no linemen, no pass rush and no runs. The four-second clock stands in for the rush. Nobody gets tired and nobody blocks.</p></div>
    <div><h3>The page</h3><p>The physics, the networks, the training and the 3D table were written from scratch for this. No game engine, no machine learning library, no downloaded models or pictures.</p></div>
  </div>
</section>`;
  const tip = el.querySelector('#tip'), say = e => {
    const t = e.target.closest('td[data-o]'); if (!t) return;
    const v = cell(+t.dataset.o, +t.dataset.d);
    tip.textContent = `An offense with ${fmt(g.at[t.dataset.o])} snaps of practice against a defense with ${fmt(g.at[t.dataset.d])}: converts ${pc(v.conv)} of third downs, ${pc(v.comp)} of passes caught, ${pc(v.pick)} intercepted, ${v.yds.toFixed(1)} yards a snap.`;
  };
  const tb = el.querySelector('.grid');
  for (const k of ["pointerover", "click"]) tb.addEventListener(k, say);
}
