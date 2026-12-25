import { NX, idx } from '../js/sim/mundo.js';
// acha margens que fecham o vale perto de z com `altura` acima do leito, pelo menor custo
export function melhorBarragem(j, z, altura, mat) {
  let m = null; z = Math.round(z);
  for (let dz = -8; dz <= 8; dz += 2) {
    const Z = z + dz, rx = Math.round(j.mundo.rioX(Z)), crista = Math.round(j.h[idx(rx, Z)]) + altura;
    let a = rx, b = rx; while (a > 2 && j.h[idx(a, Z)] < crista) a--; while (b < NX - 3 && j.h[idx(b, Z)] < crista) b++;
    const p = j.planejarBarragem({ x: a, z: Z }, { x: b, z: Z }, crista, mat);
    if (!m || (m.erro && !p.erro) || (!p.erro && p.custo < m.custo)) m = p;
  }
  return m;
}
export function melhorPonto(j, b) { // t do ponto mais fundo
  let r = 0, h = 999; for (let t = 2; t < b.L - 2; t++) { const p = j.ponto(b, t, 0), y = j.mundo.base[idx(p.x, p.z)]; if (y < h) { h = y; r = t; } }
  return Math.round(r + 2);
}
export function vertedouro(j, b) {
  const c = melhorPonto(j, b); let r;
  for (let d = 6; d < 40; d++) for (const s of [d, -d]) {
    const t = c + s; if (t < 1 || t > b.L - 1) continue;
    const q = j.ponto(b, t, 0); r = j.planejarComporta(q.x, q.z);
    if (!r.erro) { j.construirComporta(r); return r; }
  }
  return r || { erro: 'sem lugar' };
}
