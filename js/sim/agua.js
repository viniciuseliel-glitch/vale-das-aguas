// Água rasa em grade (equações de águas rasas simplificadas): gravidade, atrito e IMPULSO (advecção),
// então a corrente faz jato, contorna obstáculos e bate na margem. A água é conservada: só entra pela
// nascente e só sai pela borda de baixo. Blocos soltos criam teto: a passagem vira duto e trabalha sob pressão.
import { NX, NZ, idx } from './mundo.js';

export const DT = 0.1;
const SUB = 2, G = 6, ATRITO = 0.3, HD_MAX = 8, V_MAX = 6.5, N = NX * NZ;
export const SEM_TETO = 1e6;

export class Agua {
  constructor(solido) {
    this.s = solido;                 // altura do chão (compartilhada com o jogo)
    this.w = new Float32Array(N);    // profundidade
    this.fx = new Float32Array(N);   // fluxo para x+1
    this.fz = new Float32Array(N);   // fluxo para z+1
    this.k = new Float32Array(N); this.ax = new Float32Array(N); this.az = new Float32Array(N);
    this.vx = new Float32Array(N); this.vz = new Float32Array(N);   // velocidade no centro da célula
    this.teto = new Float32Array(N).fill(SEM_TETO);                 // base do bloco solto mais baixo
    this.tampa = new Float32Array(N);                               // topo da pilha de blocos soltos
    this.lo = new Int16Array(NZ); this.hi = new Int16Array(NZ);
    this.vazao = 40; this.fontes = []; this.saiu = 0; this.entrou = 0;
  }
  definirFonte(mundo) {
    const cx = mundo.rioX(0), w = mundo.larguraRio(0) - 0.5; this.fontes = [];
    for (let x = Math.ceil(cx - w); x <= cx + w; x++) this.fontes.push(idx(x, 0), idx(x, 1));
  }
  passo() {
    const add = this.vazao * DT / this.fontes.length;
    for (const i of this.fontes) this.w[i] += add;
    this.entrou += this.vazao * DT;
    for (let q = 0; q < SUB; q++) this.sub(DT / SUB);
  }
  faixas() { // só calcula onde há água (com 1 célula de folga)
    const { w, lo, hi } = this, a = this.la ||= new Int16Array(NZ), b = this.hb ||= new Int16Array(NZ);
    for (let z = 0; z < NZ; z++) { let p = NX, u = -1; const o = z * NX; for (let x = 0; x < NX; x++) if (w[o + x] > 0) { p = x; break; } if (p < NX) for (let x = NX - 1; x >= 0; x--) if (w[o + x] > 0) { u = x; break; } a[z] = p; b[z] = u; }
    for (let z = 0; z < NZ; z++) { let p = a[z], u = b[z]; if (z) { p = Math.min(p, a[z - 1]); u = Math.max(u, b[z - 1]); } if (z < NZ - 1) { p = Math.min(p, a[z + 1]); u = Math.max(u, b[z + 1]); } lo[z] = Math.max(0, p - 1); hi[z] = Math.min(NX - 1, u + 1); }
  }
  sub(dt) {
    const { s, w, fx, fz, k, ax, az, vx, vz, lo, hi } = this; this.faixas();
    for (let z = 0; z < NZ; z++) for (let x = lo[z], i = z * NX + x; x <= hi[z]; x++, i++) {
      ax[i] = fx[i]; az[i] = fz[i]; const d = w[i];
      if (d < 0.05) { vx[i] = vz[i] = 0; continue; }
      const q = 0.5 / (d < 0.3 ? 0.3 : d); let u = (fx[i] + (x ? fx[i - 1] : 0)) * q, v = (fz[i] + (z ? fz[i - NX] : 0)) * q;
      vx[i] = u > V_MAX ? V_MAX : u < -V_MAX ? -V_MAX : u; vz[i] = v > V_MAX ? V_MAX : v < -V_MAX ? -V_MAX : v;
    }
    // 1) fluxo em cada divisa: impulso + gravidade + atrito
    for (let z = 0; z < NZ; z++) for (let x = lo[z], i = z * NX + x; x <= hi[z]; x++, i++) {
      if (x < NX - 1) { let f = ax[i]; if (f !== 0 && w[i] > 0.3 && w[i + 1] > 0.3 && x > 0 && z > 0 && z < NZ - 1) f = this.levar(ax, i, dt, i + 1); fx[i] = this.divisa(f, i, i + 1, dt); }
      if (z < NZ - 1) { let f = az[i]; if (f !== 0 && w[i] > 0.3 && w[i + NX] > 0.3 && x > 0 && x < NX - 1 && z > 0) f = this.levar(az, i, dt, i + NX); fz[i] = this.divisa(f, i, i + NX, dt); }
      else fz[i] = w[i] > 0.02 ? Math.min(w[i] * 3, fz[i] * 0.95 + w[i] * 0.2) : 0; // borda aberta
    }
    // 2) ninguém dá mais água do que tem
    for (let z = 0; z < NZ; z++) for (let x = lo[z], i = z * NX + x; x <= hi[z]; x++, i++) {
      let out = 0; if (fx[i] > 0) out += fx[i]; if (fz[i] > 0) out += fz[i];
      if (x > lo[z] && fx[i - 1] < 0) out -= fx[i - 1]; if (z && x >= lo[z - 1] && x <= hi[z - 1] && fz[i - NX] < 0) out -= fz[i - NX];
      out *= dt; k[i] = out > w[i] ? w[i] / out : 1;
    }
    // 3) move
    for (let z = 0; z < NZ; z++) for (let x = lo[z], i = z * NX + x; x <= hi[z]; x++, i++) {
      let f = fx[i];
      if (f !== 0 && x < NX - 1) { f *= f > 0 ? k[i] : x < hi[z] ? k[i + 1] : 0; fx[i] = f; w[i] -= f * dt; w[i + 1] += f * dt; }
      f = fz[i];
      if (f !== 0) {
        if (z < NZ - 1) { f *= f > 0 ? k[i] : x >= lo[z + 1] && x <= hi[z + 1] ? k[i + NX] : 0; fz[i] = f; w[i] -= f * dt; w[i + NX] += f * dt; }
        else { f *= k[i]; fz[i] = f; w[i] -= f * dt; this.saiu += f * dt; }
      }
    }
    for (let z = 0; z < NZ; z++) for (let x = lo[z], i = z * NX + x; x <= hi[z]; x++, i++) if (w[i] < 1e-7) w[i] = 0;
  }
  levar(a, i, dt, j) { // a corrente carrega o próprio impulso (diferença contra o fluxo: estável)
    const { vx, vz } = this, u = (vx[i] + vx[j]) * 0.5, v = (vz[i] + vz[j]) * 0.5;
    return a[i] - dt * 0.9 * (u * (u > 0 ? a[i] - a[i - 1] : a[i + 1] - a[i]) + v * (v > 0 ? a[i] - a[i - NX] : a[i + NX] - a[i]));
  }
  divisa(f, i, j, dt) {
    const { s, w, teto, tampa } = this, wi = w[i], wj = w[j]; if (wi <= 0 && wj <= 0) return 0;
    const si = s[i], sj = s[j], Hi = si + wi, Hj = sj + wj, chao = si > sj ? si : sj, H = Hi > Hj ? Hi : Hj;
    let hd = H - chao; if (hd <= 0.001) return 0;
    const te = teto[i] < teto[j] ? teto[i] : teto[j];
    if (H > te) { hd = Math.max(0, te - chao) + Math.max(0, H - Math.max(tampa[i], tampa[j], chao)); if (hd <= 0.001) return 0; }
    const h = hd < HD_MAX ? hd : HD_MAX;
    f = (f + dt * G * h * (Hi - Hj)) / (1 + dt * ATRITO / h);
    if (f > 0) { if (sj >= Hi) return 0; const m = Math.min(hd, Hi - chao) * V_MAX; return f > m ? m : f; }
    if (si >= Hj) return 0; const m = Math.min(hd, Hj - chao) * V_MAX; return -f > m ? -m : f;
  }
  total() { let t = 0; for (let i = 0; i < N; i++) t += this.w[i]; return t; }
}
