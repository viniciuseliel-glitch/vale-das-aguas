// Malha voxel do terreno e das barragens, com texturas geradas por código (cor + relevo).
import * as THREE from 'three';
import { NX, NZ, idx, hash2, T } from '../sim/mundo.js';
import { CHUNK } from '../sim/jogo.js';

const L = { GRAMA_LADO: 7, CONCRETO: 8, ROCHA_SOLTA: 9, TERRA_COMP: 10, N: 11 };
const TAM = 128;

// ruído que se repete na borda da textura
function rt(x, y, p, s) {
  const x0 = Math.floor(x), y0 = Math.floor(y), f = (t) => t * t * (3 - 2 * t), u = f(x - x0), v = f(y - y0), m = (a) => ((a % p) + p) % p;
  const a = hash2(m(x0), m(y0), s), b = hash2(m(x0 + 1), m(y0), s), c = hash2(m(x0), m(y0 + 1), s), d = hash2(m(x0 + 1), m(y0 + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fb = (x, y, p, s, o = 4) => { let r = 0, a = 0.5, q = 0; for (let i = 0; i < o; i++) { r += a * rt(x * p, y * p, p, s + i); q += a; p *= 2; a *= 0.55; } return r / q; };
function celula(x, y, p, s) { // Worley: distância às pedras
  const X = x * p, Y = y * p, x0 = Math.floor(X), y0 = Math.floor(Y); let a = 9, b = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = x0 + i, cy = y0 + j, mx = ((cx % p) + p) % p, my = ((cy % p) + p) % p;
    const d = Math.hypot(cx + 0.15 + hash2(mx, my, s) * 0.7 - X, cy + 0.15 + hash2(mx, my, s + 1) * 0.7 - Y);
    if (d < a) { b = a; a = d; id = hash2(mx, my, s + 2); } else if (d < b) b = d;
  }
  return [a, b - a, id];
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export function texturas(aniso) {
  const dados = new Uint8Array(TAM * TAM * 4 * L.N);
  const pinta = (camada, fn) => {
    for (let y = 0; y < TAM; y++) for (let x = 0; x < TAM; x++) {
      const [c, h] = fn(x / TAM, y / TAM, x, y), k = (camada * TAM * TAM + y * TAM + x) * 4;
      for (let q = 0; q < 3; q++) dados[k + q] = Math.max(0, Math.min(255, c[q])); dados[k + 3] = Math.max(0, Math.min(255, h * 255));
    }
  };
  const grama = (a, b, s) => (u, v, x, y) => {
    const g = fb(u, v, 6, s), f = fb(u, v, 32, s + 9, 2), lam = hash2(x, y >> 1, s);
    return [mix(a, b, g * 0.75 + f * 0.35).map((q) => q * (0.8 + lam * 0.34)), f * 0.6 + lam * 0.4];
  };
  const terra = (a, b, s, faixa = 0) => (u, v, x, y) => {
    const g = fb(u, v, 5, s), [d, e, id] = celula(u, v, 14, s + 4), pedra = id > 0.78 && d < 0.32;
    let c = mix(a, b, g).map((q) => q * (0.86 + hash2(x, y, s) * 0.2)); if (pedra) c = mix(c, [142, 128, 112], 0.6);
    if (faixa) c = c.map((q) => q * (0.96 + 0.04 * Math.sin(v * Math.PI * 2 * faixa)));
    return [c, g * 0.6 + (pedra ? 0.35 : 0)];
  };
  pinta(T.GRAMA, grama([70, 86, 42], [122, 134, 72], 11));
  pinta(T.SECO, grama([108, 106, 58], [156, 145, 90], 31));
  pinta(T.TERRA, terra([98, 66, 42], [138, 96, 62], 51));
  pinta(T.ROCHA, (u, v, x, y) => {
    const g = fb(u, v * 2, 4, 71, 5), r = Math.abs(fb(u + g * 0.1, v, 6, 75, 4) - 0.5) * 2, racha = Math.min(1, r * 9);
    return [mix([92, 88, 84], [158, 150, 140], g).map((q) => q * (0.62 + 0.38 * racha) * (0.93 + hash2(x, y, 7) * 0.12)), g * 0.7 + racha * 0.3];
  });
  pinta(T.AREIA, (u, v, x, y) => { const g = fb(u, v, 5, 91), [d, , id] = celula(u, v, 18, 95), p = id > 0.6 && d < 0.36; return [mix([166, 146, 112], [202, 184, 148], g).map((q) => q * (0.88 + hash2(x, y, 9) * 0.18) * (p ? 0.72 : 1)), g * 0.4 + (p ? 0.5 : 0)]; });
  pinta(T.ASFALTO, (u, v, x, y) => { const g = fb(u, v, 8, 111); const c = 58 + g * 26 + hash2(x, y, 5) * 16; return [[c, c, c * 1.03], g * 0.3 + hash2(x, y, 5) * 0.25]; });
  pinta(T.CALCADA, (u, v, x, y) => { const j = x % 32 < 1 || y % 32 < 1, g = fb(u, v, 8, 121), c = (150 + g * 34 + hash2(x, y, 6) * 10) * (j ? 0.7 : 1); return [[c, c * 0.98, c * 0.94], j ? 0 : 0.6]; });
  const gt = grama([70, 86, 42], [120, 132, 70], 11), tt = terra([98, 66, 42], [138, 96, 62], 51);
  pinta(L.GRAMA_LADO, (u, v, x, y) => { const m = (v * 2) % 1; return m > 0.76 - fb(u, 0.5, 16, 131, 2) * 0.32 ? gt(u, v, x, y) : tt(u, v, x, y); });
  pinta(L.CONCRETO, (u, v, x, y) => {
    const g = fb(u, v, 4, 141, 5), esc = fb(u * 1, v * 0.12, 16, 145, 3), forma = y % 32 < 1 || x % 64 < 1, furo = Math.hypot((x % 32) - 16, (y % 32) - 16) < 1.6;
    const c = (152 + g * 42 - esc * 26 + hash2(x, y, 8) * 9) * (forma ? 0.78 : 1) * (furo ? 0.6 : 1); return [[c, c * 0.985, c * 0.95], (forma || furo ? 0.1 : 0.6) + g * 0.15];
  });
  pinta(L.ROCHA_SOLTA, (u, v, x, y) => { const [d, e, id] = celula(u, v, 9, 151), b = Math.min(1, e * 3.4), g = fb(u, v, 16, 155, 3); return [mix([112, 104, 96], [170, 160, 146], id).map((q) => q * (0.3 + 0.7 * b) * (0.8 + g * 0.35)), b * (0.9 - d * 0.5)]; });
  pinta(L.TERRA_COMP, terra([128, 94, 64], [160, 122, 86], 161, 4));
  const t = new THREE.DataArrayTexture(dados, TAM, TAM, L.N);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

export function materialVoxel(tex) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTex = { value: tex };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float camada; attribute float oclu; varying float vCam; varying float vOc; varying vec3 vP; varying vec3 vNo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCam=camada; vOc=oclu; vP=position; vNo=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2DArray uTex; varying float vCam; varying float vOc; varying vec3 vP; varying vec3 vNo;
      float hh(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
      vec2 uvVox(){ vec3 a=abs(vNo); return a.y>.5? vP.xz : a.x>.5? vP.zy : vP.xy; }`)
      .replace('#include <map_fragment>', `
      vec2 uvV=uvVox(); float cam=floor(vCam+.5);
      vec4 tx=texture(uTex, vec3(uvV*.5, cam));
      vec3 cel=floor(vP-vNo*.5); float hv=hh(cel);
      float dist=length(vViewPosition);
      vec2 b2=min(fract(uvV),1.-fract(uvV)); float fw=max(fwidth(uvV.x),fwidth(uvV.y));
      float borda=smoothstep(0.,.045+fw,min(b2.x,b2.y)); borda=mix(1.,borda,clamp(1.-fw*5.,0.,1.));
      vec3 cor=tx.rgb*(.88+.24*hv);
      cor=mix(cor,cor*vec3(1.05,.98,.86),step(.7,hv)*.5);
      diffuseColor.rgb*=cor*mix(.72,1.,borda)*vOc;`)
      .replace('#include <normal_fragment_maps>', `
      { float e=1./${TAM}.; float h0=tx.a, hx=texture(uTex,vec3(uvV*.5+vec2(e,0.),cam)).a, hy=texture(uTex,vec3(uvV*.5+vec2(0.,e),cam)).a;
        float f=1.1*clamp(1.-dist/130.,0.,1.); vec2 g=vec2(hx-h0,hy-h0)*f; vec3 a=abs(vNo);
        vec3 pert= a.y>.5? vec3(-g.x,0.,-g.y) : a.x>.5? vec3(0.,-g.y,-g.x) : vec3(-g.x,-g.y,0.);
        normal=normalize(normal+(viewMatrix*vec4(pert,0.)).xyz); }`);
  };
  return m;
}

const camadaMat = [0, L.TERRA_COMP, L.ROCHA_SOLTA, L.CONCRETO, L.TERRA_COMP];
const LADOS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class Terreno {
  constructor(jogo, cena, material) {
    this.j = jogo; this.mat = material; this.grupo = new THREE.Group(); cena.add(this.grupo);
    this.pedacos = new Map(); this.soleiras = new Map();
    for (let c = 0; c < NZ / CHUNK; c++) for (let a = 0; a < NX / CHUNK; a++) this.malhar(c * 100 + a);
    this.jogoLimpo(); this.horizonte();
  }
  jogoLimpo() { this.j.sujos.clear(); }
  atualizar(max = 10) { let n = 0; for (const k of this.j.sujos) { this.j.sujos.delete(k); this.malhar(k); if (++n >= max) break; } }
  alt(x, z) {
    if (x < 0 || z < 0 || x >= NX || z >= NZ) return Math.round(this.j.mundo.alturaF(x, z)) - 5;
    const i = idx(x, z), s = this.soleiras.get(i); return s !== undefined ? s : Math.floor(this.j.h[i] + 0.001);
  }
  malhar(ch) {
    const cx = (ch % 100) * CHUNK, cz = Math.floor(ch / 100) * CHUNK, j = this.j;
    const P = [], NO = [], C = [], O = [], I = [];
    const quad = (v, n, cam, o) => {
      const b = P.length / 3; for (let k = 0; k < 4; k++) { P.push(v[k][0], v[k][1], v[k][2]); NO.push(n[0], n[1], n[2]); C.push(cam); O.push(o[k]); }
      if (o[0] + o[2] > o[1] + o[3]) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b + 1, b + 2, b + 3, b + 1, b + 3, b);
    };
    for (let z = cz; z < cz + CHUNK; z++) for (let x = cx; x < cx + CHUNK; x++) {
      const i = idx(x, z), h = this.alt(x, z), base = j.mundo.base[i], m = j.mat[i];
      const sup = m && h > base ? camadaMat[m] : m === 3 ? L.CONCRETO : h < base ? (base - h > 3 ? T.ROCHA : T.TERRA) : j.sup[i];
      const al = (a, b) => (this.alt(x + a, z + b) > h ? 1 : 0);
      const n = al(0, -1), s = al(0, 1), l = al(1, 0), o = al(-1, 0);
      const ao = (a, b, c) => [1, 0.8, 0.64, 0.5][a && b ? 3 : a + b + c];
      quad([[x, h, z], [x, h, z + 1], [x + 1, h, z + 1], [x + 1, h, z]], [0, 1, 0], sup,
        [ao(n, o, al(-1, -1)), ao(s, o, al(-1, 1)), ao(s, l, al(1, 1)), ao(n, l, al(1, -1))]);
      for (const [dx, dz] of LADOS) {
        const hv = this.alt(x + dx, z + dz); if (hv >= h) continue;
        for (let y = Math.max(0, hv); y < h; y++) {
          const cam = m && y >= base ? camadaMat[m] : m === 3 ? L.CONCRETO : y === h - 1 && h === base && (sup === T.GRAMA) ? L.GRAMA_LADO : base - y > 3 || sup === T.ROCHA ? T.ROCHA : T.TERRA;
          const f = y === hv ? 0.6 : y === hv + 1 ? 0.86 : 1, g = y === hv ? 0.86 : 1, Y = y + 1;
          const v = dx === 1 ? [[x + 1, y, z + 1], [x + 1, y, z], [x + 1, Y, z], [x + 1, Y, z + 1]] : dx === -1 ? [[x, y, z], [x, y, z + 1], [x, Y, z + 1], [x, Y, z]]
            : dz === 1 ? [[x, y, z + 1], [x + 1, y, z + 1], [x + 1, Y, z + 1], [x, Y, z + 1]] : [[x + 1, y, z], [x, y, z], [x, Y, z], [x + 1, Y, z]];
          quad(v, [dx, 0, dz], cam, [f, f, g, g]);
        }
      }
    }
    let me = this.pedacos.get(ch);
    if (!me) { me = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); me.castShadow = me.receiveShadow = true; this.pedacos.set(ch, me); this.grupo.add(me); }
    me.geometry.dispose(); me.geometry = geo(P, NO, C, O, I);
  }
  // montanhas fora do mapa, em blocos maiores
  horizonte() {
    const P = [], NO = [], C = [], O = [], I = [], w = this.j.mundo, S = 4, mem = new Map();
    const alt = (x, z) => { const k = x * 4096 + z; let v = mem.get(k); if (v === undefined) { v = Math.round(w.alturaF(x + 2, z + 2) + Math.max(0, Math.hypot(x - NX / 2, z - NZ / 2) - 170) * 0.09); mem.set(k, v); } return v; };
    const no = (x, z) => x >= 0 && z >= 0 && x < NX && z < NZ;
    const quad = (v, n, c, o) => { const b = P.length / 3; for (const q of v) { P.push(...q); NO.push(...n); C.push(c); O.push(o); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    this.arvoresLonge = [];
    for (let z = -220; z < NZ + 220; z += S) for (let x = -240; x < NX + 240; x += S) {
      if (no(x, z)) continue;
      const h = alt(x, z), viz = LADOS.map(([a, b]) => (no(x + a * S, z + b * S) ? h - 6 : alt(x + a * S, z + b * S)));
      const inc = Math.max(...viz.map((v) => Math.abs(v - h))), t = inc > 8 ? T.ROCHA : hash2(x, z, 2) < 0.18 ? T.SECO : T.GRAMA;
      quad([[x, h, z], [x, h, z + S], [x + S, h, z + S], [x + S, h, z]], [0, 1, 0], t, 1);
      LADOS.forEach(([dx, dz], k) => {
        const y = viz[k]; if (y >= h) return; const X = x + S, Z = z + S;
        quad(dx === 1 ? [[X, y, Z], [X, y, z], [X, h, z], [X, h, Z]] : dx === -1 ? [[x, y, z], [x, y, Z], [x, h, Z], [x, h, z]] : dz === 1 ? [[x, y, Z], [X, y, Z], [X, h, Z], [x, h, Z]] : [[X, y, z], [x, y, z], [x, h, z], [X, h, z]], [dx, 0, dz], h - y > 5 ? T.ROCHA : T.TERRA, 0.9);
      });
      const perto = x > -70 && x < NX + 70 && z > -70 && z < NZ + 70;
      if (t !== T.ROCHA && Math.abs(x + 2 - w.rioX(z + 2)) > w.larguraRio(z) + 5 && hash2(x, z, 8) < (perto ? 0.42 : 0.12)) this.arvoresLonge.push({ x: x + 1 + Math.floor(hash2(x, z, 5) * 2), z: z + 1 + Math.floor(hash2(x, z, 6) * 2), y: h, t: hash2(x, z, 7) < 0.5 ? 0 : 1, rot: Math.floor(hash2(x, z, 4) * 4), esc: 0.9 + hash2(x, z, 3) * 0.7 });
    }
    const m = new THREE.Mesh(geo(P, NO, C, O, I), this.mat); m.receiveShadow = true; this.grupo.add(m);
  }
}
function geo(P, NO, C, O, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NO, 3));
  g.setAttribute('camada', new THREE.Float32BufferAttribute(C, 1)); g.setAttribute('oclu', new THREE.Float32BufferAttribute(O, 1)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
