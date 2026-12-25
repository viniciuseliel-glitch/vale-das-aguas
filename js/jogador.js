// O personagem: andar, pular, nadar, voar, quebrar e colocar blocos. Teclado e mouse, ou toque.
import * as THREE from 'three';
import { NX, NZ, idx } from './sim/mundo.js';
import { BLOCOS } from './dados.js';

const R = 0.3, ALT = 1.75, OLHO = 1.6, ALCANCE = 7, $ = (s) => document.querySelector(s);
const COR = [0, 0x86603f, 0x7d7b78, 0xb4b3ad, 0x644a2f, 0xb28c58, 0xa4523e, 0xdcf0f4, 0xd6c89c, 0xffd680, 0, 0x6f9440];

export class Jogador {
  constructor(app) {
    this.app = app; this.pos = new THREE.Vector3(); this.v = new THREE.Vector3(); this.ry = 0; this.rx = -0.15; this.primeira = false; this.voa = false; this.item = 1; this.gesto = 0; this.tec = new Set(); this.passo = 0; this.degrau = 0;
    this.quebrando = 0; this.bE = this.bD = false; this.tPor = 0; this.joy = { x: 0, y: 0 }; this.obj = new Map(); this.toque = matchMedia('(pointer:coarse)').matches; this.entradas();
  }
  get j() { return this.app.jogo; }
  nascer(p) { this.pos.set(p.x, p.y, p.z); this.v.set(0, 0, 0); this.obj.clear(); this.vO = -1; const g = this.j.mundo.g2; this.ry = Math.atan2(-(this.j.mundo.rioX(g) - p.x), -(g - p.z)); }

  // ───────── colisão
  objetos() { // altura sólida de prédios e máquinas por célula
    const j = this.j; if (this.vO === j.versaoObjetos) return; this.vO = j.versaoObjetos; const m = this.obj; m.clear();
    for (const c of j.cidades) for (const l of c.lotes) { const a = l.t ? 0 : 1, b = l.t ? 5 : 4, h = c.y + [4, 10, 22, 40][l.t]; for (let z = a; z <= b; z++) for (let x = a; x <= b; x++) m.set(idx(l.x + x, l.z + z), h); }
    for (const s of j.sirenes) m.set(idx(s.x, s.z), s.y + 4); for (const u of j.turbinas) for (const i of u.pad) m.set(i, u.y + 3); for (const r of j.renovaveis) if (r.tipo === 'solar') for (const i of r.cel) m.set(i, r.y + 1); else m.set(idx(r.x, r.z), r.y + 11);
  }
  comporta(i, y) { const g = this.j.adufaEm.get(i); if (!g) return false; const c = g.a.cel[g.k]; return y < c.t && y >= Math.floor(c.c + g.a.abertura * (c.t - c.c)); }
  solido(x, y, z) { const j = this.j; if (x < 0 || z < 0 || x >= NX || z >= NZ) return true; if (j.solido(x, y, z)) return true; const i = idx(x, z), o = this.obj.get(i); if (o !== undefined && y < o && y >= o - 60) return true; if (this.comporta(i, y)) return true; const b = j.mundo.base[i]; return y >= b && y < b + 3 && j.arvoreViva(i); }
  bate(x, y, z) { for (let a = Math.floor(x - R); a <= Math.floor(x + R); a++) for (let c = Math.floor(z - R); c <= Math.floor(z + R); c++) for (let b = Math.floor(y); b <= Math.floor(y + ALT); b++) if (this.solido(a, b, c)) return true; return false; }
  aguaEm() { const x = Math.floor(this.pos.x), z = Math.floor(this.pos.z); if (x < 0 || z < 0 || x >= NX || z >= NZ) return null; const A = this.j.agua, i = idx(x, z), w = A.w[i]; if (w < 0.1) return null; const q = Math.max(w, 0.4); return { sup: Math.min(this.j.h[i] + w, Math.max(A.teto[i], 0)), vx: (A.fx[i] + (x ? A.fx[i - 1] : 0)) / 2 / q, vz: (A.fz[i] + (z ? A.fz[i - NX] : 0)) / 2 / q }; }
  mover(dt) {
    const p = this.pos, v = this.v, t = this.tec, f = (t.has('KeyW') || t.has('ArrowUp') ? 1 : 0) - (t.has('KeyS') || t.has('ArrowDown') ? 1 : 0) - this.joy.y, l = (t.has('KeyD') || t.has('ArrowRight') ? 1 : 0) - (t.has('KeyA') || t.has('ArrowLeft') ? 1 : 0) + this.joy.x;
    let n = Math.hypot(f, l); const s = n > 1 ? 1 / n : 1, corre = t.has('ShiftLeft') || t.has('ShiftRight') || Math.hypot(this.joy.x, this.joy.y) > 0.92, vel = this.voa ? (corre ? 26 : 13) : corre ? 7.5 : 4.8, sn = Math.sin(this.ry), cs = Math.cos(this.ry);
    const ag = this.aguaEm(), fundo = ag ? ag.sup - p.y : 0, nada = fundo > 1.05 && !this.voa, sobe = t.has('Space') || this.bPula, desce = t.has('KeyC') || t.has('ControlLeft');
    let vx = (-sn * f + cs * l) * s * vel * (nada ? 0.6 : 1), vz = (-cs * f - sn * l) * s * vel * (nada ? 0.6 : 1);
    if (fundo > 0.35 && !this.voa) { const k = Math.min(1, fundo / 1.4); vx += ag.vx * k * 0.85; vz += ag.vz * k * 0.85; } // a correnteza arrasta
    const k = Math.min(1, dt * (this.chao || this.voa ? 13 : nada ? 3 : 4)); v.x += (vx - v.x) * k; v.z += (vz - v.z) * k;
    if (this.voa) v.y += (((sobe ? 1 : 0) - (desce ? 1 : 0)) * vel * 0.8 - v.y) * Math.min(1, dt * 10);
    else if (nada) { v.y += (fundo - 1.25) * 9 * dt; v.y *= 1 - Math.min(1, dt * 2.6); if (sobe) v.y = Math.max(v.y, 2.6); if (desce) v.y = -2.6; } else { v.y -= 25 * dt; if (sobe && this.chao) { v.y = 8.3; this.chao = false; } if (v.y < -45) v.y = -45; }
    if (nada !== this.nadava) { if (nada && v.y < -4) { this.app.cena.bonecos.explodir(p.x - 0.5, ag.sup, p.z - 0.5, 0xd8eef6, 30, 6); this.app.som.tocar('agua'); } this.nadava = nada; }
    if (this.bate(p.x, p.y, p.z)) { let y = Math.floor(p.y) + 1; while (this.bate(p.x, y, p.z) && y < 130) y++; this.degrau += p.y - y; p.y = y; v.y = 0; }
    const N = Math.max(1, Math.ceil(Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * dt / 0.4)), d = dt / N; let chao = false;
    for (let q = 0; q < N; q++) {
      for (const e of ['x', 'z']) { const a = p[e], b = a + v[e] * d; p[e] = b; if (this.bate(p.x, p.y, p.z)) { const y = Math.floor(p.y) + 1.001; if ((this.chao || nada) && !this.voa && n > 0 && !this.bate(p.x, y, p.z) && !this.bate(e === 'x' ? a : p.x, y, e === 'z' ? a : p.z)) { this.degrau += p.y - y; p.y = y; } else { p[e] = a; v[e] = 0; } } }
      const y = p.y; p.y += v.y * d; if (this.bate(p.x, p.y, p.z)) { if (v.y < 0) { p.y = Math.floor(y + 0.001) + 0.001; if (this.bate(p.x, p.y, p.z)) p.y = y; chao = true; if (this.voa && desce) this.voar(false); } else p.y = y; v.y = 0; }
    }
    this.chao = chao; p.x = Math.max(R, Math.min(NX - R, p.x)); p.z = Math.max(R, Math.min(NZ - R, p.z)); this.anda = Math.hypot(v.x, v.z); if (chao) this.passo += this.anda * dt; this.degrau *= Math.exp(-dt * 13);
    $('#sub').hidden = !(ag && ag.sup > this.app.cena.cam.position.y);
  }
  voar(v = !this.voa) { this.voa = v; this.v.y = 0; $('#t-voa')?.classList.toggle('sel', v); }

  // ───────── câmera e mira
  dir() { const c = Math.cos(this.rx); return new THREE.Vector3(-Math.sin(this.ry) * c, Math.sin(this.rx), -Math.cos(this.ry) * c); }
  camera() {
    const c = this.app.cena.cam, d = this.dir(), o = this.pos.clone(); o.y += OLHO + this.degrau; this.dist = 0;
    if (!this.primeira) { o.y += 0.45; const lado = new THREE.Vector3(Math.cos(this.ry), 0, -Math.sin(this.ry)), b = o.clone().addScaledVector(lado, 0.75); if (!this.solido(Math.floor(b.x), Math.floor(b.y), Math.floor(b.z))) o.copy(b); let k = 0; while (k < 5.2) { const q = o.clone().addScaledVector(d, -(k + 0.45)); if (this.solido(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z))) break; k += 0.15; } o.addScaledVector(d, -k); this.dist = k; }
    c.position.copy(o); c.rotation.set(this.rx, this.ry, 0, 'YXZ'); c.updateMatrixWorld();
  }
  mirarBloco(alcance = ALCANCE) { // percorre a grade até o primeiro bloco
    const d = this.dir(), o = this.app.cena.cam.position.clone().addScaledVector(d, this.dist), c = [Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)], D = [d.x, d.y, d.z], O = [o.x, o.y, o.z], s = D.map(Math.sign), q = D.map((v) => Math.abs(1 / (v || 1e-9))), t = D.map((v, k) => (v > 0 ? c[k] + 1 - O[k] : O[k] - c[k]) * q[k]); let n = [0, 0, 0], T = 0;
    while (T < alcance) { const [x, y, z] = c; if (x < 0 || z < 0 || x >= NX || z >= NZ) return null; if (this.solido(x, y, z)) { const i = idx(x, z); return { x, y, z, i, n, bloco: this.j.tipoEm(i, y), arv: y >= this.j.mundo.base[i] && this.j.arvoreViva(i) && !this.j.solido(x, y, z), maq: !this.j.solido(x, y, z) && (this.obj.has(i) || this.comporta(i, y)) }; } const k = t[0] < t[1] ? (t[0] < t[2] ? 0 : 2) : t[1] < t[2] ? 1 : 2; T = t[k]; t[k] += q[k]; c[k] += s[k]; n = [0, 0, 0]; n[k] = -s[k]; }
    return null;
  }
  acenar() { this.gesto = (this.gesto + 1) % 1e6; }
  usar(dt) {
    const ui = this.app.ui, B = this.app.cena.bonecos, som = this.app.som, obra = ui.f !== 'ver', m = this.alvo = obra ? null : this.mirarBloco();
    B.alvo.visible = !!m; if (m) B.alvo.position.set(m.x + 0.5, m.y + 0.5, m.z + 0.5);
    if (obra) { this.tM = (this.tM || 0) - dt; if (this.tM < 0) { this.tM = 0.12; ui.mover(this.miraObra()); } B.racha.visible = false; return; }
    const ch = m && `${m.x},${m.y},${m.z}`; if (this.bE && m && !m.maq) {
      if (this.chQ !== ch) { this.chQ = ch; this.quebrando = 0; } this.quebrando += dt / (m.arv ? 0.5 : BLOCOS[m.bloco]?.dureza || 0.5); this.tG = (this.tG || 0) - dt; if (this.tG < 0) { this.tG = 0.24; this.acenar(); som.tocar('bate'); B.explodir(m.x, m.y, m.z, m.arv ? 0x5b7a35 : COR[m.bloco], 2, 1.5, 0.1); }
      if (this.quebrando >= 1) { this.quebrando = 0; this.chQ = null; const r = this.app.agir({ k: 'quebrar', i: m.i, y: m.y }); if (r) { B.explodir(m.x, m.y, m.z, m.arv ? 0x5b7a35 : COR[m.bloco], 16); som.tocar('quebra'); } else if (this.j.bloqueado(m.i)) ui.aviso('erro', 'Isto não dá para quebrar com a mão'); ui.mochila(); }
    } else { this.quebrando = 0; this.chQ = null; }
    B.racha.visible = this.quebrando > 0; if (m) B.racha.position.copy(B.alvo.position); B.racha.material.opacity = this.quebrando * 0.5;
    this.tPor -= dt; if (this.bD && this.tPor <= 0 && m) { this.tPor = 0.24; this.colocar(m); }
  }
  colocar(m) {
    const a = this.app; if (m.maq) { this.bD = false; document.exitPointerLock?.(); a.ui.inspecionar({ x: m.x, z: m.z }); return; }
    const x = m.x + m.n[0], y = m.y + m.n[1], z = m.z + m.n[2]; if (x < 0 || z < 0 || x >= NX || z >= NZ) return; const i = idx(x, z);
    if (this.item === 10) { this.acenar(); a.agir({ k: 'balde', i, tira: this.j.agua.w[i] > 0.6 }); a.som.tocar('agua'); return; }
    const p = this.pos; if (x + 1 > p.x - R && x < p.x + R && z + 1 > p.z - R && z < p.z + R && y + 1 > p.y && y < p.y + ALT) return;
    const b = this.j.mundo.base[i]; if (this.j.arvoreViva(i) && y >= b && y < b + 3) return; if (a.agir({ k: 'bloco', i, y, t: this.item })) { this.acenar(); a.som.tocar('poe'); a.ui.mochila(); }
  }
  miraObra() {
    const f = this.app.ui.f; if (f === 'tunel' || f === 'adufa') { const m = this.mirarBloco(70); if (!m) return null; return f === 'tunel' ? { x: m.x, y: m.y, z: m.z } : { x: m.x + m.n[0], y: m.y + m.n[1], z: m.z + m.n[2] }; }
    return this.app.cena.mirar(innerWidth / 2, innerHeight / 2, this.dist + 0.5);
  }
  clicar() { const ui = this.app.ui; if (ui.pl && !ui.pl.erro && (!['barragem', 'tunel'].includes(ui.f) || ui.b)) ui.construir(); else ui.clicar(this.miraObra()); this.acenar(); }
  trocar(n) { this.item = n; if (this.app.ui.f !== 'ver') this.app.ui.ferramenta('ver'); this.app.ui.mochila(); }

  // ───────── entradas
  ativo() { return this.app.jogando && this.app.cena.pe === this; }
  entradas() {
    const cv = $('#cena'), lock = () => document.pointerLockElement === cv; let arr = null;
    addEventListener('keydown', (e) => { if (!this.ativo() || e.ctrlKey && e.code !== 'ControlLeft' || e.target.tagName === 'INPUT') return; this.tec.add(e.code); if (e.code === 'Space') { e.preventDefault(); const t = performance.now(); if (!e.repeat) { if (t - (this.tEsp || 0) < 260) this.voar(); this.tEsp = t; } } if (/^Digit\d$/.test(e.code)) this.trocar(+e.code[5] || 10); if (e.code === 'KeyF' && !e.repeat) this.voar(); if (e.code === 'KeyV') this.primeira = !this.primeira; if (e.code === 'KeyB') this.app.ui.obras(); });
    addEventListener('keyup', (e) => this.tec.delete(e.code)); addEventListener('blur', () => { this.tec.clear(); this.bE = this.bD = false; });
    const giro = (x, y, k = 0.0024) => { this.ry -= x * k; this.rx = Math.max(-1.54, Math.min(1.54, this.rx - y * k)); };
    cv.addEventListener('mousedown', (e) => { if (!this.ativo() || this.toque) return; if (!lock() && !this.semTrava) { const p = cv.requestPointerLock?.(); p?.catch?.(() => { this.semTrava = true; }); setTimeout(() => { if (!lock()) this.semTrava = true; }, 600); return; } arr = { x: e.clientX, y: e.clientY }; if (this.app.ui.f !== 'ver') { if (e.button === 0) this.clicar(); else if (e.button === 2) this.app.ui.limpar(); return; } if (e.button === 0) this.bE = true; if (e.button === 2) { this.bD = true; this.tPor = 0; } });
    addEventListener('mouseup', (e) => { arr = null; if (e.button === 0) this.bE = false; if (e.button === 2) this.bD = false; });
    addEventListener('mousemove', (e) => { if (!this.ativo()) return; if (lock()) giro(e.movementX, e.movementY); else if (this.semTrava && arr) { giro(e.clientX - arr.x, e.clientY - arr.y, 0.005); arr = { x: e.clientX, y: e.clientY }; } });
    cv.addEventListener('wheel', (e) => { if (!this.ativo()) return; e.preventDefault(); const s = Math.sign(e.deltaY), ui = this.app.ui; if (['barragem', 'tunel'].includes(ui.f) && ui.b) ui.altura(-s); else this.trocar(((this.item - 1 + s + 10) % 10) + 1); }, { passive: false });
    // toque: metade esquerda anda, metade direita olha
    const dedos = new Map(); cv.addEventListener('pointerdown', (e) => { if (!this.ativo() || e.pointerType !== 'touch') return; dedos.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, esq: e.clientX < innerWidth * 0.42, t: performance.now(), an: 0 }); });
    addEventListener('pointermove', (e) => { const d = dedos.get(e.pointerId); if (!d) return; if (d.esq) { const x = (e.clientX - d.x0) / 52, y = (e.clientY - d.y0) / 52, n = Math.max(1, Math.hypot(x, y)); this.joy = { x: x / n, y: y / n }; const k = $('#joy'); k.hidden = false; k.style.left = d.x0 + 'px'; k.style.top = d.y0 + 'px'; k.firstElementChild.style.transform = `translate(${x / n * 38}px,${y / n * 38}px)`; } else { d.an += Math.hypot(e.clientX - d.x, e.clientY - d.y); giro(e.clientX - d.x, e.clientY - d.y, 0.0062); } d.x = e.clientX; d.y = e.clientY; });
    const fim = (e) => { const d = dedos.get(e.pointerId); if (!d) return; dedos.delete(e.pointerId); if (d.esq) { this.joy = { x: 0, y: 0 }; $('#joy').hidden = true; } else if (d.an < 9 && performance.now() - d.t < 260 && this.app.ui.f !== 'ver') this.clicar(); }; addEventListener('pointerup', fim); addEventListener('pointercancel', fim);
    const bt = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); on(); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => off?.()); b.addEventListener('contextmenu', (e) => e.preventDefault()); };
    bt('#t-pula', () => { this.bPula = true; }, () => { this.bPula = false; }); bt('#t-quebra', () => { this.bE = true; }, () => { this.bE = false; }); bt('#t-poe', () => { if (this.app.ui.f !== 'ver') this.clicar(); else { this.bD = true; this.tPor = 0; } }, () => { this.bD = false; }); bt('#t-voa', () => this.voar());
  }
  quadro(dt) {
    this.objetos(); this.mover(dt); this.camera(); this.usar(dt);
    const p = this.app.meuJogador(); if (p) Object.assign(p, { x: this.pos.x, y: this.pos.y + this.degrau, z: this.pos.z, ry: this.ry, rx: this.rx, item: this.item, gesto: this.gesto, anda: this.anda, voa: this.voa });
  }
}
