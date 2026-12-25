// The tin table: a small WebGL2 renderer written for this one object.
//
// World space: x = sideline to sideline, y = up, z = toward the viewer.
// Board space: bx = x, by = yards upfield (the goal line is always by = 40).

import { MAT, Mesh, figure, stand, football } from './figures.js';

const VERT_IN = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aM;
layout(location=3) in vec4 iA; layout(location=4) in vec4 iB; layout(location=5) in vec4 iC;
uniform mat4 uVP, uSVP;
mat3 rot(float yaw, float tx, float tz){
  float c=cos(yaw), s=sin(yaw), a=cos(tx), b=sin(tx), e=cos(tz), f=sin(tz);
  mat3 Y=mat3(c,0.,-s, 0.,1.,0., s,0.,c), X=mat3(1.,0.,0., 0.,a,b, 0.,-b,a), Z=mat3(e,f,0., -f,e,0., 0.,0.,1.);
  return Y*X*Z;
}`;

const LIGHT = `
uniform vec3 uEye, uL; uniform highp sampler2DShadow uSh;
in vec3 vP, vN; in vec4 vS; out vec4 o;
float shade(vec4 s, float nl){
  vec3 q=s.xyz/s.w*.5+.5; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return 1.;
  float b=mix(.0032,.0012,nl), r=0.; vec2 t=vec2(1./1536.);
  // Each tap is already a 2x2 average in hardware.
  r=texture(uSh,vec3(q.xy,q.z-b));
  r+=texture(uSh,vec3(q.xy+vec2(.6,1.5)*t,q.z-b))+texture(uSh,vec3(q.xy+vec2(-1.5,.6)*t,q.z-b));
  r+=texture(uSh,vec3(q.xy+vec2(-.6,-1.5)*t,q.z-b))+texture(uSh,vec3(q.xy+vec2(1.5,-.6)*t,q.z-b));
  return r*.2;
}
vec3 room(vec3 r){
  vec3 c=mix(vec3(.030,.020,.016),vec3(.20,.17,.16),smoothstep(-.2,1.,r.y));
  c+=vec3(2.6,2.1,1.5)*smoothstep(.90,.965,dot(r,normalize(vec3(-.42,.80,.30))));
  c+=vec3(.55,.75,1.1)*.55*smoothstep(.86,.95,dot(r,normalize(vec3(.80,.52,-.10))));
  c+=vec3(.5,.33,.2)*smoothstep(.25,.0,abs(r.y-.10))*smoothstep(.0,-.9,r.z)*.7;
  if(r.z<-.2){ // four panes across the room
    vec2 w=(r.xy/-r.z-vec2(-.50,1.02))/vec2(.40,.34), a=abs(w), e=vec2(.10);
    vec2 k=smoothstep(vec2(1.)+e,vec2(1.)-e,a)*smoothstep(vec2(.03),vec2(.13),a);
    c+=vec3(.86,1.,1.18)*.85*k.x*k.y;
  }
  return c;
}
vec3 lit(vec3 alb, vec3 N, float rough, float f0, float ao){
  vec3 V=normalize(uEye-vP), H=normalize(uL+V);
  float nl=max(dot(N,uL),0.), nv=max(dot(N,V),.02), nh=max(dot(N,H),0.), vh=max(dot(V,H),0.);
  float sh=nl>0.?shade(vS,nl):0.;
  float a=rough*rough, d=nh*nh*(a*a-1.)+1., D=a*a/(3.1416*d*d);
  float F=f0+(1.-f0)*pow(1.-vh,5.), Fe=f0+(max(1.-rough,f0)-f0)*pow(1.-nv,5.);
  vec3 hemi=mix(vec3(.10,.075,.06),vec3(.42,.40,.43),N.y*.5+.5)*ao;
  vec3 key=vec3(1.86,1.62,1.32);
  vec3 c=alb*(hemi+key*nl*sh*.92)+key*min(D*F*.28,3.)*nl*sh;
  c+=room(reflect(-V,N))*Fe*ao*(1.-rough*.6);
  return c;
}
vec4 film(vec3 c){ c*=1.02; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return vec4(sqrt(clamp(c,0.,1.)),1.); }`;

const SOLID_V = VERT_IN + `
out vec3 vP,vN,vU; out vec4 vS; flat out vec4 vI; out float vH;
void main(){
  mat3 R=rot(iB.x,iB.y,iB.z); vec3 p=R*(aP*iA.w)+iA.xyz;
  vP=p; vN=R*aN; vU=aM; vI=iC; vH=aP.y; vS=uSVP*vec4(p,1.); gl_Position=uVP*vec4(p,1.);
}`;
const SOLID_F = `#version 300 es
precision highp float; precision highp int;
in vec3 vU; flat in vec4 vI; in float vH;
uniform vec3 uPal[33]; uniform sampler2D uNum;` + LIGHT + `
void main(){
  int m=int(vU.x+.5); vec3 N=normalize(vN); float r=.36,f=.05,ao=1.;
  vec3 c;
  {
    c=pow(uPal[int(vI.x)*11+min(m,10)],vec3(2.2));
    if(m==1&&vU.y>0.&&vU.y<1.&&vU.z>0.&&vU.z<1.){
      float n=vI.y; vec2 q=vec2(mod(n,4.),floor(n/4.)); vec4 t=texture(uNum,(q+vec2(vU.y,1.-vU.z))*.25);
      c=mix(c,vec3(.93,.91,.85),smoothstep(.35,.6,t.a));
    }
    if(m==0){ r=.20; f=.06; } if(m==5){ r=.3; } if(m==9){ r=.85; f=.02; } if(m==3||m==4) r=.5;
    if(vH<1.6&&m<6) ao=.45+.55*smoothstep(.2,1.4,vH);
  }
  c=mix(c,c*1.25+.05,vI.z);
  vec3 L=lit(c,N,r,f,ao);
  L+=vI.z*pow(1.-max(dot(N,normalize(uEye-vP)),0.),2.5)*vec3(1.,.93,.7)*.9;
  o=film(L);
}`;
const TEX_F = `#version 300 es
precision highp float;
in vec3 vU; flat in vec4 vI; in float vH; uniform sampler2D uT; uniform float uKind;` + LIGHT + `
float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec4 t=texture(uT,vU.yz); vec3 c=pow(t.rgb,vec3(2.2)), N=normalize(vN); float r=.34,f=.055,ao=1.;
  if(uKind<.5){ // printed tin: slightly wavy, lacquered
    vec2 q=vP.xz*.16; float e=.35;
    N=normalize(N+vec3(n2(q)-n2(q+vec2(e,0.)),0.,n2(q)-n2(q+vec2(0.,e)))*.022);
    r=.26+.10*n2(vP.xz*1.7); f=.075;
    ao=1.-.35*(smoothstep(27.5,30.2,abs(vP.x)));
  } else if(uKind<1.5){ r=.6; f=.04; } // card
  else { r=.55; f=.04; float d=length((vP.xz-vec2(0.,-17.))/vec2(1.25,1.)); ao=mix(.32,1.,smoothstep(26.,60.,d)); c*=mix(1.,.10,smoothstep(38.,120.,d)); }
  vec3 L=lit(c,N,r,f,ao);
  if(uKind>1.5){ float d=length((vP.xz-vec2(0.,-17.))/vec2(1.25,1.)); L*=mix(1.,.22,smoothstep(40.,105.,d)); }
  o=film(L);
}`;
const DEPTH_V = VERT_IN + `
void main(){ mat3 R=rot(iB.x,iB.y,iB.z); gl_Position=uSVP*vec4(R*(aP*iA.w)+iA.xyz,1.); }`;
const DEPTH_F = `#version 300 es
precision mediump float; void main(){}`;

const INK_V = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; layout(location=2) in vec3 aU;
uniform mat4 uVP; out vec4 vC; out vec3 vU; out vec2 vW;
void main(){ vC=aC; vU=aU; vW=aP.xz; gl_Position=uVP*vec4(aP,1.); }`;
const INK_F = `#version 300 es
precision highp float; in vec4 vC; in vec3 vU; in vec2 vW; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  float a=vC.a;
  if(vU.z<.5){ a*=smoothstep(1.,.55,abs(vU.y)); }                                  // plain stroke
  else if(vU.z<1.5){ float d=length(vU.xy); a*=smoothstep(1.,.15,d); }              // soft blob
  else if(vU.z<2.5){ a*=smoothstep(1.,.7,abs(vU.y))*(.62+.55*n2(vW*7.))*smoothstep(.12,.42,n2(vW*19.)+.28); } // grease pencil
  else if(vU.z<3.5){ float d=length(vU.xy); a*=smoothstep(1.,.95,d)*smoothstep(.76,.81,d); }  // ring
  else { a*=smoothstep(1.,.6,abs(vU.y))*step(.45,fract(vU.x*.8)); }                 // dashes
  o=vec4(vC.rgb*a,a);
}`;

const FULL_V = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,1.,1.); }`;
const BG_F = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform float uAsp, uT; uniform vec4 uBk[26]; uniform vec3 uBc[26];
void main(){
  vec3 c=mix(vec3(.105,.062,.043),vec3(.055,.036,.034),smoothstep(.45,1.,uv.y));
  c+=vec3(.20,.105,.045)*exp(-3.2*length((uv-vec2(.10,1.02))*vec2(uAsp*.75,1.5)));
  for(int i=0;i<26;i++){ float d=length((uv-uBk[i].xy)*vec2(uAsp,1.))/uBk[i].z;
    float tw=.82+.18*sin(uT*.7+uBk[i].w*40.);
    c+=uBc[i]*uBk[i].w*tw*(smoothstep(1.,.86,d)*(.55+.45*smoothstep(.2,1.,d))); }
  o=vec4(sqrt(clamp(c,0.,1.)),1.);
}`;
const BLUR_F = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uT; uniform vec2 uD;
void main(){ vec3 c=texture(uT,uv).rgb*.227; float w[4]=float[4](.1946,.1216,.0540,.0162);
  for(int i=0;i<4;i++){ vec2 d=uD*(float(i)*1.6+1.); c+=(texture(uT,uv+d).rgb+texture(uT,uv-d).rgb)*w[i]; } o=vec4(c,1.); }`;
const POST_F = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uT,uB; uniform vec2 uF; uniform float uS;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uS)*43758.5453); }
void main(){
  vec3 a=texture(uT,uv).rgb, b=texture(uB,uv).rgb;
  float k=smoothstep(uF.x-.02,uF.x-.30,uv.y)*.85+smoothstep(uF.y,uF.y+.16,uv.y);
  vec3 c=mix(a,b,clamp(k,0.,1.)); c+=max(b-.62,0.)*.42;
  vec2 q=uv-.5; c*=1.-dot(q,q)*.62;
  c=mix(c,c*c*(3.-2.*c),.22);
  c+=(h(uv*937.)-.5)*.026;
  o=vec4(c,1.);
}`;

// ---------------------------------------------------------------- matrices
const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const look = (e, t, up = [0, 1, 0]) => {
  const z = unit(sub(e, t)), x = unit(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
};
const persp = (fov, asp, n, f) => {
  const t = 1 / Math.tan(fov / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
};
const ortho = (l, r, b, t, n, f) => new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export const INK = { white: hex('#f6f2e6'), red: hex('#d9342b'), blue: hex('#2b62b8'), yellow: hex('#ffcf3a'), black: hex('#14110f') };

// helmet jersey pants skin shoe mask base rim (digits) ball lace
const TEAMS = [
  ['#f4f1e8', '#cf2a24', '#f4f1e8', '#b98360', '#2a2320', '#c9281f', '#a81d18', '#d9342b', '#ffffff', '#7a3f1f', '#cf2a24'],
  ['#1f4fa0', '#1f4fa0', '#e9e6dc', '#8a5a3c', '#26211f', '#e9e6dc', '#173f86', '#2b62b8', '#ffffff', '#7a3f1f', '#f4f1e8'],
  ['#c22a22', '#c22a22', '#d8d6d0', '#d8d6d0', '#2a2320', '#d8d6d0', '#c22a22', '#d8d6d0', '#ffffff', '#7a3a1c', '#f6f2e6'], // hardware, ball
];

export const NUMBERS = ['1', '2', '3', '4', '5', '12', '21', '24', '28', '52', '55', '31', '33'];
const FACE = '"Bowlby One", "Arial Black", sans-serif';

export class Toy {
  constructor(canvas) {
    this.c = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This page draws its table with WebGL2, which this browser has turned off.');
    this.p = {
      solid: this.prog(SOLID_V, SOLID_F), tex: this.prog(SOLID_V, TEX_F), depth: this.prog(DEPTH_V, DEPTH_F),
      ink: this.prog(INK_V, INK_F), bg: this.prog(FULL_V, BG_F), blur: this.prog(FULL_V, BLUR_F), post: this.prog(FULL_V, POST_F),
    };
    this.L = unit([-0.46, 0.80, 0.30]);
    this.cam = { eye: [0, 40, 38], at: [0, 0, -17], fov: 0.66 };
    this.view = { eye: [0, 40, 38], at: [0, 0, -17], fov: 0.66 };
    this.meshes = {};
    this.empty = gl.createVertexArray();
    this.inst = gl.createBuffer();
    this.ink = { a: new Float32Array(10 * 24000), n: 0, b: gl.createBuffer(), v: gl.createVertexArray() };
    gl.bindVertexArray(this.ink.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ink.b);
    gl.bufferData(gl.ARRAY_BUFFER, this.ink.a.byteLength, gl.DYNAMIC_DRAW);
    [[0, 3, 0], [1, 4, 12], [2, 3, 28]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, o); });
    gl.bindVertexArray(null);
    this.shadow();
    this.tex = {};
    this.furniture();
    const bk = [], bc = [], cols = [[.95, .32, .16], [.98, .70, .25], [.25, .62, .38], [.30, .48, .95], [.95, .85, .62]];
    let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 26; i++) { bk.push(rnd() * 1.1 - .05, .80 + rnd() * .24, .012 + rnd() * .026, .10 + rnd() * .30); bc.push(...cols[i % 5]); }
    this.bk = new Float32Array(bk); this.bc = new Float32Array(bc);
    this.t = 0;
  }

  prog(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const h = gl.createShader(t);
      gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) + '\n' + s.split('\n').map((x, i) => `${i + 1} ${x}`).join('\n'));
      gl.attachShader(p, h);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const k = gl.getActiveUniform(p, i).name;
      u[k.replace('[0]', '')] = gl.getUniformLocation(p, k);
    }
    return { p, u };
  }

  upload(name, m) {
    const gl = this.gl, v = gl.createVertexArray(), b = gl.createBuffer(), e = gl.createBuffer();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 12], [2, 3, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 36, o); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    for (const l of [3, 4, 5]) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); }
    gl.bindVertexArray(null);
    this.meshes[name] = { v, n: m.i.length };
  }

  /** Mold the figures, one per frame so the page stays responsive. */
  async mold(progress) {
    this.upload('stand', stand());
    this.upload('ball', football());
    const names = ['runner', 'defender', 'passer', 'carrier'];
    for (let i = 0; i < names.length; i++) {
      this.upload(names[i], figure(names[i]));
      progress?.((i + 1) / names.length);
      await new Promise(r => setTimeout(r));
    }
  }

  furniture() {
    const g = new Mesh(), hw = 30, near = 14, far = -52.5;
    // field plate
    const plate = new Mesh();
    for (const [x, z, u, v] of [[-hw, near, 0, 1], [hw, near, 1, 1], [hw, far, 1, 0], [-hw, far, 0, 0]]) plate.vert(x, 0, z, 0, 1, 0, 0, u, v);
    plate.quad(0, 1, 2, 3, true);
    this.upload('plate', plate);
    // rails, corners and the tin body under them
    const zc = (near + far) / 2, zl = (near - far) / 2;
    g.box([-hw - 0.7, 0.1, zc], [0.7, 0.85, zl + 0.6], MAT.helmet, 0.3).box([hw + 0.7, 0.1, zc], [0.7, 0.85, zl + 0.6], MAT.helmet, 0.3);
    g.box([0, 0.1, near + 0.7], [hw + 0.4, 0.85, 0.7], MAT.helmet, 0.3);
    g.box([0, -2.1, zc], [hw + 1.0, 1.6, zl + 1.0], MAT.pants, 0.2);
    for (const x of [-1, 1]) for (const z of [near + 0.7, far + 0.3]) g.lathe([[0, 1.25, MAT.rim], [1.0, 1.2, MAT.rim], [1.25, 0.95, MAT.rim], [1.3, 0.2, MAT.rim], [1.3, -3.7, MAT.rim]].reverse(), 24), shift(g, x * (hw + 0.7), 0, z);
    this.upload('rails', g);
    // grandstand
    const st = new Mesh(), top = 9.5, lean = 2.6;
    for (const [x, y, u, v] of [[-hw - 1, -0.5, 0, 1], [hw + 1, -0.5, 1, 1], [hw + 1, top, 1, 0], [-hw - 1, top, 0, 0]]) st.vert(x, y, far - 0.6 - (y / top) * lean, 0, 0.26, 0.965, 0, u, v);
    st.quad(0, 1, 2, 3, true);
    this.upload('crowd', st);
    const sb = new Mesh();
    for (const [x, y, u, v] of [[-15, 4.2, 0, 1], [15, 4.2, 1, 1], [15, 15.2, 1, 0], [-15, 15.2, 0, 0]]) sb.vert(x, y, far - 1.5, 0, 0, 1, 0, u, v);
    sb.quad(0, 1, 2, 3, true);
    this.upload('board', sb);
    const br = new Mesh();
    br.box([0, 9.7, far - 2.1], [15.6, 6.1, 0.42], MAT.helmet, 0.2).box([-11, 1.8, far - 2.3], [0.5, 4, 0.3], MAT.pants, 0.1).box([11, 1.8, far - 2.3], [0.5, 4, 0.3], MAT.pants, 0.1);
    this.upload('frame', br);
    const fl = new Mesh();
    for (const [x, z] of [[-260, 160], [260, 160], [260, -260], [-260, -260]]) fl.vert(x, -3.7, z, 0, 1, 0, 0, x / 46, z / 46);
    fl.quad(0, 1, 2, 3, true);
    this.upload('floor', fl);
    this.print();
  }

  /** Everything that would have been lithographed. Call again once fonts arrive. */
  print() {
    this.tex.field = this.texture(this.tex.field, paintField());
    this.tex.crowd = this.texture(this.tex.crowd, paintCrowd());
    this.tex.nums = this.texture(this.tex.nums, paintNumbers());
    this.tex.floor = this.texture(this.tex.floor, paintFloor(), true);
    this.sign(this.words ?? { big: '0', small: 'snaps of practice' });
  }

  /** The scoreboard at the far end. */
  sign(w) {
    this.words = w;
    const c = this.signCanvas ??= Object.assign(document.createElement('canvas'), { width: 1024, height: 376 });
    paintSign(c, w);
    this.tex.sign = this.texture(this.tex.sign, c);
  }

  texture(old, img, repeat) {
    const gl = this.gl, t = old ?? gl.createTexture(), an = this.an ??= gl.getExtension('EXT_texture_filter_anisotropic');
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }

  shadow() {
    const gl = this.gl, S = 1536, t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.sh = { t, f, S };
    const c = [0, 0, -19];
    this.svp = mul(ortho(-44, 44, -42, 42, 10, 190), look([c[0] + this.L[0] * 100, c[1] + this.L[1] * 100, c[2] + this.L[2] * 100], c, [0, 0, -1]));
  }

  size(w, h, dpr) {
    const gl = this.gl, W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(h * dpr));
    this.css = [w, h];
    if (this.W === W && this.H === H) return;
    this.W = this.c.width = W; this.H = this.c.height = H;
    for (const k of ['ms', 'full', 'h1', 'h2']) if (this[k]) { gl.deleteFramebuffer(this[k].f); this[k].t && gl.deleteTexture(this[k].t); this[k].r?.forEach(r => gl.deleteRenderbuffer(r)); }
    const target = (w, h) => {
      const t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h };
    };
    this.full = target(W, H); this.h1 = target(W >> 1, H >> 1); this.h2 = target(W >> 1, H >> 1);
    const f = gl.createFramebuffer(), r = [gl.createRenderbuffer(), gl.createRenderbuffer()], n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([k, a], i) => {
      gl.bindRenderbuffer(gl.RENDERBUFFER, r[i]);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, k, W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, r[i]);
    });
    this.ms = { f, r };
  }

  // ---- marks on the field ------------------------------------------------
  tri(ps, col, al, us, kind) {
    const k = this.ink;
    if (k.n + ps.length > 24000) return;
    ps.forEach((p, i) => k.a.set([p[0], p[1], p[2], col[0], col[1], col[2], al, us[i][0], us[i][1], kind], (k.n + i) * 10));
    k.n += ps.length;
  }
  /** pts in board space [bx, by]. kind 0 smooth, 2 grease pencil, 4 dashes. */
  stroke(pts, w, col, al, kind = 0, y = 0.05, fade) {
    let run = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
      if (l < 1e-4) continue;
      const nx = -dy / l * w, ny = dx / l * w, ex = dx / l * w * 0.5, ey = dy / l * w * 0.5;
      const q = [[ax + nx - ex, y, -(ay + ny - ey)], [ax - nx - ex, y, -(ay - ny - ey)], [bx - nx + ex, y, -(by - ny + ey)], [bx + nx + ex, y, -(by + ny + ey)]];
      const u = [[run, 1], [run, -1], [run + l, -1], [run + l, 1]];
      const a = fade ? al * fade(i / (pts.length - 1)) : al;
      this.tri([q[0], q[1], q[2], q[0], q[2], q[3]], col, a, [u[0], u[1], u[2], u[0], u[2], u[3]], kind);
      run += l;
    }
  }
  /** kind 1 soft blob, 3 ring. */
  disc(bx, by, r, col, al, kind = 1, y = 0.04) {
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [[bx + a * r, y, -by + b * r], [a, b]]);
    const o = [0, 1, 2, 0, 2, 3];
    this.tri(o.map(i => q[i][0]), col, al, o.map(i => q[i][1]), kind);
  }

  // ---- camera ------------------------------------------------------------
  /** Back away along a fixed angle until every listed corner fits. `pad` = [left, right, top, bottom] in CSS px. */
  frame(pts, elev, fov = 0.62, at = [0, 0, -20], pad = [10, 10, 10, 10]) {
    const asp = this.css[0] / this.css[1], P = persp(fov, asp, 1, 900);
    const X0 = pad[0] / this.css[0] * 2 - 1, X1 = 1 - pad[1] / this.css[0] * 2, Y1 = 1 - pad[2] / this.css[1] * 2, Y0 = pad[3] / this.css[1] * 2 - 1;
    let lo = 20, hi = 400, c;
    for (let i = 0; i < 26; i++) {
      const d = (lo + hi) / 2;
      let box, tgt = [...at];
      // slide the target so the picture is centred, then test the fit
      for (let k = 0; k < 4; k++) {
        const eye = [tgt[0], tgt[1] + Math.sin(elev) * d, tgt[2] + Math.cos(elev) * d], m = mul(P, look(eye, tgt));
        box = [9, -9, 9, -9];
        for (const [x, y, z] of pts) {
          const w = m[3] * x + m[7] * y + m[11] * z + m[15], sx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, sy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
          box = [Math.min(box[0], sx), Math.max(box[1], sx), Math.min(box[2], sy), Math.max(box[3], sy)];
        }
        const off = (box[2] + box[3]) / 2 - (Y0 + Y1) / 2;
        tgt = [0, 0, tgt[2] - off * Math.tan(fov / 2) * d / Math.max(0.3, Math.sin(elev)) * 0.9];
        c = { eye, at: tgt, fov };
      }
      const fits = box[1] - box[0] <= X1 - X0 && box[3] - box[2] <= Y1 - Y0;
      if (fits) hi = d; else lo = d;
    }
    this.cam = c;
  }
  project(bx, y, by) {
    const m = this.vp, z = -by, w = m[3] * bx + m[7] * y + m[11] * z + m[15];
    return [((m[0] * bx + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.css[0], (0.5 - (m[1] * bx + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.css[1]];
  }
  /** Screen point to board space at height y. */
  pick(sx, sy, y = 0) {
    const { eye, at, fov } = this.view, f = unit(sub(at, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f);
    const t = Math.tan(fov / 2), a = this.css[0] / this.css[1], px = (sx / this.css[0] * 2 - 1) * t * a, py = (1 - sy / this.css[1] * 2) * t;
    const d = [0, 1, 2].map(i => f[i] + r[i] * px + u[i] * py), k = (y - eye[1]) / d[1];
    return [eye[0] + d[0] * k, -(eye[2] + d[2] * k)];
  }

  instances(list, name) {
    // each: [x, y, z, scale, yaw, tiltx, tiltz, 0, palette, number, glow, 0]
    const gl = this.gl, m = this.meshes[name];
    if (!m || !list.length) return;
    gl.bindVertexArray(m.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.flat()), gl.STREAM_DRAW);
    [[3, 0], [4, 16], [5, 32]].forEach(([l, o]) => gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, o));
    gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, list.length);
  }

  /**
   * figs: [{x, y, hop, yaw, tx, tz, pose, team, num, glow}], ball: {x, y, z, yaw, pitch, roll} or null.
   * Coordinates are board space; the caller has already pushed any ink.
   */
  draw(figs, ball, dt, still) {
    const gl = this.gl, { p } = this;
    this.t += dt;
    const k = 1 - Math.exp(-dt * 2.6);
    for (const f of ['eye', 'at']) for (let i = 0; i < 3; i++) this.view[f][i] += (this.cam[f][i] - this.view[f][i]) * k;
    this.view.fov += (this.cam.fov - this.view.fov) * k;
    const sway = still ? 0 : 1, eye = [this.view.eye[0] + Math.sin(this.t * 0.13) * 1.3 * sway, this.view.eye[1] + Math.sin(this.t * 0.17) * 0.5 * sway, this.view.eye[2]];
    const vp = this.vp = mul(persp(this.view.fov, this.W / this.H, 4, 420), look(eye, this.view.at));

    const S = 1.3, by = {}, all = [];
    figs.forEach((f, i) => {
      const row = [f.x, (f.hop ?? 0) + i * 0.011, -f.y, S, f.yaw, f.tx ?? 0, f.tz ?? 0, 0, f.team, f.num, f.glow ?? 0, 0];
      (by[f.pose] ??= []).push(row); all.push(row);
    });
    const fixed = [[0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0]];
    const balls = ball ? [[ball.x, ball.z, -ball.y, ball.s ?? 1.25, ball.yaw ?? 0, ball.pitch ?? 0, ball.roll ?? 0, 0, 2, 0, 0, 0]] : [];

    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true);
    // shadow
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sh.f);
    gl.viewport(0, 0, this.sh.S, this.sh.S);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p.depth.p);
    gl.uniformMatrix4fv(p.depth.u.uSVP, false, this.svp);
    for (const n in by) this.instances(by[n], n);
    this.instances(all, 'stand');
    this.instances(balls, 'ball');
    for (const n of ['rails', 'frame', 'crowd']) this.instances(fixed, n);

    // scene
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms.f);
    gl.viewport(0, 0, this.W, this.H);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    // Front to back, so that hidden surfaces cost nothing.
    const common = q => {
      gl.useProgram(q.p);
      gl.uniformMatrix4fv(q.u.uVP, false, vp);
      gl.uniformMatrix4fv(q.u.uSVP, false, this.svp);
      gl.uniform3fv(q.u.uEye, eye);
      gl.uniform3fv(q.u.uL, this.L);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.sh.t); gl.uniform1i(q.u.uSh, 1);
      gl.activeTexture(gl.TEXTURE0);
    };
    common(p.solid);
    gl.uniform3fv(p.solid.u.uPal, this.pal ??= new Float32Array(TEAMS.flat().flatMap(hex)));
    gl.uniform1i(p.solid.u.uNum, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.nums);
    this.instances(fixed, 'rails');
    this.instances(fixed, 'frame');
    this.instances(all, 'stand');
    for (const n in by) this.instances(by[n], n);
    this.instances(balls, 'ball');
    common(p.tex);
    gl.uniform1i(p.tex.u.uT, 0);
    for (const [n, t, kd] of [['board', 'sign', 1], ['crowd', 'crowd', 1], ['plate', 'field', 0], ['floor', 'floor', 2]]) {
      gl.uniform1f(p.tex.u.uKind, kd);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[t]);
      this.instances(fixed, n);
    }
    // the room behind, only where nothing else landed
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(p.bg.p);
    gl.bindVertexArray(this.empty);
    gl.uniform1f(p.bg.u.uAsp, this.W / this.H);
    gl.uniform1f(p.bg.u.uT, still ? 0 : this.t);
    gl.uniform4fv(p.bg.u.uBk, this.bk);
    gl.uniform3fv(p.bg.u.uBc, this.bc);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);
    // ink
    for (const f of figs) this.disc(f.x + 0.12, f.y - 0.05, 1.75, INK.black, 0.42 * (f.shade ?? 1), 1, 0.03);
    if (this.ink.n) {
      gl.useProgram(p.ink.p);
      gl.uniformMatrix4fv(p.ink.u.uVP, false, vp);
      gl.bindVertexArray(this.ink.v);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ink.b);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ink.a.subarray(0, this.ink.n * 10));
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES, 0, this.ink.n);
      gl.disable(gl.BLEND); gl.depthMask(true);
      this.ink.n = 0;
    }

    // resolve, blur the far and near ends, grade
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.f);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.full.f);
    gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.empty);
    gl.useProgram(p.blur.p);
    gl.uniform1i(p.blur.u.uT, 0);
    const pass = (from, to, dx, dy) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h);
      gl.bindTexture(gl.TEXTURE_2D, from.t); gl.uniform2f(p.blur.u.uD, dx, dy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass(this.full, this.h1, 1 / this.h1.w, 0); pass(this.h1, this.h2, 0, 1 / this.h1.h);
    pass(this.h2, this.h1, 1.9 / this.h1.w, 0); pass(this.h1, this.h2, 0, 1.9 / this.h1.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.W, this.H);
    gl.useProgram(p.post.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.h2.t); gl.uniform1i(p.post.u.uB, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.full.t); gl.uniform1i(p.post.u.uT, 0);
    const nearY = 1 - this.project(0, 0, -9)[1] / this.css[1], farY = 1 - this.project(0, 9, 53)[1] / this.css[1];
    gl.uniform2f(p.post.u.uF, nearY, farY);
    gl.uniform1f(p.post.u.uS, still ? 1 : this.t % 10);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

function shift(g, x, y, z) {
  // move the piece just added (it was built at the origin)
  const from = g.mark ?? 0;
  for (let i = g.v.length - 9; i >= 0; i -= 9) {
    if (g.v[i + 6] !== MAT.rim || g.v[i + 9 * 0] === undefined) break;
    if (g.moved && i < g.moved) break;
    g.v[i] += x; g.v[i + 1] += y; g.v[i + 2] += z;
  }
  g.moved = g.v.length;
}

// ---------------------------------------------------------------- printing
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const seeded = s => () => (s = s * 16807 % 2147483647) / 2147483647;

function paintField() {
  const K = 32, W = 60 * K, H = Math.round(66.5 * K), [c, g] = cv(W, H), R = seeded(11);
  const X = x => (x + 30) * K, Y = y => (52.5 - y) * K;
  g.fillStyle = '#1d6238'; g.fillRect(0, 0, W, H);
  for (let y = -15; y < 40; y += 5) { g.fillStyle = (y / 5 & 1) ? '#27754a' : '#1c6239'; g.fillRect(X(-26.65), Y(y + 5), 53.3 * K, 5 * K + 1); }
  // end zone
  g.fillStyle = '#c42a22'; g.fillRect(X(-26.65), Y(50), 53.3 * K, 10 * K);
  g.save(); g.beginPath(); g.rect(X(-26.65), Y(50), 53.3 * K, 10 * K); g.clip();
  g.strokeStyle = 'rgba(246,242,230,.16)'; g.lineWidth = 0.55 * K;
  for (let i = -60; i < 80; i += 2.2) { g.beginPath(); g.moveTo(X(i), Y(39)); g.lineTo(X(i + 12), Y(51)); g.stroke(); }
  g.restore();
  g.fillStyle = '#f6f2e6'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${7.4 * K}px ${FACE}`;
  g.save(); g.translate(X(0), Y(44.7)); const tw = g.measureText('WALK-ONS').width; g.scale(Math.min(1, 47 * K / tw), 1);
  g.fillStyle = '#7e1511'; g.fillText('WALK-ONS', 6, 8); g.fillStyle = '#f6f2e6'; g.fillText('WALK-ONS', 0, 0); g.restore();
  // lines
  g.strokeStyle = g.fillStyle = '#f3efe2';
  const line = (x0, y0, x1, y1, w) => { g.lineWidth = w * K; g.beginPath(); g.moveTo(X(x0), Y(y0)); g.lineTo(X(x1), Y(y1)); g.stroke(); };
  for (let y = -10; y <= 40; y += 5) line(-26.65, y, 26.65, y, y === 40 ? 0.34 : 0.17);
  for (let y = -13; y < 40; y++) for (const x of [-26, -6.2, 6.2, 26]) line(x - 0.35, y, x + 0.35, y, 0.1);
  g.lineWidth = 1.3 * K; g.strokeRect(X(-27.3), Y(50.65), 54.6 * K, 70 * K);
  // the pocket
  g.lineWidth = 0.14 * K; g.globalAlpha = 0.75; g.beginPath(); g.arc(X(0), Y(-6), 3.2 * K, 0, 7); g.stroke(); g.globalAlpha = 1;
  // yard numbers, facing the offense
  g.font = `${3.5 * K}px ${FACE}`;
  for (const [y, n] of [[30, '10'], [20, '20'], [10, '30'], [0, '40']]) for (const x of [-17.2, 17.2]) {
    const w = 1.75;
    g.fillText(n[0], X(x - w), Y(y)); g.fillText(n[1], X(x + w), Y(y));
  }
  // wear: pin scratches and rubbed ink
  for (let i = 0; i < 260; i++) {
    const x = R() * W, y = R() * H, a = R() * 6.28, l = 10 + R() * R() * 170;
    g.strokeStyle = `rgba(${R() < 0.6 ? '230,240,225' : '10,40,18'},${0.03 + R() * 0.09})`; g.lineWidth = 0.6 + R() * 1.3;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * .5 + R() * 20, y + Math.sin(a) * l * .5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // litho dots
  g.fillStyle = 'rgba(12,60,24,.16)';
  for (let y = 0; y < H; y += 9) for (let x = (y / 9 & 1) * 4.5; x < W; x += 9) g.fillRect(x, y, 2.4, 2.4);
  return c;
}

function paintCrowd() {
  const [c, g] = cv(2048, 340), R = seeded(23);
  g.fillStyle = '#2a4f8f'; g.fillRect(0, 0, 2048, 340);
  const coat = ['#c8322a', '#f0c23c', '#f3efe2', '#2f6fb3', '#e07b39', '#7a3b2e', '#3d8a4a', '#d9a7a0', '#1d2f55'], skin = ['#e8b48c', '#c98d63', '#8d5a3b', '#f0c7a4', '#6f452c'];
  for (let r = 0; r < 9; r++) {
    const y = 34 + r * 36, s = 0.82 + r * 0.05;
    g.fillStyle = r & 1 ? '#5c6f8e' : '#6b7e9c'; g.fillRect(0, y + 20, 2048, 18);
    for (let x = R() * 20; x < 2048; x += 21 + R() * 9) {
      if (R() < 0.05) continue;
      const j = R() * 6 - 3;
      g.fillStyle = coat[R() * coat.length | 0]; g.beginPath(); g.ellipse(x, y + 22 + j, 11 * s, 15 * s, 0, Math.PI, 0); g.fill(); g.fillRect(x - 11 * s, y + 21 + j, 22 * s, 13);
      g.fillStyle = skin[R() * skin.length | 0]; g.beginPath(); g.arc(x, y + j, 7.4 * s, 0, 7); g.fill();
      if (R() < 0.62) { g.fillStyle = coat[R() * coat.length | 0]; g.beginPath(); g.arc(x, y - 2 + j, 7.8 * s, Math.PI, 0); g.fill(); }
      if (R() < 0.05) { g.fillStyle = coat[R() * 3 | 0]; g.beginPath(); g.moveTo(x + 9, y - 28 + j); g.lineTo(x + 34, y - 20 + j); g.lineTo(x + 9, y - 13 + j); g.fill(); g.strokeStyle = '#3b2a1e'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 9, y - 28 + j); g.lineTo(x + 9, y + 14 + j); g.stroke(); }
    }
  }
  g.fillStyle = '#c42a22'; g.fillRect(0, 306, 2048, 34); g.fillStyle = '#f6f2e6'; g.fillRect(0, 302, 2048, 5);
  g.fillStyle = 'rgba(20,30,60,.13)';
  for (let y = 0; y < 340; y += 6) for (let x = (y / 6 & 1) * 3; x < 2048; x += 6) g.fillRect(x, y, 2, 2);
  return c;
}

function paintNumbers() {
  const [c, g] = cv(512, 512);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `92px ${FACE}`; g.lineJoin = 'round';
  NUMBERS.forEach((n, i) => {
    const x = (i % 4) * 128 + 64, y = (i >> 2) * 128 + 64, w = g.measureText(n).width;
    g.save(); g.translate(x, y); g.scale(Math.min(1, 112 / w), 1.12); g.fillStyle = '#fbf8ee'; g.fillText(n, 0, 6); g.restore();
  });
  return c;
}

function paintFloor() {
  const [c, g] = cv(1024, 1024), R = seeded(5);
  for (let p = 0; p < 8; p++) {
    const x = p * 128, l = 15 + R() * 7;
    g.fillStyle = `hsl(${20 + R() * 6} ${38 + R() * 8}% ${l}%)`; g.fillRect(x, 0, 128, 1024);
    for (let i = 0; i < 70; i++) {
      const a = x + R() * 128; g.strokeStyle = `rgba(${R() < .5 ? '20,8,4' : '120,72,40'},${.05 + R() * .13})`; g.lineWidth = .6 + R() * 2.4;
      g.beginPath(); g.moveTo(a, 0); g.bezierCurveTo(a + R() * 14 - 7, 340, a + R() * 14 - 7, 680, a, 1024); g.stroke();
    }
    g.fillStyle = 'rgba(8,3,1,.75)'; g.fillRect(x, 0, 2.5, 1024); g.fillRect(x, R() * 1024, 128, 3);
  }
  return c;
}

function paintSign(c, w) {
  const g = c.getContext('2d'), W = c.width, H = c.height;
  g.fillStyle = '#12305f'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#f6f2e6'; g.lineWidth = 8; g.strokeRect(14, 14, W - 28, H - 28);
  g.fillStyle = '#0a0d14'; g.fillRect(44, 44, W - 88, 206);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffd34d'; g.font = `168px ${FACE}`;
  const m = g.measureText(w.big).width; g.save(); g.translate(W / 2, 152); g.scale(Math.min(1, (W - 140) / m), 1); g.fillText(w.big, 0, 8); g.restore();
  g.fillStyle = '#f6f2e6'; g.font = `600 62px "Jost", "Futura", sans-serif`; g.fillText(w.small, W / 2, 306, W - 90);
}
