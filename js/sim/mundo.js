// Gera o vale: rio, duas gargantas (bons lugares para barrar), bacias e terraços das cidades.
export const NX = 160, NZ = 224;
export const idx = (x, z) => z * NX + x;

export function prng(s) {
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash2(x, z, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function ruido(x, z, s) {
  const x0 = Math.floor(x), z0 = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - x0), v = f(z - z0);
  const a = hash2(x0, z0, s), b = hash2(x0 + 1, z0, s), c = hash2(x0, z0 + 1, s), d = hash2(x0 + 1, z0 + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, z, s, o = 4) => { let r = 0, a = 0.5; for (let i = 0; i < o; i++) { r += a * ruido(x, z, s + i); x *= 2.03; z *= 2.03; a *= 0.5; } return r; };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const sino = (z, c, l) => Math.exp(-((z - c) ** 2) / (2 * l * l));

// Topos: tipo da camada de cima
export const LOTE = 6, PASSO_LOTE = 8;
export const T = { GRAMA: 0, TERRA: 1, ROCHA: 2, AREIA: 3, ASFALTO: 4, CALCADA: 5, SECO: 6 };

export class Mundo {
  constructor(semente = 7) {
    this.semente = semente;
    const r = prng(semente * 7919 + 13);
    this.fa = r() * 6.28; this.fb = r() * 6.28;
    this.g1 = 70 + (r() * 6 - 3); this.g2 = 142 + (r() * 6 - 3); // gargantas
    const lado = r() < 0.5 ? -1 : 1;
    const naBorda = (z, l, d) => ({ x: Math.round(this.rioX(z) + l * d), z });
    const dentro = (c) => { c.x = Math.max(22, Math.min(NX - 23, c.x)); return c; };
    this.sitios = [
      { nome: 'Porto Sereno', ...dentro(naBorda(188, lado, 30)), y: 5, r: 23 },
      { nome: 'Pedra Alta', ...dentro(naBorda(108, -lado, 34)), y: 11, r: 18.5 },
      { nome: 'Alto da Serra', ...dentro(naBorda(36, lado, 44)), y: 25, r: 18.5 },
    ];
    for (const s of this.sitios) s.y = Math.round(this.leito(s.z) + s.y);
    const n = NX * NZ;
    this.base = new Uint8Array(n);   // altura natural
    this.topo = new Uint8Array(n);   // tipo da superfície natural
    this.arvores = [];
    for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) this.base[idx(x, z)] = this.altura(x, z);
    for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) this.topo[idx(x, z)] = this.tipo(x, z);
    this.plantar();
  }
  rioX(z) { return NX / 2 + 13 * Math.sin(z * 0.03 + this.fa) + 5 * Math.sin(z * 0.075 + this.fb); }
  leito(z) { return 25 - z * 0.075; }
  larguraRio(z) { return 4.2 + 1.2 * Math.sin(z * 0.09 + this.fb); }
  // altura contínua em qualquer ponto, também fora do mapa (usada no horizonte)
  alturaF(x, z) {
    const s = this.semente, rx = this.rioX(z), d = Math.abs(x - rx + (fbm(x * 0.06, z * 0.06, s + 40, 3) - 0.44) * 9);
    const leito = this.leito(z), w = this.larguraRio(z);
    const gar = Math.max(sino(z, this.g1, 9), sino(z, this.g2, 9));
    const varzea = 7 + (1 - gar) * (17 + 9 * sm(150, 185, z) + 7 * (fbm(z * 0.05, 3.3, s + 9, 2) - 0.4));
    let h = leito + 2.6 * sm(w - 1, w + 2.5, d) + 2.4 * sm(w + 2, w + varzea, d);
    const alto = 21 + 22 * fbm(x * 0.022, z * 0.022, s + 5, 4) + gar * 8 + Math.max(0, -z) * 0.05;
    h += alto * sm(varzea * 0.75, varzea + 25 - gar * 10, d);
    h += (fbm(x * 0.11, z * 0.11, s + 21, 3) - 0.44) * 7 * sm(w + 1, w + 12, d);
    h += Math.max(0, d - 60) * 0.12;
    if (d < w - 1) h -= 0.6 * (1 - d / w);
    return h;
  }
  altura(x, z) {
    let h = this.alturaF(x, z);
    for (const c of this.sitios) {
      const d = Math.hypot(x - c.x, z - c.z), t = 1 - sm(c.r + 3.5, c.r + 13, d);
      const longeRio = sm(this.larguraRio(z) + 2, this.larguraRio(z) + 8, Math.abs(x - this.rioX(z)));
      h += (c.y - h) * t * longeRio;
    }
    return Math.max(2, Math.min(96, Math.round(h)));
  }
  tipo(x, z) {
    const b = this.base, h = b[idx(x, z)], g = (a, c) => b[idx(Math.max(0, Math.min(NX - 1, a)), Math.max(0, Math.min(NZ - 1, c)))];
    const inc = Math.max(Math.abs(g(x + 1, z) - g(x - 1, z)), Math.abs(g(x, z + 1) - g(x, z - 1)));
    const d = Math.abs(x - this.rioX(z));
    if (d < this.larguraRio(z) + 1.5 && h <= this.leito(z) + 2) return hash2(x, z, 3) < 0.3 ? T.ROCHA : T.AREIA;
    if (inc >= 5 || (inc >= 4 && hash2(x, z, 4) < 0.5)) return T.ROCHA;
    if (fbm(x * 0.09, z * 0.09, this.semente + 77, 3) > 0.56) return T.SECO;
    return T.GRAMA;
  }
  plantar() {
    const r = prng(this.semente * 31 + 5);
    for (let z = 1; z < NZ - 1; z += 1) for (let x = 1; x < NX - 1; x += 1) {
      const i = idx(x, z), t = this.topo[i];
      const dens = fbm(x * 0.05, z * 0.05, this.semente + 60, 3);
      const p = r(), q = r(), rot = r(), esc = r();
      if (t !== T.GRAMA && t !== T.SECO) continue;
      if (this.sitios.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 1)) continue;
      if (Math.abs(x - this.rioX(z)) < this.larguraRio(z) + 2) continue;
      if (p < Math.max(0.012, (dens - 0.4) * 0.75)) {
        const alt = this.base[i] - this.leito(z);
        this.arvores.push({ i, x, z, t: alt > 24 && q < 0.6 ? 2 : q < 0.018 ? 3 : q < 0.5 ? 0 : 1, rot: Math.floor(rot * 4), esc: 0.75 + esc * 0.6 });
      }
    }
  }
}
