// The football engine: the same Rust that trained the players, compiled for the browser.

export const IO = { P: 0, V: 24, T: 48, PHASE: 49, BALL: 50, LAND: 53, TARGET: 55, CARRIER: 56, HERO: 57, OUT: 58, YDS: 59, AIR: 60, TOTAL: 61, D2G: 62, VALUE: 63, MIND: 64, AIRYDS: 71, LOOK: 80, TALLY: 200 };
export const PHASE = { HOLD: 0, AIR: 1, RUN: 2, DEAD: 3 };
export const OUT = { NONE: 0, INC: 1, TACKLED: 2, TD: 3, INT: 4, CLOCK: 5, AWAY: 6, OOB: 7, BROKEN: 8 };

export class Engine {
  static async start(bytes) {
    const { instance } = await WebAssembly.instantiate(bytes);
    return new Engine(instance.exports);
  }
  constructor(w) { this.w = w; }
  /** Fresh view every time: the memory can move when it grows. */
  get io() {
    const b = this.w.memory.buffer;
    if (this.buf !== b) { this.buf = b; this.view = new Float32Array(b, this.w.io_ptr(), 4096); }
    return this.view;
  }
  team(bytes) {
    const p = this.w.alloc(bytes.length);
    new Uint8Array(this.w.memory.buffer, p, bytes.length).set(bytes);
    return this.w.add_team(p);
  }
  /** Read or replace a team's defenders as raw floats. */
  defenders(team, put) {
    const n = this.w.size_of_net(2), p = this.dp ??= this.w.alloc(n * 4);
    if (put) new Float32Array(this.w.memory.buffer, p, n).set(put);
    this.w.defenders(team, p, put ? 1 : 0);
    return put ?? new Float32Array(this.w.memory.buffer, p, n).slice();
  }
  /** routes: five lists of [x, y] in yards from the line of scrimmage; an empty list means "your call". */
  setPlay(spots, routes, d2g) {
    const io = this.io; let a = 0;
    spots.forEach((s, r) => {
      const pts = routes[r].slice(0, 24);
      io[a++] = s[0]; io[a++] = s[1]; io[a++] = pts.length; io[a++] = 1;
      for (const q of pts) { io[a++] = q[0]; io[a++] = q[1]; }
    });
    this.w.set_play(d2g);
  }
  tally() {
    const t = this.io.slice(IO.TALLY, IO.TALLY + 11);
    return { snaps: t[0], throws: t[1], caught: t[2], picks: t[3], tds: t[4], yards: t[5], ep: t[6], clock: t[7], firsts: t[8], plain: t[9], plainFirsts: t[10] };
  }
}
