// Malha voxel do terreno e das barragens, com texturas geradas por código (cor + relevo).
import * as THREE from 'three';
import { NX, NZ, idx, hash2, T } from '../sim/mundo.js';
import { CHUNK } from '../sim/jogo.js';

const L = { GRAMA_LADO: 7, CONCRETO: 8, ROCHA_SOLTA: 9, TERRA_COMP: 10, TRONCO: 11, TRONCO_TOPO: 12, TABUA: 13, TIJOLO: 14, VIDRO: 15, LAMPADA: 16, N: 17 };
const TAM = 32; // 2 blocos de 16 × 16 pixels
// bloco -> [lado, topo]
export const CAMADA_BLOCO = [null, [T.TERRA, T.TERRA], [T.ROCHA, T.ROCHA], [L.CONCRETO, L.CONCRETO], [L.TRONCO, L.TRONCO_TOPO], [L.TABUA, L.TABUA], [L.TIJOLO, L.TIJOLO], [L.VIDRO, L.VIDRO], [T.AREIA, T.AREIA], [L.LAMPADA, L.LAMPADA], null, [L.GRAMA_LADO, T.GRAMA]];
const VIDRO = 7;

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
  const r = (x, y, k) => hash2(x, y, k), tons = (cores, x, y, k, q = 1) => cores[Math.min(cores.length - 1, Math.floor(r(Math.floor(x / q), Math.floor(y / q), k) * cores.length))];
  const mancha = (x, y, k, p = 4) => fb(x / TAM, y / TAM, p, k, 2);
  const soma = (c, v) => c.map((q) => q + v);
  const grama = (base, k) => (u, v, x, y) => [soma(tons(base, x, y, k), (mancha(x, y, k + 1) - 0.5) * 34), r(x, y, k) * 0.7];
  const VERDE = [[92, 128, 56], [104, 142, 62], [84, 118, 50], [112, 150, 70], [97, 133, 58]], TERRA = [[121, 85, 58], [134, 96, 67], [108, 75, 51], [143, 106, 76], [116, 80, 54]];
  const gt = grama(VERDE, 11), tt = (u, v, x, y) => { const p = r(x >> 1, y >> 1, 57) > 0.93; return [p ? [142, 134, 122] : soma(tons(TERRA, x, y, 51), (mancha(x, y, 52) - 0.5) * 24), p ? 0.9 : r(x, y, 51) * 0.6]; };
  pinta(T.GRAMA, gt); pinta(T.TERRA, tt);
  pinta(T.SECO, grama([[158, 148, 86], [170, 160, 98], [146, 136, 76], [136, 138, 72]], 31));
  pinta(T.ROCHA, (u, v, x, y) => { const m = fb(u, v * 1.6, 5, 71, 3), f = Math.abs(fb(u, v, 4, 76, 2) - 0.5) < 0.035; return [soma([124, 122, 120], (Math.floor(m * 7) / 7 - 0.5) * 78 + (r(x, y, 73) - 0.5) * 14 - (f ? 34 : 0)), f ? 0 : 0.35 + m * 0.6]; });
  pinta(T.AREIA, (u, v, x, y) => [soma(tons([[214, 200, 156], [222, 209, 168], [204, 189, 144]], x, y, 91), (mancha(x, y, 92) - 0.5) * 20), r(x, y, 91) * 0.3]);
  pinta(T.ASFALTO, (u, v, x, y) => [soma([66, 67, 70], (r(x, y, 111) - 0.5) * 20), r(x, y, 111) * 0.3]);
  pinta(T.CALCADA, (u, v, x, y) => { const j = x % 8 === 0 || y % 8 === 0; return [soma([172, 169, 162], (r(x >> 3, y >> 3, 121) - 0.5) * 22 + (r(x, y, 122) - 0.5) * 10 - (j ? 42 : 0)), j ? 0 : 0.6]; });
  pinta(L.GRAMA_LADO, (u, v, x, y) => (y % 16 > 11 - Math.floor(r(x, 3, 131) * 3) ? gt(u, v, x, y) : tt(u, v, x, y)));
  pinta(L.CONCRETO, (u, v, x, y) => { const j = x % 16 === 0 || y % 16 === 0, f = (x % 16 === 4 || x % 16 === 12) && (y % 16 === 4 || y % 16 === 12); return [soma([178, 177, 172], (mancha(x, y, 141) - 0.5) * 30 + (r(x, y, 142) - 0.5) * 9 - (j ? 26 : 0) - (f ? 40 : 0)), j || f ? 0.1 : 0.6]; });
  pinta(L.ROCHA_SOLTA, (u, v, x, y) => { const [, e, id] = celula(u, v, 8, 151), j = e < 0.16; return [soma([128, 124, 118], (id - 0.5) * 52 + (r(x, y, 152) - 0.5) * 12 - (j ? 58 : 0)), j ? 0 : 0.8]; });
  pinta(L.TERRA_COMP, (u, v, x, y) => [soma(tons([[150, 112, 78], [160, 121, 86], [141, 104, 72]], x, y, 161), (y % 16 === 0 ? -24 : 0) + (mancha(x, y, 162) - 0.5) * 20), y % 16 === 0 ? 0 : 0.5]);
  pinta(L.TRONCO, (u, v, x, y) => { const c = r(x, 1, 171) * 0.7 + r(x, y >> 2, 172) * 0.3; return [mix([74, 54, 34], [122, 92, 58], c), c]; });
  pinta(L.TRONCO_TOPO, (u, v, x, y) => { const d = Math.max(Math.abs((x % 16) - 7.5), Math.abs((y % 16) - 7.5)), a = Math.floor(d) % 2; return [d > 7 ? [92, 68, 42] : a ? [176, 140, 88] : [154, 118, 72], a * 0.4]; });
  pinta(L.TABUA, (u, v, x, y) => { const l = y >> 2, j = y % 4 === 0 || (x + (l % 2) * 8) % 16 === 0; return [soma([178, 140, 88], (r(x >> 2, y, 181) - 0.5) * 24 + (r(l, l >> 2, 182) - 0.5) * 18 - (j ? 52 : 0)), j ? 0 : 0.6]; });
  pinta(L.TIJOLO, (u, v, x, y) => { const l = y >> 2, X = (x + (l % 2) * 4) % 32, j = y % 4 === 0 || X % 8 === 0; return [j ? [188, 178, 164] : soma([164, 82, 62], (r(X >> 3, l, 191) - 0.5) * 36 + (r(x, y, 192) - 0.5) * 12), j ? 0.1 : 0.8]; });
  pinta(L.VIDRO, (u, v, x, y) => { const X = x % 16, Y = y % 16, b = X === 0 || Y === 0 || X === 15 || Y === 15, br = (X + Y === 9 && X > 2 && X < 7) || (X + Y === 12 && X > 3 && X < 7); return [b ? [196, 224, 230] : [235, 248, 250], b || br ? 0.8 : 0]; });
  pinta(L.LAMPADA, (u, v, x, y) => { const X = x % 16, Y = y % 16, b = X < 2 || Y < 2 || X > 13 || Y > 13; return [b ? [112, 84, 48] : soma([255, 214, 128], (r(x >> 1, y >> 1, 201) - 0.5) * 40), b ? 0.7 : 0.4]; });
  const t = new THREE.DataArrayTexture(dados, TAM, TAM, L.N);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; t.userData = { dados }; return t;
}

export function icone(tex, camada) { // miniatura 16 × 16 para a barra de blocos
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'), im = g.createImageData(16, 16), d = tex.userData.dados;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const k = (camada * TAM * TAM + (15 - y) * TAM + x) * 4, o = (y * 16 + x) * 4; im.data.set([d[k], d[k + 1], d[k + 2], camada === L.VIDRO && d[k + 3] < 20 ? 70 : 255], o); }
  g.putImageData(im, 0, 0); return c.toDataURL();
}

export function materialVoxel(tex, noite) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTex = { value: tex }; s.uniforms.uNoite = noite;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float camada; attribute float oclu; varying float vCam; varying float vOc; varying vec3 vP; varying vec3 vNo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCam=camada; vOc=oclu; vP=position; vNo=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2DArray uTex; uniform float uNoite; varying float vCam; varying float vOc; varying vec3 vP; varying vec3 vNo;
      float hh(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
      vec2 uvVox(){ vec3 a=abs(vNo); return a.y>.5? vP.xz : a.x>.5? vP.zy : vP.xy; }`)
      .replace('#include <map_fragment>', `
      vec2 uvV=uvVox(); float cam=floor(vCam+.5);
      vec4 tx=texture(uTex, vec3(uvV*.5, cam)); if(abs(cam-15.)<.5 && tx.a<.1) discard;
      vec3 cel=floor(vP-vNo*.5); float hv=hh(cel);
      float dist=length(vViewPosition);
      vec2 b2=min(fract(uvV),1.-fract(uvV)); float fw=max(fwidth(uvV.x),fwidth(uvV.y));
      float borda=smoothstep(0.,.045+fw,min(b2.x,b2.y)); borda=mix(1.,borda,clamp(1.-fw*5.,0.,1.));
      vec3 cor=tx.rgb*(.88+.24*hv);
      cor=mix(cor,cor*vec3(1.05,.98,.86),step(.7,hv)*.5);
      diffuseColor.rgb*=cor*mix(.84,1.,borda)*vOc;`)
      .replace('#include <emissivemap_fragment>', 'if(abs(floor(vCam+.5)-16.)<.5) totalEmissiveRadiance+=vec3(1.,.72,.34)*tx.rgb*(.25+uNoite*2.2);')
      .replace('#include <normal_fragment_maps>', `
      { float e=1./${TAM}.; float h0=tx.a, hx=texture(uTex,vec3(uvV*.5+vec2(e,0.),cam)).a, hy=texture(uTex,vec3(uvV*.5+vec2(0.,e),cam)).a;
        float f=.7*clamp(1.-dist/130.,0.,1.); vec2 g=vec2(hx-h0,hy-h0)*f; vec3 a=abs(vNo);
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
    const opaco = (X, y, Z) => { if (X < 0 || Z < 0 || X >= NX || Z >= NZ) return y < this.alt(X, Z); const i = idx(X, Z), t = j.vox.get(i)?.get(y); return t ? t !== VIDRO : y < this.alt(X, Z); };
    const lado = (x, z, y, dx, dz, cam, o) => {
      const Y = y + 1, v = dx === 1 ? [[x + 1, y, z + 1], [x + 1, y, z], [x + 1, Y, z], [x + 1, Y, z + 1]] : dx === -1 ? [[x, y, z], [x, y, z + 1], [x, Y, z + 1], [x, Y, z]]
        : dz === 1 ? [[x, y, z + 1], [x + 1, y, z + 1], [x + 1, Y, z + 1], [x, Y, z + 1]] : [[x + 1, y, z], [x, y, z], [x, Y, z], [x + 1, Y, z]];
      quad(v, [dx, 0, dz], cam, o);
    };
    const topo = (x, y, z, cam, o) => quad([[x, y, z], [x, y, z + 1], [x + 1, y, z + 1], [x + 1, y, z]], [0, 1, 0], cam, o);
    const baixo = (x, y, z, cam) => quad([[x, y, z + 1], [x, y, z], [x + 1, y, z], [x + 1, y, z + 1]], [0, -1, 0], cam, [0.6, 0.6, 0.6, 0.6]);
    for (let z = cz; z < cz + CHUNK; z++) for (let x = cx; x < cx + CHUNK; x++) {
      const i = idx(x, z), h = this.alt(x, z), base = j.mundo.base[i], m = j.mat[i], vx = j.vox.get(i), vt = vx?.get(h - 1);
      const sup = vt ? CAMADA_BLOCO[vt][1] : m && h > base ? camadaMat[m] : m === 3 ? L.CONCRETO : h < base ? (base - h > 3 ? T.ROCHA : T.TERRA) : j.sup[i];
      const al = (a, b) => (opaco(x + a, h, z + b) ? 1 : 0), n = al(0, -1), s = al(0, 1), l = al(1, 0), o = al(-1, 0);
      const ao = (a, b, c) => [1, 0.8, 0.64, 0.5][a && b ? 3 : a + b + c];
      topo(x, h, z, sup, [ao(n, o, al(-1, -1)), ao(s, o, al(-1, 1)), ao(s, l, al(1, 1)), ao(n, l, al(1, -1))]);
      for (const [dx, dz] of LADOS) {
        const X = x + dx, Z = z + dz, hv = this.alt(X, Z), vv = X >= 0 && Z >= 0 && X < NX && Z < NZ ? j.vox.get(idx(X, Z)) : null; let y0 = Math.max(0, hv);
        if (vv) for (const [y, t] of vv) if (t === VIDRO && y < y0) y0 = y;
        for (let y = y0; y < h; y++) {
          const t = vx?.get(y); if (vv ? opaco(X, y, Z) || (t === VIDRO && vv.get(y) === VIDRO) : y < hv) continue;
          const cam = t ? CAMADA_BLOCO[t][0] : m && y >= base ? camadaMat[m] : m === 3 ? L.CONCRETO : y === h - 1 && h === base && sup === T.GRAMA ? L.GRAMA_LADO : base - y > 3 || j.sup[i] === T.ROCHA ? T.ROCHA : T.TERRA;
          const f = y === hv ? 0.6 : y === hv + 1 ? 0.86 : 1, g = y === hv ? 0.86 : 1; lado(x, z, y, dx, dz, cam, [f, f, g, g]);
        }
      }
      if (vx) for (const [y, t] of vx) {
        const c = CAMADA_BLOCO[t], solto = y >= h, vid = t === VIDRO;
        if (solto) {
          if (!opaco(x, y + 1, z) && !(vid && vx.get(y + 1) === VIDRO)) topo(x, y + 1, z, c[1], [1, 1, 1, 1]);
          if (!opaco(x, y - 1, z) && !(vid && vx.get(y - 1) === VIDRO)) baixo(x, y, z, c[1]);
          for (const [dx, dz] of LADOS) if (!opaco(x + dx, y, z + dz) && !(vid && j.vox.get(idx(x + dx, z + dz))?.get(y) === VIDRO)) lado(x, z, y, dx, dz, c[0], [0.86, 0.86, 1, 1]);
        } else if (vid) { // o que fica encostado no vidro aparece através dele
          const q = j.tipoEm(i, y - 1), p = j.tipoEm(i, y + 1); if (q && q !== VIDRO) topo(x, y, z, CAMADA_BLOCO[q][1], [1, 1, 1, 1]); if (p && p !== VIDRO && y + 1 < h) baixo(x, y + 1, z, CAMADA_BLOCO[p][1]);
        }
      }
    }
    let me = this.pedacos.get(ch);
    if (!me) { me = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); me.castShadow = me.receiveShadow = true; this.pedacos.set(ch, me); this.grupo.add(me); }
    me.geometry.dispose(); me.geometry = geo(P, NO, C, O, I); me.updateMatrixWorld();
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
