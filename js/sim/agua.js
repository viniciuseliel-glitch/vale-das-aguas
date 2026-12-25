// Água rasa em grade: cada célula tem profundidade, cada divisa tem um fluxo com inércia e atrito.
// A água é conservada: só entra pela nascente e só sai pela borda de baixo do mapa.
import { NX, NZ, idx } from './mundo.js';

export const DT = 0.1;
const G = 6, ATRITO = 0.34, HD_MAX = 4, V_MAX = 5.5;

export class Agua {
  constructor(solido) {
    const n = NX * NZ;
    this.s = solido;                 // altura do chão (Float32Array, compartilhada com o jogo)
    this.w = new Float32Array(n);    // profundidade
    this.fx = new Float32Array(n);   // fluxo para x+1
    this.fz = new Float32Array(n);   // fluxo para z+1
    this.k = new Float32Array(n);
    this.vazao = 40; this.fontes = [];
    this.saiu = 0; this.entrou = 0;
  }
  definirFonte(mundo) {
    const cx = mundo.rioX(0), w = mundo.larguraRio(0) - 0.5;
    this.fontes = [];
    for (let x = Math.ceil(cx - w); x <= cx + w; x++) this.fontes.push(idx(x, 0), idx(x, 1));
  }
  passo() {
    const { s, w, fx, fz, k } = this, n = NX * NZ;
    const add = this.vazao * DT / this.fontes.length;
    for (const i of this.fontes) w[i] += add;
    this.entrou += this.vazao * DT;
    // 1) fluxo em cada divisa
    for (let z = 0; z < NZ; z++) {
      for (let x = 0, i = z * NX; x < NX; x++, i++) {
        const wi = w[i], Hi = s[i] + wi;
        if (x < NX - 1) fx[i] = this.divisa(fx[i], Hi, wi, s[i], s[i + 1] + w[i + 1], w[i + 1], s[i + 1]);
        if (z < NZ - 1) fz[i] = this.divisa(fz[i], Hi, wi, s[i], s[i + NX] + w[i + NX], w[i + NX], s[i + NX]);
        else fz[i] = wi > 0.02 ? Math.min(wi * 3, fz[i] * 0.9 + wi * 0.4) : 0; // borda aberta
      }
    }
    // 2) ninguém dá mais água do que tem
    for (let i = 0; i < n; i++) {
      const x = i % NX;
      let out = 0;
      if (fx[i] > 0) out += fx[i];
      if (fz[i] > 0) out += fz[i];
      if (x > 0 && fx[i - 1] < 0) out -= fx[i - 1];
      if (i >= NX && fz[i - NX] < 0) out -= fz[i - NX];
      out *= DT;
      k[i] = out > w[i] ? w[i] / out : 1;
    }
    // 3) move
    for (let i = 0; i < n; i++) {
      const x = i % NX;
      let f = fx[i];
      if (f !== 0 && x < NX - 1) { f *= f > 0 ? k[i] : k[i + 1]; fx[i] = f; w[i] -= f * DT; w[i + 1] += f * DT; }
      f = fz[i];
      if (f !== 0) {
        if (i + NX < n) { f *= f > 0 ? k[i] : k[i + NX]; fz[i] = f; w[i] -= f * DT; w[i + NX] += f * DT; }
        else { f *= k[i]; fz[i] = f; w[i] -= f * DT; this.saiu += f * DT; }
      }
    }
    for (let i = 0; i < n; i++) if (w[i] < 0) w[i] = 0;
  }
  divisa(f, Hi, wi, si, Hj, wj, sj) {
    if (wi <= 0 && wj <= 0) return 0;
    const hd = Math.max(Hi, Hj) - Math.max(si, sj); // lâmina que passa pela divisa
    if (hd <= 0.001) return 0;
    const h = Math.min(hd, HD_MAX);
    f = (f + DT * G * h * (Hi - Hj)) / (1 + DT * ATRITO / h);
    if (f > 0) { if (sj >= Hi) return 0; const m = (Hi - Math.max(si, sj)) * V_MAX; return f > m ? m : f; }
    if (si >= Hj) return 0;
    const m = (Hj - Math.max(si, sj)) * V_MAX;
    return -f > m ? -m : f;
  }
  total() { let t = 0; for (let i = 0; i < this.w.length; i++) t += this.w[i]; return t; }
}
