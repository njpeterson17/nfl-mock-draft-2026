// Molded plastic football players.
//
// Each pose is a handful of joints. Limbs and pads become distance fields that
// are blended together the way soft plastic fills a mold, then turned into a
// mesh with surface nets. y is up, z is the way the player faces, +x his left hand.

export const MAT = { helmet: 0, jersey: 1, pants: 2, skin: 3, shoe: 4, mask: 5, base: 6, rim: 7, digits: 8, ball: 9, lace: 10 };

const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const POSES = {
  // Mid-stride, leaning in.
  runner: {
    hip: [0, 1.46, 0], chest: [0, 2.1, 0.15], neck: [0, 2.42, 0.22], head: [0, 2.76, 0.3], tilt: 0.18,
    legs: [
      [[0.19, 1.42, 0.02], [0.23, 1.26, 0.58], [0.22, 0.74, 0.44], [0.22, 0.62, 0.72]],
      [[-0.19, 1.42, 0], [-0.22, 0.92, -0.1], [-0.22, 0.46, -0.42], [-0.22, 0.25, -0.2]],
    ],
    arms: [
      [[0.44, 2.28, 0.14], [0.64, 1.88, -0.22], [0.56, 1.58, 0.1]],
      [[-0.44, 2.28, 0.2], [-0.6, 1.88, 0.42], [-0.42, 2.12, 0.8]],
    ],
  },
  // Low and ready, hands out.
  defender: {
    hip: [0, 1.2, -0.2], chest: [0, 1.78, 0.12], neck: [0, 2.08, 0.28], head: [0, 2.38, 0.42], tilt: 0.1,
    legs: [
      [[0.2, 1.18, -0.16], [0.42, 0.86, 0.28], [0.46, 0.4, 0], [0.5, 0.26, 0.3]],
      [[-0.2, 1.18, -0.16], [-0.42, 0.86, 0.28], [-0.46, 0.4, 0], [-0.5, 0.26, 0.3]],
    ],
    arms: [
      [[0.48, 1.94, 0.18], [0.8, 1.6, 0.42], [0.66, 1.78, 0.92]],
      [[-0.48, 1.94, 0.18], [-0.8, 1.6, 0.42], [-0.66, 1.78, 0.92]],
    ],
  },
  // Arm cocked, front foot planted.
  passer: {
    hip: [0, 1.46, 0], chest: [0.02, 2.1, 0], neck: [0, 2.42, 0.03], head: [-0.03, 2.76, 0.08], tilt: 0.02,
    legs: [
      [[-0.19, 1.42, -0.02], [-0.3, 0.94, -0.2], [-0.34, 0.42, -0.5], [-0.46, 0.25, -0.3]],
      [[0.19, 1.42, 0.02], [0.24, 0.98, 0.32], [0.24, 0.42, 0.44], [0.24, 0.25, 0.72]],
    ],
    arms: [
      [[-0.45, 2.32, -0.06], [-0.88, 2.4, -0.2], [-0.84, 2.86, -0.26]],
      [[0.44, 2.28, 0.1], [0.68, 2.06, 0.48], [0.42, 2.26, 0.86]],
    ],
  },
  // Ball tucked away, free hand out.
  carrier: {
    hip: [0, 1.4, 0], chest: [0, 2.0, 0.22], neck: [0, 2.3, 0.34], head: [0, 2.62, 0.46], tilt: 0.26,
    legs: [
      [[0.19, 1.36, 0.02], [0.24, 1.12, 0.62], [0.22, 0.6, 0.6], [0.22, 0.5, 0.88]],
      [[-0.19, 1.36, 0], [-0.24, 0.9, -0.2], [-0.24, 0.5, -0.56], [-0.24, 0.25, -0.38]],
    ],
    arms: [
      [[0.44, 2.18, 0.2], [0.68, 1.78, 0.18], [0.4, 1.72, 0.56]],
      [[-0.44, 2.18, 0.28], [-0.78, 2.0, 0.54], [-0.92, 2.08, 0.98]],
    ],
  },
};

function build(pose) {
  const P = [];
  const cone = (a, b, ra, rb, m, k = 0.07) => P.push({ t: 0, a, b, ra, rb, m, k });
  const egg = (c, r, m, k = 0.08) => P.push({ t: 1, a: c, r, m, k });
  const { hip, chest, neck, head } = pose;
  egg([hip[0], hip[1], hip[2]], [0.33, 0.27, 0.27], MAT.pants, 0.1);
  cone([hip[0], hip[1] + 0.14, hip[2]], chest, 0.25, 0.33, MAT.jersey, 0.12);
  egg([chest[0], chest[1] + 0.12, chest[2]], [0.46, 0.27, 0.32], MAT.jersey, 0.14);
  cone(chest, neck, 0.2, 0.14, MAT.jersey, 0.08);
  for (const [h, kn, an, toe] of pose.legs) {
    cone(h, kn, 0.215, 0.165, MAT.pants, 0.08);
    cone(kn, mid(kn, an, 0.22), 0.165, 0.15, MAT.pants, 0.04);
    cone(mid(kn, an, 0.3), an, 0.14, 0.1, MAT.skin, 0.04);
    cone(an, toe, 0.11, 0.095, MAT.shoe, 0.03);
  }
  for (const [s, e, h] of pose.arms) {
    egg([s[0], s[1] + 0.05, s[2]], [0.24, 0.2, 0.25], MAT.jersey, 0.1);
    cone(s, mid(s, e, 0.62), 0.165, 0.14, MAT.jersey, 0.06);
    cone(mid(s, e, 0.66), e, 0.115, 0.1, MAT.skin, 0.04);
    cone(e, h, 0.1, 0.085, MAT.skin, 0.04);
    egg(h, [0.115, 0.115, 0.115], MAT.skin, 0.04);
  }
  egg(head, [0.29, 0.31, 0.335], MAT.helmet, 0.02);
  return P;
}

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

function prim(p, x, y, z) {
  if (p.t) {
    const dx = (x - p.a[0]) / p.r[0], dy = (y - p.a[1]) / p.r[1], dz = (z - p.a[2]) / p.r[2];
    const k = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return (k - 1) * Math.min(p.r[0], p.r[1], p.r[2]) * 1.05;
  }
  const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2];
  const px = x - p.a[0], py = y - p.a[1], pz = z - p.a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (p.ra + (p.rb - p.ra) * t);
}

function field(P, x, y, z) {
  let d = 9;
  for (const p of P) d = smin(d, prim(p, x, y, z), p.k);
  return d;
}

function material(P, x, y, z) {
  let m = 0, d = 9;
  for (const p of P) {
    const q = prim(p, x, y, z);
    if (q < d) { d = q; m = p.m; }
  }
  return m;
}

/** Surface nets: one vertex per cell the surface crosses, one quad per crossed edge. */
function mesh(P, step, out, num) {
  const lo = [-1.1, 0.12, -0.85], n = [Math.ceil(2.2 / step), Math.ceil(3.1 / step), Math.ceil(2.05 / step)];
  const [nx, ny, nz] = n, sx = 1, sy = nx, sz = nx * ny;
  const F = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let a = 0; a < nx; a++, i++)
    F[i] = field(P, lo[0] + a * step, lo[1] + j * step, lo[2] + k * step);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const at = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let a = 0; a < nx - 1; a++) {
    const i = a + j * sy + k * sz;
    let s = 0;
    for (let c = 0; c < 8; c++) if (F[i + at[c]] < 0) s |= 1 << c;
    if (s === 0 || s === 255) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [p, q] of E) {
      if ((s >> p & 1) === (s >> q & 1)) continue;
      const u = F[i + at[p]], t = u / (u - F[i + at[q]]);
      const L = (c, b) => c >> b & 1;
      x += L(p, 0) + (L(q, 0) - L(p, 0)) * t;
      y += L(p, 1) + (L(q, 1) - L(p, 1)) * t;
      z += L(p, 2) + (L(q, 2) - L(p, 2)) * t;
      m++;
    }
    x = lo[0] + (a + x / m) * step; y = lo[1] + (j + y / m) * step; z = lo[2] + (k + z / m) * step;
    const h = 0.012;
    let gx = field(P, x + h, y, z) - field(P, x - h, y, z);
    let gy = field(P, x, y + h, z) - field(P, x, y - h, z);
    let gz = field(P, x, y, z + h) - field(P, x, y, z - h);
    const l = Math.hypot(gx, gy, gz) || 1;
    // Jersey vertices carry the coordinates of the number printed across them.
    const m0 = material(P, x, y, z), q = gz > 0 ? 1 : -1;
    const on = m0 === MAT.jersey;
    id[i] = out.vert(x, y, z, gx / l, gy / l, gz / l, m0, on ? 0.5 + q * (x - num[0]) / 0.62 : -9, on ? 0.5 + (y - num[1]) / 0.56 : -9);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let a = 1; a < nx - 1; a++) {
    const i = a + j * sy + k * sz, u = F[i] < 0;
    if (u !== F[i + sx] < 0) out.quad(id[i], id[i - sy], id[i - sy - sz], id[i - sz], u);
    if (u !== F[i + sy] < 0) out.quad(id[i], id[i - sz], id[i - sz - sx], id[i - sx], u);
    if (u !== F[i + sz] < 0) out.quad(id[i], id[i - sx], id[i - sx - sy], id[i - sy], u);
  }
}

export class Mesh {
  constructor() { this.v = []; this.i = []; this.n = 0; }
  vert(x, y, z, nx, ny, nz, m, u = 0, w = 0) {
    this.v.push(x, y, z, nx, ny, nz, m, u, w);
    return this.n++;
  }
  quad(a, b, c, d, f) {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (f) this.i.push(a, b, c, a, c, d); else this.i.push(a, c, b, a, d, c);
  }
  /** Spin a profile of [radius, height, material] around the y axis. */
  lathe(prof, seg = 36, sx = 1, sz = 1) {
    for (let k = 0; k + 1 < prof.length; k++) {
      const [r0, y0, m] = prof[k], [r1, y1] = prof[k + 1];
      const l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
      const s = this.n;
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
        this.vert(r0 * c * sx, y0, r0 * q * sz, nr * c, ny, nr * q, m);
        this.vert(r1 * c * sx, y1, r1 * q * sz, nr * c, ny, nr * q, m);
      }
      for (let i = 0; i < seg; i++) this.quad(s + i * 2, s + i * 2 + 1, s + i * 2 + 3, s + i * 2 + 2, true);
    }
    return this;
  }
  /** A bent wire. */
  tube(pts, r, m, seg = 7) {
    const s = this.n;
    pts.forEach((p, k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l = Math.hypot(...t) || 1; t = t.map(x => x / l);
      const up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let u = [up[1] * t[2] - up[2] * t[1], up[2] * t[0] - up[0] * t[2], up[0] * t[1] - up[1] * t[0]];
      const q = Math.hypot(...u) || 1; u = u.map(x => x / q);
      const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      for (let i = 0; i < seg; i++) {
        const g = i / seg * Math.PI * 2, c = Math.cos(g), d = Math.sin(g);
        const nn = [0, 1, 2].map(x => u[x] * c + w[x] * d);
        this.vert(p[0] + nn[0] * r, p[1] + nn[1] * r, p[2] + nn[2] * r, ...nn, m);
      }
    });
    for (let k = 0; k + 1 < pts.length; k++) for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      this.quad(s + k * seg + i, s + k * seg + j, s + (k + 1) * seg + j, s + (k + 1) * seg + i, true);
    }
    return this;
  }
  /** Box with a small bevel. c = centre, h = half sizes. */
  box(c, h, m, b = 0.12) {
    const ax = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
    for (const [a, u, w] of ax) for (const s of [1, -1]) {
      const nrm = [0, 0, 0]; nrm[a] = s;
      const base = this.n;
      for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const v = [0, 0, 0];
        v[a] = c[a] + s * h[a]; v[u] = c[u] + p * (h[u] - b); v[w] = c[w] + q * (h[w] - b);
        this.vert(...v, ...nrm, m, p * 0.5 + 0.5, q * 0.5 + 0.5);
      }
      this.quad(base, base + 1, base + 2, base + 3, s > 0);
    }
    for (const [a, u, w] of ax) for (const s of [1, -1]) for (const t of [1, -1]) {
      // edge strip between face a (sign s) and face u (sign t)
      const nrm = [0, 0, 0]; nrm[a] = s * 0.7071; nrm[u] = t * 0.7071;
      const base = this.n;
      for (const [f, q] of [[0, -1], [1, -1], [1, 1], [0, 1]]) {
        const v = [0, 0, 0];
        v[a] = c[a] + s * (h[a] - (f ? b : 0)); v[u] = c[u] + t * (h[u] - (f ? 0 : b)); v[w] = c[w] + q * (h[w] - b);
        this.vert(...v, ...nrm, m);
      }
      this.quad(base, base + 1, base + 2, base + 3, s * t > 0);
    }
    return this;
  }
}

export function figure(name, step = 0.058) {
  const pose = POSES[name], g = new Mesh();
  mesh(build(pose), step, g, [pose.chest[0], pose.chest[1] + 0.06]);
  // Face mask: three bars and an upright, bolted to the helmet.
  const [hx, hy, hz] = pose.head, bend = (y, r) => {
    const p = [];
    for (let i = 0; i <= 10; i++) {
      const a = -1.25 + i * 0.25;
      p.push([hx + Math.sin(a) * 0.31, hy + y, hz + Math.cos(a) * r]);
    }
    return p;
  };
  g.tube(bend(-0.06, 0.43), 0.026, MAT.mask).tube(bend(-0.17, 0.41), 0.026, MAT.mask).tube(bend(-0.27, 0.35), 0.026, MAT.mask);
  g.tube([[hx, hy - 0.05, hz + 0.44], [hx, hy - 0.17, hz + 0.42], [hx, hy - 0.27, hz + 0.36]], 0.024, MAT.mask);
  // Helmet stripe.
  const st = [];
  for (let i = 0; i <= 12; i++) {
    const a = -0.5 + i * 0.27;
    st.push([hx, hy + Math.sin(a) * 0.312, hz + Math.cos(a) * 0.337]);
  }
  g.tube(st, 0.04, MAT.lace, 6);
  return g;
}

/** The stand each player is glued to. Drawn with every pose. */
export const stand = () => new Mesh().lathe([
  [0, 0.2, MAT.base], [0.8, 0.2, MAT.rim], [0.86, 0.19, MAT.rim], [0.95, 0.13, MAT.base], [0.98, 0.05, MAT.base], [0.95, 0, MAT.base],
].reverse(), 40);

/** A little felt football, long axis along z. */
export function football() {
  const g = new Mesh(), prof = [];
  for (let i = 0; i <= 14; i++) {
    const t = -1 + i / 7;
    prof.push([0.25 * Math.pow(Math.max(0, 1 - t * t), 0.72), t * 0.44, Math.abs(t) > 0.52 && Math.abs(t) < 0.7 ? MAT.lace : MAT.ball]);
  }
  g.lathe(prof, 20);
  // stand it along z
  for (let i = 0; i < g.v.length; i += 9) {
    const [x, y, z, a, b, c] = g.v.slice(i, i + 6);
    g.v.splice(i, 6, x, -z, y, a, -c, b);
  }
  g.tube([[0, 0.25, -0.13], [0, 0.262, 0], [0, 0.25, 0.13]], 0.022, MAT.lace, 6);
  return g;
}
