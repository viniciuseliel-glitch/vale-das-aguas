// Personagens em blocos (jogadores e operários), partículas em cubinhos e troncos que boiam.
import * as THREE from 'three';
import { NX, NZ, idx } from '../sim/mundo.js';
import { CAMADA_BLOCO } from './terreno.js';

export const CORES = [0xe8872e, 0x2f8fd0, 0x4aa84e, 0xc8433c, 0x8a5cc4, 0xd8b52c, 0x2aa79b, 0xd8679a];
const caixa = (w, h, d, cor, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.85 })); m.position.set(x, y, z); m.castShadow = true; return m; };

function boneco(cor) { // 1,8 de altura, frente para -z
  const g = new THREE.Group(), PELE = 0xc98d63, junta = (x, y, ...p) => { const j = new THREE.Group(); j.position.set(x, y, 0); j.add(...p); g.add(j); return j; };
  const corpo = junta(0, 0.72, caixa(0.5, 0.66, 0.27, cor, 0, 0.33), caixa(0.52, 0.09, 0.29, 0xf3ecc0, 0, 0.36), caixa(0.1, 0.62, 0.285, 0xf3ecc0, -0.15, 0.34), caixa(0.1, 0.62, 0.285, 0xf3ecc0, 0.15, 0.34));
  const cab = junta(0, 1.38, caixa(0.44, 0.42, 0.44, PELE, 0, 0.21), caixa(0.5, 0.17, 0.5, 0xf5c21b, 0, 0.42), caixa(0.52, 0.05, 0.64, 0xf5c21b, 0, 0.335, -0.05), caixa(0.08, 0.08, 0.02, 0x2a1c14, -0.1, 0.2, -0.225), caixa(0.08, 0.08, 0.02, 0x2a1c14, 0.1, 0.2, -0.225));
  const br = (s) => junta(s * 0.35, 1.34, caixa(0.19, 0.4, 0.22, cor, 0, -0.18), caixa(0.18, 0.26, 0.2, PELE, 0, -0.5)), pe = (s) => junta(s * 0.13, 0.72, caixa(0.23, 0.56, 0.25, 0x34486b, 0, -0.28), caixa(0.24, 0.17, 0.3, 0x3d2a1c, 0, -0.635, -0.02));
  const b = { g, corpo, cab, bd: br(1), be: br(-1), pd: pe(1), pe: pe(-1), fase: 0, gesto: 0, tG: 9, mao: new THREE.Group() }; b.mao.position.set(0, -0.62, -0.16); b.bd.add(b.mao); return b;
}
const picareta = () => { const g = new THREE.Group(); g.add(caixa(0.06, 0.06, 0.8, 0x7a5230, 0, 0, -0.25), caixa(0.06, 0.55, 0.08, 0xa9b4bb, 0, 0, -0.62)); return g; };

export class Bonecos {
  constructor(cena) {
    this.c = cena; this.m = new Map(); this.p = []; this.troncos = []; this.mortas = null;
    this.im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 700); this.im.frustumCulled = false; this.im.setColorAt(0, new THREE.Color()); cena.c.add(this.im);
    this.it = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 2.6), new THREE.MeshStandardMaterial({ color: 0x6b4d30, roughness: 0.95 }), 70); this.it.frustumCulled = false; this.it.castShadow = true; cena.c.add(this.it);
    this.alvo = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), new THREE.LineBasicMaterial({ color: 0x101010 })); this.alvo.visible = false; cena.c.add(this.alvo);
    this.racha = new THREE.Mesh(new THREE.BoxGeometry(1.015, 1.015, 1.015), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false })); this.racha.visible = false; cena.c.add(this.racha);
    this.maoFP = new THREE.Group(); this.maoFP.scale.setScalar(0.62); this.maoFP.position.set(0.42, -0.36, -0.7); cena.cam.add(this.maoFP); this.maoFP.visible = false; this.tFP = 9; this.cub = new Map();
  }
  item(t) { // o que aparece na mão
    if (!CAMADA_BLOCO[t]) return t === 10 ? caixa(0.3, 0.32, 0.3, 0x9aa6ad) : picareta();
    if (!this.cub.has(t)) { const l = CAMADA_BLOCO[t][0], g = new THREE.BoxGeometry(1, 1, 1), n = g.attributes.position.count; g.translate(0.5, 0.5, 0.5); g.setAttribute('camada', new THREE.Float32BufferAttribute(new Array(n).fill(l), 1)); g.setAttribute('oclu', new THREE.Float32BufferAttribute(new Array(n).fill(1), 1)); this.cub.set(t, g); }
    const m = new THREE.Mesh(this.cub.get(t), this.c.matT), g = new THREE.Group(); m.scale.setScalar(0.32); m.position.set(-0.16, -0.16, -0.16); g.add(m); return g;
  }
  explodir(x, y, z, cor, n = 12, f = 2.4, tam = 0.16) { for (let k = 0; k < n && this.p.length < 690; k++) this.p.push({ x: x + Math.random(), y: y + Math.random(), z: z + Math.random(), vx: (Math.random() - 0.5) * f, vy: Math.random() * f * 1.2, vz: (Math.random() - 0.5) * f, t: 0.5 + Math.random() * 0.5, s: tam * (0.6 + Math.random() * 0.8), cor }); }
  arremessar(de, x, y, z, cor) { if (this.p.length > 640) return; const T = 0.55; this.p.push({ x: de.x, y: de.y + 1.3, z: de.z, vx: (x - de.x) / T, vy: (y - de.y - 1.3) / T + 0.5 * 14 * T, vz: (z - de.z) / T, t: T, s: 0.42, cor, reto: 1 }); }
  um(id, cor) { let b = this.m.get(id); if (!b) { b = boneco(cor); this.m.set(id, b); this.c.c.add(b.g); } b.vivo = true; return b; }
  animar(b, dt, vel, pitch) {
    b.fase += dt * Math.min(vel, 8) * 1.9; b.amp = (b.amp || 0) + ((vel > 0.3 ? Math.min(1, 0.35 + vel * 0.1) : 0) - (b.amp || 0)) * Math.min(1, dt * 10); const s = Math.sin(b.fase) * b.amp; b.tG += dt;
    b.pd.rotation.x = s; b.pe.rotation.x = -s; b.be.rotation.x = s * 0.9; const g = b.tG < 0.28 ? Math.sin(b.tG / 0.28 * Math.PI) : 0; b.bd.rotation.x = -s * 0.8 + 0.35 + g * 1.5; b.bd.rotation.z = -g * 0.25; b.cab.rotation.x = pitch * 0.8;
  }
  quadro(dt, simulou) {
    const j = this.c.j, eu = this.c.pe; for (const b of this.m.values()) b.vivo = false;
    for (const [id, p] of Object.entries(j.jogadores)) {
      const b = this.um('j' + id, CORES[p.cor % 8]), souEu = id === this.meuId, o = b.o ||= { x: p.x, y: p.y, z: p.z }, k = souEu ? 1 : 1 - Math.exp(-dt * 12);
      if (Math.hypot(p.x - o.x, p.z - o.z) > 12) Object.assign(o, { x: p.x, y: p.y, z: p.z }); const ax = o.x, az = o.z; o.x += (p.x - o.x) * k; o.y += (p.y - o.y) * k; o.z += (p.z - o.z) * k;
      b.g.position.set(o.x, o.y, o.z); let d = p.ry - b.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); b.g.rotation.y += d * k; const vel = souEu ? p.anda : Math.hypot(o.x - ax, o.z - az) / Math.max(dt, 0.001);
      if (b.gesto !== p.gesto) { b.gesto = p.gesto; b.tG = 0; if (souEu) this.tFP = 0; } if (b.item !== p.item) { b.item = p.item; b.mao.clear(); b.mao.add(this.item(p.item)); if (souEu) { this.maoFP.clear(); const q = this.item(p.item); q.rotation.set(0.15, 0.5, 0); this.maoFP.add(q); } }
      this.animar(b, dt, vel, p.rx); b.g.visible = !(souEu && eu && eu.primeira);
    }
    this.operarios(dt); for (const [k, b] of this.m) if (!b.vivo) { this.c.c.remove(b.g); this.m.delete(k); }
    this.tFP += dt; const f = this.tFP < 0.25 ? Math.sin(this.tFP / 0.25 * Math.PI) : 0; this.maoFP.visible = !!(eu && eu.primeira); this.maoFP.position.set(0.42 - f * 0.14, -0.36 + f * 0.1 + Math.sin((eu?.passo || 0) * 2) * 0.012, -0.7 - f * 0.22); this.maoFP.rotation.x = -f * 0.9;
    this.borrifos(dt); this.boiar(dt, simulou); this.particulas(dt);
  }
  operarios(dt) { // a obra anda pela mão da turma: operários e jogadores por perto jogam os blocos no lugar
    const j = this.c.j; for (const b of j.barragens) {
      if (!b.obra) continue; const n = 4; for (let k = 0; k < n; k++) {
        const o = this.um('o' + b.id + '_' + k, 0xd9692a), t = b.L * (k + 0.5) / n + Math.sin(performance.now() / 2600 + k * 2) * b.L * 0.09, p = j.ponto(b, t, 0); const x = p.x + 0.5, z = p.z + 0.5, y = j.topoDe(idx(Math.max(0, Math.min(NX - 1, p.x)), Math.max(0, Math.min(NZ - 1, p.z)))), q = o.g.position;
        if (!o.pos) { o.pos = 1; q.set(x, y, z); } const ax = q.x, az = q.z, f = 1 - Math.exp(-dt * 4); q.x += (x - q.x) * f; q.z += (z - q.z) * f; q.y += (y - q.y) * (1 - Math.exp(-dt * 9)); o.g.rotation.y = Math.atan2(-b.px, -b.pz) + Math.sin(performance.now() / 1900 + k) * 1.2; if (o.tG > 0.5 + k * 0.07) o.tG = 0; this.animar(o, dt, Math.hypot(q.x - ax, q.z - az) / Math.max(dt, 0.001), 0.3);
      }
      this.tA = (this.tA || 0) - dt; if (b.ult != null && this.tA < 0) { this.tA = 0.07; const i = b.ult % (NX * NZ), y = Math.floor(b.ult / (NX * NZ)), cor = [0, 0xa07a54, 0x8a857c, 0xb4b3ad][{ terra: 1, rocha: 2, concreto: 3 }[b.material]], x = i % NX + 0.5, z = ((i / NX) | 0) + 0.5; const gente = Object.values(j.jogadores).filter((p) => Math.hypot(p.x - x, p.z - z) < 26); const de = gente.length && Math.random() < 0.6 ? gente[Math.floor(Math.random() * gente.length)] : this.m.get('o' + b.id + '_' + Math.floor(Math.random() * 4))?.g.position; if (de) this.arremessar(de, x, y, z, cor); for (const p of gente) { const m = [...Object.entries(j.jogadores)].find((e) => e[1] === p); const bo = this.m.get('j' + m[0]); if (bo && bo.tG > 0.4) { bo.tG = 0; if (m[0] === this.meuId) this.tFP = 0; } } }
    }
  }
  borrifos(dt) { const l = this.c.agua?.pontos; if (!l?.length) return; const t = this.c.ctrl.target; for (let k = 0; k < 4; k++) { const [x, y, z, d] = l[Math.floor(Math.random() * l.length)]; if (Math.hypot(x - t.x, z - t.z) < 90 && this.p.length < 520) this.p.push({ x: x + Math.random() - 0.5, y, z: z + Math.random() - 0.5, vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * Math.min(5, d * 0.7), vz: (Math.random() - 0.5) * 3, t: 0.5 + Math.random() * 0.4, s: 0.12 + Math.random() * 0.14, cor: 0xe6f4fa }); } }
  particulas(dt) {
    const m = new THREE.Matrix4(), c = new THREE.Color(); let n = 0; this.p = this.p.filter((p) => (p.t -= dt) > 0);
    for (const p of this.p) { p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const s = p.reto ? p.s : p.s * Math.min(1, p.t * 3); m.makeRotationY(p.t * 5).scale(new THREE.Vector3(s, s, s)).setPosition(p.x, p.y, p.z); this.im.setMatrixAt(n, m); this.im.setColorAt(n++, c.setHex(p.cor)); }
    this.im.count = n; this.im.instanceMatrix.needsUpdate = true; if (this.im.instanceColor) this.im.instanceColor.needsUpdate = true;
  }
  boiar(dt) { // árvores afogadas viram toras levadas pela correnteza
    const j = this.c.j, A = j.agua; if (this.jv !== j) { this.jv = j; this.mortas = j.morta.slice(); this.troncos = []; this.vA = j.versaoArvores; }
    if (this.vA !== j.versaoArvores) { this.vA = j.versaoArvores; j.mundo.arvores.forEach((a, k) => { if (j.morta[k] && !this.mortas[k]) { this.mortas[k] = 1; if (A.w[a.i] > 0.9 && this.troncos.length < 70) this.troncos.push({ x: a.x + 0.5, z: a.z + 0.5, vx: 0, vz: 0, r: Math.random() * 6 }); } }); }
    const m = new THREE.Matrix4(); let n = 0; this.troncos = this.troncos.filter((t) => {
      const x = Math.floor(t.x), z = Math.floor(t.z); if (x < 1 || z < 1 || x > NX - 2 || z > NZ - 2) return false; const i = idx(x, z), w = A.w[i];
      if (w > 0.25) { const q = Math.max(w, 0.4), vx = (A.fx[i] + A.fx[i - 1]) / 2 / q, vz = (A.fz[i] + A.fz[i - NX]) / 2 / q, k = Math.min(1, dt * 1.6); t.vx += (vx - t.vx) * k; t.vz += (vz - t.vz) * k; const nx = t.x + t.vx * dt, nz = t.z + t.vz * dt, a = idx(Math.floor(nx), Math.floor(t.z)), b = idx(Math.floor(t.x), Math.floor(nz)), H = j.h[i] + w; if (j.h[a] < H) t.x = nx; else t.vx *= -0.3; if (j.h[b] < H) t.z = nz; else t.vz *= -0.3; t.r += (t.vx - t.vz) * dt * 0.12; t.y = t.y === undefined ? H : t.y + (H - t.y) * Math.min(1, dt * 6); } else t.y = j.h[i] + 0.25;
      m.makeRotationY(t.r).setPosition(t.x, t.y, t.z); this.it.setMatrixAt(n++, m); return true;
    }); this.it.count = n; this.it.instanceMatrix.needsUpdate = true;
  }
}
