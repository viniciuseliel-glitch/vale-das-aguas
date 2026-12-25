// Modelos em microvoxel (prédios com voxels de 1 m), montados por código e unidos em malhas pequenas.
import * as THREE from 'three';
import { prng } from '../sim/mundo.js';

const JANELA = 1 << 24;
class Vox {
  constructor(w, h, d) { this.w = w; this.h = h; this.d = d; this.v = new Int32Array(w * h * d); }
  set(x, y, z, c) { x |= 0; y |= 0; z |= 0; if (x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d) this.v[(y * this.d + z) * this.w + x] = c === null ? 0 : c + 1; return this; }
  get(x, y, z) { return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d ? 0 : this.v[(y * this.d + z) * this.w + x]; }
  cx(x, y, z, w, h, d, c) { for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) for (let i = 0; i < w; i++) this.set(x + i, y + j, z + k, typeof c === 'function' ? c(x + i, y + j, z + k) : c); return this; }
  // junta faces iguais e devolve geometria centrada em xz, base em y=0
  geo(esc, ey = esc) {
    const P = [], N = [], C = [], E = [], I = [], dim = [this.w, this.h, this.d], cor = new THREE.Color();
    for (let ax = 0; ax < 3; ax++) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, mask = new Int32Array(dim[u] * dim[v]);
      for (const dir of [1, -1]) for (let s = 0; s < dim[ax]; s++) {
        const p = [0, 0, 0]; p[ax] = s;
        for (let b = 0; b < dim[v]; b++) for (let a = 0; a < dim[u]; a++) { p[u] = a; p[v] = b; const c = this.get(...p); p[ax] = s + dir; mask[b * dim[u] + a] = c && !this.get(...p) ? c : 0; p[ax] = s; }
        for (let b = 0; b < dim[v]; b++) for (let a = 0; a < dim[u];) {
          const c = mask[b * dim[u] + a]; if (!c) { a++; continue; }
          let w = 1; while (a + w < dim[u] && mask[b * dim[u] + a + w] === c) w++;
          let h = 1; fora: for (; b + h < dim[v]; h++) for (let k = 0; k < w; k++) if (mask[(b + h) * dim[u] + a + k] !== c) break fora;
          for (let y = 0; y < h; y++) for (let k = 0; k < w; k++) mask[(b + y) * dim[u] + a + k] = 0;
          const o = [0, 0, 0]; o[ax] = s + (dir > 0 ? 1 : 0); o[u] = a; o[v] = b;
          const q = [[0, 0], [w, 0], [w, h], [0, h]], n = [0, 0, 0]; n[ax] = dir; const i0 = P.length / 3; cor.setHex((c - 1) & 0xffffff);
          for (const [du, dv] of q) { const t = [...o]; t[u] += du; t[v] += dv; P.push((t[0] - this.w / 2) * esc, t[1] * ey, (t[2] - this.d / 2) * esc); N.push(...n); C.push(cor.r, cor.g, cor.b); E.push((c - 1) & JANELA ? 1 : 0); }
          if (dir > 0) I.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else I.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
          a += w;
        }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('emi', new THREE.Float32BufferAttribute(E, 1)); g.setIndex(I); return g;
  }
}

export function materialModelo(noite) { // luz da janela depende da energia que chega (atributo luz por instância)
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoite = noite;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float emi; attribute float luz; varying float vE; varying float vL; varying vec3 vQ; varying float vS;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vE=emi; vQ=position-normal*.05; vL=0.; vS=0.;
      #ifdef USE_INSTANCING
        vL=luz; vS=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.731);
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vE; varying float vL; varying vec3 vQ; varying float vS; uniform float uNoite;
      float hq(vec3 p){ p=fract(p*.3183+vec3(.1,.2,.3)+vS); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=.92+.16*hq(floor(vQ*4.));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.12,vE);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vE*.5;')
      .replace('#include <emissivemap_fragment>', `{ float r=hq(floor(vec3(vQ.x*2.,vQ.y*1.334,vQ.z*2.))+3.);
        totalEmissiveRadiance+=vE*step(1.-vL*.55,r)*uNoite*mix(vec3(1.,.62,.27),vec3(.85,.9,1.),step(.86,fract(r*7.)))*1.05; }`);
  };
  return m;
}

const REBOCO = [0xe9dfcb, 0xd9b48c, 0xc9d3cf, 0xe6c9a8, 0xdfe3e6, 0xc98f6b, 0xb9c4a7, 0xe8d58f];
const J = 0x31475a | JANELA, TELHA = 0x94563c, VERDE = 0x5d7f36, CIMENTO = 0xb8b4aa;
function casa(k) {
  const r = prng(k + 1), m = new Vox(12, 15, 12), p = REBOCO[k % 8], w = 7 + (k % 2), d = 6 + (k % 3), x = 2, z = 2;
  m.cx(0, 0, 0, 12, 1, 12, (a, b, c) => (r() < 0.12 ? 0x6f9040 : VERDE)).cx(5, 0, 8, 2, 1, 4, 0xa9a294);
  m.cx(x, 1, z, w, 5, d, p); m.cx(x, 1, z, w, 1, d, 0x8c8272);
  for (let a = x + 1; a < x + w - 1; a += 2) { m.cx(a, 3, z + d - 1, 1, 2, 1, J); m.cx(a, 3, z, 1, 2, 1, J); } for (let a = z + 1; a < z + d - 1; a += 2) { m.cx(x, 3, a, 1, 2, 1, J); m.cx(x + w - 1, 3, a, 1, 2, 1, J); }
  m.cx(5, 1, z + d - 1, 2, 4, 1, 0x5b3a24);
  for (let y = 0; y < Math.ceil(d / 2) + 1; y++) m.cx(x - 1, 6 + Math.floor(y * 0.75), z - 1 + y, w + 2, 1, Math.max(1, d + 2 - 2 * y), k % 5 === 4 ? 0x6c6f73 : TELHA);
  if (k % 3 === 0) m.cx(9, 0, 9, 3, 1, 3, 0x3fa9c9); if (k % 2) { m.cx(10, 1, 9, 1, 3, 1, 0x5a4030).cx(9, 4, 8, 3, 2, 3, 0x4c7a30); }
  if (k % 4 === 1) m.cx(x + 1, 8, z + 2, 2, 2, 2, 0x2f6fb0); // caixa d'água
  return m;
}
function sobrado(k) {
  const m = new Vox(12, 20, 12), p = REBOCO[(k * 3 + 1) % 8], an = 2 + (k % 3), H = 4 + an * 3;
  m.cx(0, 0, 0, 12, 1, 12, CIMENTO).cx(1, 1, 1, 10, H - 1, 10, p);
  m.cx(1, 1, 10, 10, 2, 1, (x) => (x % 3 === 1 ? 0x6b6257 : J)).cx(1, 3, 11, 10, 1, 1, [0xb8442f, 0x2f7d5b, 0x2e5c9a, 0xd09a2c][k % 4]);
  for (let n = 0; n < an; n++) { const y = 5 + n * 3; for (let a = 2; a < 10; a += 2) { for (const [x, z] of [[a, 1], [a, 10], [1, a], [10, a]]) m.set(x, y, z, J).set(x, y + 1, z, J); } if (k % 2) m.cx(1, y - 1, 1, 10, 1, 10, 0xf2ece0); }
  m.cx(1, H, 1, 10, 1, 10, (x, y, z) => (x === 1 || z === 1 || x === 10 || z === 10 ? p : 0x8f8b84)).cx(7, H, 3, 2, 2, 2, 0x2f6fb0).cx(3, H, 6, 3, 1, 2, 0xd0d0cc);
  return m;
}
function predio(k) {
  const an = 8 + (k % 4) * 2, H = 4 + an * 3, m = new Vox(12, H + 6, 12), p = [0xe4ddd0, 0xb87f60, 0xd3d8da, 0xcdb894, 0x9fa9ac, 0xe3cdb2][k % 6], q = [0x8a5a44, 0xf0ebe0, 0x5f6e78, 0x7c5f45, 0xe6e6e2, 0x8f4f3a][k % 6];
  m.cx(0, 0, 0, 12, 1, 12, CIMENTO).cx(1, 1, 1, 10, 3, 10, (x, y) => (y < 3 && x % 4 ? J : q)).cx(1, 4, 1, 10, H - 4, 10, p);
  for (let n = 0; n < an; n++) { const y = 4 + n * 3;
    for (let a = 2; a < 10; a++) { if (a % 3 === 1) continue; for (const [x, z] of [[a, 1], [a, 10], [1, a], [10, a]]) m.set(x, y + 1, z, J).set(x, y + 2, z, J); }
    if (k % 2) { m.cx(4, y, 11, 4, 1, 1, 0xf2efe8).cx(4, y + 1, 11, 4, 1, 1, 0x9fb7bf); } else m.cx(1, y, 1, 10, 1, 10, q); }
  for (const x of [1, 10]) for (const z of [1, 10]) m.cx(x, 1, z, 1, H, 1, q);
  m.cx(1, H, 1, 10, 1, 10, (x, y, z) => (x === 1 || z === 1 || x === 10 || z === 10 ? q : 0x86837c)).cx(4, H, 4, 4, 4, 4, p).cx(5, H + 4, 5, 2, 1, 2, 0x707070);
  return m;
}
function torre(k) {
  const an = 17 + (k % 4) * 3, H = 4 + an * 3, m = new Vox(12, H + 12, 12), v = [0x2c4d63, 0x3a5a58, 0x45526b, 0x5c4a3e][k % 4] | JANELA, q = [0xd9dde0, 0x39424a, 0xe9e2d4, 0x9aa3a8][(k >> 1) % 4];
  m.cx(0, 0, 0, 12, 1, 12, 0xc9c5bb).cx(0, 1, 0, 12, 4, 12, (x, y) => (y < 4 && x % 3 ? J : q));
  const rec = (y) => (y > H * 0.82 ? 3 : y > H * 0.55 && k % 2 ? 2 : 1);
  for (let y = 5; y < H; y++) { const r = rec(y), w = 12 - 2 * r; m.cx(r, y, r, w, 1, w, (x, yy, z) => ((y - 4) % 3 === 0 ? q : (k % 3 === 0 && (x + z) % 4 === 0) ? q : v)); }
  const r = 3; m.cx(r, H, r, 6, 1, 6, q).cx(4, H + 1, 4, 4, 2, 4, 0x8b9094); if (k % 3 === 0) m.cx(5, H + 3, 5, 1, 7, 1, 0xb9443a); if (k % 3 === 1) m.cx(3, H + 1, 3, 6, 1, 6, q);
  return m;
}
export const PREDIOS_GEO = () => [casa, sobrado, predio, torre].map((f) => Array.from({ length: 6 }, (_, k) => f(k).geo(0.5, f === casa ? 0.5 : 0.6)));

// árvores: voxel de 2 m
function arvore(t, k) {
  const r = prng(t * 50 + k + 9), m = new Vox(9, 14, 9), tr = 0x5c4632;
  if (t === 2) { // araucária: tronco alto e copa em taça
    m.cx(4, 0, 4, 1, 11, 1, 0x5a4636);
    for (const [y, a] of [[7, 2], [9, 3], [11, 4]]) for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) { const d = Math.hypot(x - 4, z - 4); if (d <= a && (d > a - 1.7 || y === 11) && r() < 0.86) m.set(x, y + (d > a - 1 ? 1 : 0), z, r() < 0.4 ? 0x35552f : 0x2a4727); }
    return m;
  }
  const alt = t === 1 ? 3 : 4, rx = t === 1 ? 3.6 : 2.9, ry = t === 1 ? 2.6 : 3.4, cor = t === 3 ? [0xe9b41f, 0xf4cb45] : t === 1 ? [0x56702f, 0x657f3b] : [0x3a5529, 0x486332];
  m.cx(4, 0, 4, 1, alt + 2, 1, tr);
  for (let y = 0; y < 14; y++) for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) { const d = Math.hypot((x - 4) / rx, (y - alt - ry) / ry, (z - 4) / rx); if (d < 0.8 || (d < 1.06 && r() < 0.6)) m.set(x, y, z, cor[(y >> 1) % 2]); }
  return m;
}
export const ARVORES_GEO = () => [0, 1, 2, 3].map((t) => arvore(t, 0).geo(0.56));

export function usina(tipo) {
  const m = new Vox(16, 16, 20), c = 0xc9c5ba, f = { kaplan: 0x2e6fa8, francis: 0xc6712b, pelton: 0x3c8a5a }[tipo];
  m.cx(0, 0, 0, 16, 2, 20, 0x9c988e).cx(1, 2, 1, 14, 9, 13, c).cx(1, 9, 1, 14, 1, 13, f);
  for (let x = 2; x < 14; x += 3) { m.cx(x, 4, 13, 2, 4, 1, J); m.cx(x, 4, 1, 2, 4, 1, J); } for (let z = 3; z < 13; z += 3) { m.cx(1, 4, z, 1, 4, 2, J); m.cx(14, 4, z, 1, 4, 2, J); }
  m.cx(1, 11, 1, 14, 1, 13, 0x8d8f90).cx(3, 12, 3, 3, 1, 3, 0x6d7072).cx(9, 12, 3, 3, 1, 3, 0x6d7072);
  for (const x of [2, 7, 12]) { m.cx(x, 2, 15, 3, 3, 3, 0x6f7a80).cx(x, 5, 15, 1, 3, 1, 0x7a4a30).cx(x + 2, 5, 15, 1, 3, 1, 0x7a4a30); }
  m.cx(0, 2, 19, 16, 1, 1, 0xd8b13a); return m.geo(0.25);
}
export const comportaFixa = () => { const m = new Vox(26, 36, 14); for (const x of [0, 23]) m.cx(x, 0, 0, 3, 30, 14, 0xbdb9ae); m.cx(0, 30, 3, 26, 2, 8, 0xa9a59b).cx(0, 32, 3, 26, 1, 1, 0xd8b13a).cx(0, 32, 10, 26, 1, 1, 0xd8b13a).cx(9, 32, 5, 8, 3, 4, 0x5c6870); return m.geo(0.25); };
export const comportaPainel = () => { const m = new Vox(20, 20, 2); m.cx(0, 0, 0, 20, 20, 1, 0xb5382a); for (let y = 1; y < 20; y += 4) m.cx(0, y, 1, 20, 1, 1, 0x8c2a20); for (let x = 1; x < 20; x += 6) m.cx(x, 0, 1, 1, 20, 1, 0x8c2a20); return m.geo(0.25); };
export const torreLinha = () => {
  const m = new Vox(17, 30, 5), c = 0xaeb4b8;
  for (let y = 0; y < 28; y++) { const a = y < 12 ? Math.round(2 - y / 6) : 0; for (const s of [-1, 1]) for (const q of [-1, 1]) m.set(8 + s * (a || 0.6), y, 2 + q * Math.min(2, a || 0.6), c); if (y % 4 === 0) m.cx(8 - a, y, 2, 2 * a + 1, 1, 1, c); }
  for (const [y, l] of [[18, 7], [23, 5]]) { m.cx(8 - l, y, 2, 2 * l + 1, 1, 1, c); m.set(8 - l, y - 1, 2, 0x4a6b6f).set(8 + l, y - 1, 2, 0x4a6b6f); } m.cx(8, 27, 2, 1, 3, 1, c);
  return m.geo(0.34);
};
export const eolicaTorre = () => { const m = new Vox(10, 48, 14); m.cx(2, 0, 4, 6, 1, 6, 0xb8b4aa); for (let y = 1; y < 45; y++) { const w = y < 22 ? 4 : 2, o = w === 4 ? 3 : 4; m.cx(o, y, 7 - w / 2, w, 1, w, 0xe9ecee); } m.cx(3, 44, 3, 4, 3, 9, 0xf4f6f7).cx(4, 45, 12, 2, 2, 1, 0xd8dcde); return m.geo(0.25); };
export const eolicaPas = () => { const s = []; for (let k = 0; k < 3; k++) { const g = new THREE.BoxGeometry(0.42, 5.6, 0.14); g.translate(0, 2.9, 0); g.rotateZ((k * Math.PI * 2) / 3); s.push(g); } return s; };
export const solar = () => { const m = new Vox(28, 7, 28); m.cx(0, 0, 0, 28, 1, 28, 0x8a8a5a); for (let z = 1; z < 26; z += 6) { for (let k = 0; k < 4; k++) m.cx(1, 2 + (k >> 1) + 1, z + 3 - k, 26, 1, 1, (x) => (x % 5 === 0 ? 0xaab4bc : 0x16294d)); for (let x = 2; x < 27; x += 6) m.cx(x, 1, z + 1, 1, 2, 1, 0x9aa0a4); } return m.geo(0.25); };
export const guindaste = () => { const m = new Vox(50, 64, 5), c = 0xe2a91c; for (let y = 0; y < 60; y++) { m.set(12, y, 1, c).set(14, y, 1, c).set(12, y, 3, c).set(14, y, 3, c); if (y % 3 === 0) m.cx(12, y, 1, 3, 1, 3, c); } m.cx(0, 56, 2, 50, 1, 1, c).cx(0, 53, 1, 5, 3, 3, 0x77736a).cx(12, 53, 1, 3, 3, 3, 0xd8dde0); for (let x = 4; x < 50; x += 3) m.set(x, 57, 2, c); m.cx(40, 34, 2, 1, 22, 1, 0x333333).cx(39, 31, 1, 3, 3, 3, 0xb8b4aa); return m.geo(0.25); };
