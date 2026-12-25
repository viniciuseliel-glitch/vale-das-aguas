// Estado e regras do jogo. Não importa three.js: roda igual no navegador e nos testes em Node.
import { Mundo, NX, NZ, idx, prng, hash2, T } from './mundo.js';
import { Agua, DT } from './agua.js';
import * as D from '../dados.js';

const N = NX * NZ;
const dentro = (x, z) => x >= 0 && z >= 0 && x < NX && z < NZ;
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const MAT_POR_ID = Object.fromEntries(Object.entries(D.MATERIAIS).map(([k, m]) => [m.id, k]));
const EROSAO = [0, D.MATERIAIS.terra.erosao, D.MATERIAIS.rocha.erosao, 0, 1.2];
export const CHUNK = 16;

export class Jogo {
  constructor(semente = 7, salvo = null) {
    this.mundo = new Mundo(semente);
    this.h = Float32Array.from(this.mundo.base);
    this.mat = new Uint8Array(N);     // 0 natural · 1 terra · 2 rocha · 3 concreto · 4 aterro
    this.sup = Uint8Array.from(this.mundo.topo);
    this.alvo = new Uint8Array(N);    // altura de projeto da barragem
    this.dono = new Uint8Array(N);    // id da barragem + 1
    this.ocup = new Uint8Array(N);    // 1 equipamento · 2 prédio
    this.er = new Float32Array(N);
    this.morta = new Uint8Array(this.mundo.arvores.length);
    this.arvoreEm = new Map(this.mundo.arvores.map((a, k) => [a.i, k]));
    this.agua = new Agua(this.h);
    this.agua.definirFonte(this.mundo);
    this.sujos = new Set(); this.eventos = [];
    this.versaoArvores = 0; this.versaoObjetos = 0;
    this.rnd = prng(semente * 101 + 3);
    this.t = 20; this.passos = 0;
    this.dinheiro = D.DINHEIRO_INICIAL;
    this.nivel = 1; this.missao = 0; this.meta = null; this.metasFeitas = 0;
    this.barragens = []; this.turbinas = []; this.comportas = []; this.renovaveis = []; this.linhas = [];
    this.prox = 1;
    this.anoFator = 1; this.cheia = null; this.mesVisto = -1; this.mesesSemApagao = 0; this.apagaoNoMes = false;
    this.geracao = 0; this.demanda = 0; this.exporta = 0; this.receita = 0;
    this.hist = [];
    this.cidades = this.mundo.sitios.map((s, k) => ({
      id: 'C' + k, nome: s.nome, x: s.x, z: s.z, y: s.y, r: s.r, pop: [3000, 1500, 900][k], popMax: 0,
      satisf: 0.6, atendida: 0, demanda: 0, ligada: false, era: 0, lotes: [], vagas: [],
    }));
    for (const c of this.cidades) this.lotear(c);
    if (salvo) { this.carregar(salvo); this.despachar(0); }
    else {
      for (const c of this.cidades) { while (this.capacidade(c) < c.pop && this.novoLote(c)); }
      this.agua.vazao = D.VAZAO_BASE;
      for (let i = 0; i < 1500; i++) this.agua.passo();
      this.agua.saiu = this.agua.entrou = 0;
    }
    this.eventos.length = 0;
  }

  avisar(tipo, txt, extra) { this.eventos.push({ tipo, txt, ...extra }); }
  sujar(i) {
    const x = i % NX, z = (i / NX) | 0;
    for (const [a, b] of [[x, z], [x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]])
      if (dentro(a, b)) this.sujos.add(((b / CHUNK) | 0) * 100 + ((a / CHUNK) | 0));
  }
  matarArvore(i) { const k = this.arvoreEm.get(i); if (k !== undefined && !this.morta[k]) { this.morta[k] = 1; this.versaoArvores++; } }
  por(i, alt, mat) { this.h[i] = alt; if (mat !== undefined) this.mat[i] = mat; this.er[i] = 0; this.matarArvore(i); this.sujar(i); }

  // ───────── tempo e clima
  get hora() { return (this.t / D.SEG_POR_MES % 1) * 24; }
  get mesAbs() { return Math.floor(this.t / D.SEG_POR_MES) + 3; }
  get mes() { return this.mesAbs % 12; }
  get ano() { return 1 + Math.floor(this.mesAbs / 12); }
  vazaoPrevista(mesesAFrente = 0) {
    const m = this.t / D.SEG_POR_MES + 3 + mesesAFrente - 0.5, a = Math.floor(m), f = m - a;
    return D.VAZAO_BASE * (D.CHUVA[(a + 12) % 12] * (1 - f) + D.CHUVA[(a + 13) % 12] * f) * this.anoFator;
  }
  get chovendo() { return this.cheia?.ativa ? 1 : lim((D.CHUVA[this.mes] - 1) * 0.7, 0, 0.7) * (Math.sin(this.t * 0.21) > 0 ? 1 : 0); }
  get sol() { return Math.max(0, Math.sin((this.hora - 6) / 12 * Math.PI)); }
  get vento() { return lim(0.62 + 0.28 * Math.sin(this.t * 0.11) + 0.2 * Math.sin(this.t * 0.037 + 2) + (D.CHUVA[this.mes] < 0.7 ? 0.15 : -0.05), 0.1, 1); }

  clima() {
    if (this.mesAbs !== this.mesVisto) {
      const primeiro = this.mesVisto < 0; this.mesVisto = this.mesAbs;
      if (!primeiro) {
        this.mesesSemApagao = this.apagaoNoMes || !this.cidades.some((c) => c.ligada) ? 0 : this.mesesSemApagao + 1;
        this.apagaoNoMes = false;
        if (this.mes === 4) {
          this.anoFator = 0.72 + this.rnd() * 0.5;
          if (this.anoFator < 0.85) this.avisar('alerta', 'Previsão de ano seco: guarde água nos reservatórios.');
        }
        if (this.mes >= 10 || this.mes <= 2) if (!this.cheia && this.rnd() < 0.4) {
          this.cheia = { em: this.t + 25, ate: this.t + 47, forca: 1.5 + this.rnd() * 0.5, ativa: false };
          this.avisar('alerta', 'Tempestade se formando na serra: a cheia chega em instantes. Abra as comportas!');
        }
      }
    }
    let q = this.vazaoPrevista();
    if (this.cheia) {
      if (!this.cheia.ativa && this.t >= this.cheia.em) { this.cheia.ativa = true; this.avisar('perigo', 'Cheia no rio!'); }
      if (this.cheia.ativa) q *= this.cheia.forca;
      if (this.t > this.cheia.ate) { this.cheia = null; this.avisar('info', 'A cheia passou.'); }
    }
    this.agua.vazao += (q - this.agua.vazao) * 0.02;
  }

  // ───────── barragens
  geometria(a, b) {
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
    let px = -uz, pz = ux; if (pz < 0) { px = -px; pz = -pz; } // jusante aponta para +z
    return { L, ux, uz, px, pz };
  }
  local(b, x, z) { const dx = x - b.a.x, dz = z - b.a.z; return { t: dx * b.ux + dz * b.uz, p: dx * b.px + dz * b.pz }; }

  planejarBarragem(a, b, crista, matNome) {
    const m = D.MATERIAIS[matNome], g = this.geometria(a, b), r = { a, b, crista, material: matNome, ...g, celulas: [], vol: 0, custo: 0, erro: null, alagadas: [], cidades: [] };
    if (g.L < 3) { r.erro = 'Muito curta'; return r; }
    if (g.L > 95) { r.erro = 'Comprida demais (máximo 95)'; return r; }
    if (g.pz < 0.35) { r.erro = 'A barragem precisa atravessar o vale, não acompanhar o rio'; return r; }
    const larg = m.meia + m.max * 1.6, plano = new Map();
    const x0 = Math.floor(Math.min(a.x, b.x) - larg), x1 = Math.ceil(Math.max(a.x, b.x) + larg);
    const z0 = Math.floor(Math.min(a.z, b.z) - larg), z1 = Math.ceil(Math.max(a.z, b.z) + larg);
    let fundo = 999, altear = {};
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (!dentro(x, z)) continue;
      const { t, p } = this.local(r, x, z);
      if (t < -2 || t > g.L + 2) continue;
      const i = idx(x, z), q = Math.abs(p);
      if (q < 1) fundo = Math.min(fundo, this.dono[i] ? this.mundo.base[i] : this.h[i]);
      let alt = crista;
      if (q > m.meia) { const tal = p > 0 ? m.jus : m.mon; if (!tal) continue; alt = Math.floor(crista - (q - m.meia) / tal); }
      if (alt <= this.h[i]) { if (q <= m.meia) plano.set(i, -1); continue; }
      if (this.ocup[i] === 2) { r.erro = 'Há casas no caminho da barragem'; continue; }
      if (this.ocup[i]) continue;
      if (this.dono[i]) altear[this.dono[i] - 1] = (altear[this.dono[i] - 1] || 0) + 1;
      plano.set(i, alt); r.vol += alt - this.h[i];
      r.celulas.push({ i, alvo: alt });
    }
    r.fundo = fundo; r.altura = crista - fundo;
    r.custo = Math.round(r.vol * m.custo * 10) / 10;
    const donoMais = Object.entries(altear).sort((p, q) => q[1] - p[1])[0];
    r.altear = donoMais && this.barragens.find((x) => x.id === +donoMais[0]) ? +donoMais[0] : null;
    if (r.erro) return r;
    if (!r.vol) { r.erro = 'A crista está abaixo do terreno'; return r; }
    if (r.altura > m.max) { r.erro = `${m.nome} aguenta no máximo ${m.max * 4} m de altura`; }
    // até onde a água chega com o reservatório cheio
    const nivel = crista - 1, vis = new Uint8Array(N), fila = [];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; let melhor = null;
    for (let t = 0; t <= g.L; t += 1) for (let p = -1; p > -45; p--) {
      const x = Math.round(a.x + g.ux * t + g.px * p), z = Math.round(a.z + g.uz * t + g.pz * p);
      if (!dentro(x, z)) break;
      const i = idx(x, z); if (plano.has(i)) continue;
      if (this.h[i] < nivel && (!melhor || this.h[i] < this.h[melhor])) melhor = i;
      break;
    }
    r.volAgua = 0; r.vaza = false;
    if (melhor != null) { fila.push(melhor); vis[melhor] = 1; }
    while (fila.length) {
      const i = fila.pop(), x = i % NX, z = (i / NX) | 0;
      r.alagadas.push(i); r.volAgua += nivel - this.h[i] - this.agua.w[i] * 0.5;
      if (z === NZ - 1) { r.vaza = true; break; }
      const v = (a, b) => { if (!dentro(a, b)) return; const j = idx(a, b); if (vis[j] || plano.has(j) || this.h[j] >= nivel) return; vis[j] = 1; fila.push(j); };
      v(x + 1, z); v(x - 1, z); v(x, z + 1); v(x, z - 1);
    }
    r.nivel = nivel;
    if (r.vaza) { r.erro = 'A água escapa pelos lados: apoie as pontas em terreno mais alto'; r.alagadas = []; }
    for (const c of this.cidades) if (c.lotes.some((l) => vis[idx(l.x + 1, l.z + 1)]) && !r.vaza) r.cidades.push(c.nome);
    r.meses = Math.max(0, r.volAgua) / D.VAZAO_BASE / D.SEG_POR_MES;
    const queda = Math.max(0, r.altura - 3);
    r.mw = this.potencia(D.VAZAO_BASE, queda, 0.9);
    return r;
  }
  potencia(q, h, eta) { return 9.81 * q * D.M3S_POR_Q * h * D.M_POR_VOXEL * eta / 1000; } // MW

  pagar(v) { if (v > this.dinheiro) { this.avisar('erro', 'Dinheiro insuficiente'); return false; } this.dinheiro -= v; return true; }
  liberado(def) { return this.nivel >= (def.nivel || 1); }

  construirBarragem(pl) {
    if (pl.erro) { this.avisar('erro', pl.erro); return null; }
    if (!this.liberado(D.MATERIAIS[pl.material])) { this.avisar('erro', 'Material ainda não liberado'); return null; }
    if (this.barragens.length > 200) return null;
    if (!this.pagar(pl.custo)) return null;
    let b = pl.altear != null ? this.barragens.find((x) => x.id === pl.altear) : null;
    if (b) {
      const velhas = this.comportas.filter((c) => c.barragem === b.id);
      if (velhas.length) { this.comportas = this.comportas.filter((c) => c.barragem !== b.id); this.dinheiro += velhas.length * D.CUSTO.vertedouro; this.avisar('info', 'Vertedouros retirados para altear a barragem (valor devolvido). Refaça-os na crista nova.'); }
    } else {
      b = { id: this.prox++, nome: 'Barragem ' + (this.barragens.length + 1) };
      this.barragens.push(b);
    }
    Object.assign(b, { a: pl.a, b: pl.b, ux: pl.ux, uz: pl.uz, px: pl.px, pz: pl.pz, L: pl.L, crista: pl.crista, fundo: pl.fundo, material: pl.material, pronta: false, custo: (b.custo || 0) + pl.custo });
    for (const c of pl.celulas) { this.alvo[c.i] = c.alvo; this.dono[c.i] = b.id + 0 + 1; }
    this.enfileirar(b); this.versaoObjetos++;
    return b;
  }
  enfileirar(b) {
    const o = [];
    for (let i = 0; i < N; i++) if (this.dono[i] === b.id + 1) for (let y = Math.floor(this.h[i]) + 1; y <= this.alvo[i]; y++) o.push(y * N + i);
    o.sort((p, q) => p - q);
    b.obra = o; b.obraK = 0; b.obraTotal = o.length; b.pronta = o.length === 0;
  }
  tocarObras(dt) {
    for (const b of this.barragens) {
      if (!b.obra) continue;
      b.cred = (b.cred || 0) + dt * Math.max(45, b.obraTotal / 35);
      while (b.cred >= 1 && b.obraK < b.obra.length) {
        b.cred--; const v = b.obra[b.obraK++], i = v % N, y = (v - i) / N;
        if (this.h[i] < y) this.por(i, y, this.mat[i] === 3 && this.h[i] > this.mundo.base[i] ? 3 : D.MATERIAIS[b.material].id);
      }
      if (b.obraK >= b.obra.length) { b.obra = null; b.pronta = true; b.rompida = false; this.versaoObjetos++; this.avisar('bom', `${b.nome} pronta. O reservatório começou a encher.`, { som: 'pronto' }); }
    }
  }
  danos(b) { let d = 0; for (let i = 0; i < N; i++) if (this.dono[i] === b.id + 1 && this.alvo[i] > this.h[i] && !this.ehComporta(i)) d += this.alvo[i] - this.h[i]; return d; }
  custoReparo(b) { return Math.round(this.danos(b) * D.MATERIAIS[b.material].custo * 13) / 10; }
  reparar(b) { if (b.obra || !this.pagar(this.custoReparo(b))) return; this.enfileirar(b); this.fecharFila(b); b.pronta = false; }
  fecharFila(b) { b.obra = b.obra.filter((v) => !this.ehComporta(v % N)); b.obraTotal = b.obra.length; }
  ehComporta(i) { return this.comportas.some((c) => c.eixo.includes(i)); }

  erosao(dt) {
    const { h, mat, dono } = this, { w, fx, fz } = this.agua, base = this.mundo.base;
    for (let i = NX; i < N; i++) {
      const e = EROSAO[mat[i]];
      if (!e || w[i] < 0.1 || h[i] <= base[i] + 1) continue;
      const v = Math.max(Math.abs(fx[i]), Math.abs(fz[i]), Math.abs(fx[i - 1]), Math.abs(fz[i - NX])) / w[i];
      if (v < 1.2) continue;
      const b = dono[i] ? this.barragens.find((q) => q.id === dono[i] - 1) : null;
      if (b) { // barragem só erode onde a água passa por cima da crista (o lago encostado não conta)
        if (!b.pronta) continue;
        const l = this.local(b, i % NX, (i / NX) | 0), c = this.ponto(b, lim(Math.round(l.t), 0, Math.round(b.L)), 0), k = idx(c.x, c.z);
        if (w[k] < 0.1 || mat[k] === 3 || (l.p < -1.6 && h[i] <= h[k])) continue;
      }
      this.er[i] += dt * e * v * Math.min(1.5, w[i]) * 0.16;
      if (this.er[i] >= 1) {
        this.er[i] = 0; h[i] -= 1; this.sujar(i);
        if (b && !b.rompida) { b.rompida = true; this.avisar('perigo', `A água passou por cima: ${b.nome} está se rompendo!`, { x: i % NX, z: (i / NX) | 0 }); }
      }
    }
  }

  barragemEm(x, z) { for (let r = 0; r <= 2; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (dentro(x + a, z + b)) { const d = this.dono[idx(x + a, z + b)]; if (d) return this.barragens.find((q) => q.id === d - 1); } return null; }
  ponto(b, t, p) { return { x: Math.round(b.a.x + b.ux * t + b.px * p), z: Math.round(b.a.z + b.uz * t + b.pz * p) }; }
  foraDaBarragem(b, t, sentido) {
    for (let p = sentido * 1; Math.abs(p) < 60; p += sentido) {
      const q = this.ponto(b, t, p); if (!dentro(q.x, q.z)) return null;
      if (this.dono[idx(q.x, q.z)] !== b.id + 1) return p;
    }
    return null;
  }

  // ───────── vertedouro
  planejarComporta(x, z) {
    const b = this.barragemEm(x, z);
    if (!b) return { erro: 'Clique em cima de uma barragem' };
    if (!b.pronta) return { erro: 'Espere a barragem ficar pronta' };
    if (b.crista - b.fundo < 6) return { erro: 'Barragem baixa demais para um vertedouro' };
    const t = Math.round(this.local(b, x, z).t), soleira = b.crista - 5, eixo = [], calha = [], muro = [];
    if (this.comportas.some((c) => c.barragem === b.id && Math.abs(c.t - t) < 8)) return { erro: 'Perto demais de outro vertedouro' };
    for (let dz = -48; dz <= 48; dz++) for (let dx = -48; dx <= 48; dx++) {
      const m = this.ponto(b, t, 0), X = m.x + dx, Z = m.z + dz; if (!dentro(X, Z)) continue;
      const i = idx(X, Z); if (this.dono[i] !== b.id + 1) continue;
      const l = this.local(b, X, Z), q = Math.abs(l.t - t);
      if (q > 3.7) continue;
      if (q > 2.6) { if (l.p > -1) muro.push(i); continue; }
      if (this.ocup[i]) return { erro: 'Há uma casa de força logo abaixo' };
      if (Math.abs(l.p) <= 0.72) eixo.push(i); else calha.push({ i, p: l.p });
    }
    if (eixo.length < 3) return { erro: 'Não cabe aqui' };
    if (eixo.some((i) => this.mundo.base[i] >= soleira)) return { erro: 'Escolha um trecho mais alto da barragem' };
    return { b, t, soleira, eixo, calha, muro, custo: D.CUSTO.vertedouro };
  }
  construirComporta(pl) {
    if (pl.erro) { this.avisar('erro', pl.erro); return null; }
    if (!this.pagar(pl.custo)) return null;
    const { b, t, soleira } = pl, m = this.ponto(b, t, 0);
    for (const { i, p } of pl.calha) this.por(i, Math.max(this.mundo.base[i], Math.min(soleira, p > 0 ? this.alvo[i] - 2 : soleira, this.h[i])), 3);
    for (const { i } of pl.calha) this.alvo[i] = this.h[i];
    for (const i of pl.muro) { this.mat[i] = 3; this.sujar(i); }
    const c = { id: this.prox++, barragem: b.id, t, x: m.x, z: m.z, soleira, crista: b.crista, eixo: pl.eixo, abertura: 0, alvo: 0, auto: true };
    this.comportas.push(c);
    for (const i of c.eixo) this.por(i, b.crista, 3);
    this.versaoObjetos++; return c;
  }
  nivelMontante(b, t) {
    const p = this.foraDaBarragem(b, t, -1); if (p == null) return null;
    let mx = null;
    for (let k = 0; k < 4; k++) { const q = this.ponto(b, t, p - k); if (!dentro(q.x, q.z)) break; const i = idx(q.x, q.z); if (this.agua.w[i] > 0.15) mx = Math.max(mx ?? 0, this.h[i] + this.agua.w[i]); }
    return mx;
  }
  operarComportas(dt) {
    for (const c of this.comportas) {
      const b = this.barragens.find((q) => q.id === c.barragem); if (!b) continue;
      if (c.auto) { const n = this.nivelMontante(b, c.t); c.alvo = n == null ? 0 : lim((n - (c.crista - 2.9)) / 1.1, 0, 1); }
      const antes = c.abertura; c.abertura += lim(c.alvo - c.abertura, -dt * 0.25, dt * 0.25);
      if (c.abertura !== antes) for (const i of c.eixo) this.h[i] = c.soleira + (1 - c.abertura) * (c.crista - c.soleira);
    }
  }

  // ───────── turbinas
  planejarTurbina(x, z, tipo) {
    const b = this.barragemEm(x, z), def = D.TURBINAS[tipo];
    if (!b) return { erro: 'Clique em cima de uma barragem' };
    if (!b.pronta) return { erro: 'Espere a barragem ficar pronta' };
    const t = Math.round(this.local(b, x, z).t);
    const pm = this.foraDaBarragem(b, t, -1), pj = this.foraDaBarragem(b, t, 1);
    if (pm == null || pj == null) return { erro: 'Não cabe aqui' };
    const tomada = this.ponto(b, t, pm - 1), casa = this.ponto(b, t, pj + 2), fuga = this.ponto(b, t, pj + 6);
    if (![tomada, casa, fuga].every((q) => dentro(q.x - 3, q.z - 3) && dentro(q.x + 3, q.z + 3))) return { erro: 'Perto demais da borda do mapa' };
    const pad = [];
    for (let dz = -2; dz <= 1; dz++) for (let dx = -2; dx <= 1; dx++) {
      const i = idx(casa.x + dx, casa.z + dz);
      if (this.ocup[i]) return { erro: 'Já existe construção ali' };
      if (!this.dono[i]) pad.push(i);
    }
    if (this.dono[idx(fuga.x, fuga.z)]) return { erro: 'Outra barragem bloqueia a saída da água' };
    const piso = this.h[idx(fuga.x, fuga.z)], queda = b.crista - 1.5 - (piso + 1);
    const y = Math.round(Math.max(piso + 1, this.h[idx(casa.x, casa.z)]));
    const f = this.fatorQueda(def, queda);
    return { b, t, tipo, tomada, casa, fuga, pad, y, queda, mw: this.potencia(def.q, queda, def.eta * f), custo: def.custo,
      aviso: this.h[idx(tomada.x, tomada.z)] > b.crista - 4 ? 'Tomada de água rasa: só gera com o lago quase cheio' : f < 0.7 ? `Queda de ${Math.round(queda * 4)} m fora da faixa ideal da ${def.nome}` : null };
  }
  fatorQueda(def, H) {
    const [a, b, c, d] = def.h;
    if (H <= a || H >= d) return 0;
    if (H < b) return 0.5 + 0.5 * (H - a) / (b - a);
    if (H > c) return 1 - 0.5 * (H - c) / (d - c);
    return 1;
  }
  construirTurbina(pl) {
    if (pl.erro) { this.avisar('erro', pl.erro); return null; }
    if (!this.liberado(D.TURBINAS[pl.tipo])) { this.avisar('erro', 'Turbina ainda não liberada'); return null; }
    if (!this.pagar(pl.custo)) return null;
    for (const i of pl.pad) { this.por(i, pl.y, 3); this.ocup[i] = 1; }
    const u = { id: 'T' + this.prox++, tipo: pl.tipo, barragem: pl.b.id, t: pl.t, tomada: pl.tomada, casa: pl.casa, fuga: pl.fuga, y: pl.y, pad: pl.pad, rot: Math.atan2(pl.b.px, pl.b.pz), modo: 'auto', manual: 1, abertura: 0, mw: 0, q: 0, queda: 0, x: pl.casa.x, z: pl.casa.z };
    this.turbinas.push(u); this.versaoObjetos++; return u;
  }
  medirTurbina(u) {
    const def = D.TURBINAS[u.tipo], w = this.agua.w; let ns = null, vol = 0, nj = this.h[idx(u.fuga.x, u.fuga.z)];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const a = u.tomada.x + dx, c = u.tomada.z + dz; if (!dentro(a, c)) continue;
      const i = idx(a, c); if (this.dono[i] || w[i] < 0.4) continue;
      vol += w[i]; ns = Math.max(ns ?? 0, this.h[i] + w[i]);
    }
    nj += w[idx(u.fuga.x, u.fuga.z)];
    u.vol = vol; u.nivel = ns; u.queda = ns == null ? 0 : Math.max(0, ns - nj);
    const f = this.fatorQueda(def, u.queda);
    u.qMax = f > 0 && vol > 1 ? def.q * Math.min(1, Math.sqrt(u.queda / def.h[1])) : 0;
    u.eta = def.eta * f;
    u.mwMax = this.potencia(u.qMax, u.queda, u.eta);
  }
  passarAgua(u) {
    const w = this.agua.w; let quer = u.qMax * u.abertura * DT, pegou = 0;
    if (quer > 0 && u.vol > 0) {
      const fr = Math.min(0.5, quer / u.vol);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const a = u.tomada.x + dx, c = u.tomada.z + dz; if (!dentro(a, c)) continue;
        const i = idx(a, c); if (this.dono[i] || w[i] < 0.4) continue;
        const d = w[i] * fr; w[i] -= d; pegou += d;
      }
      const s = []; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const i = idx(u.fuga.x + dx, u.fuga.z + dz); if (!this.dono[i] && !this.ocup[i]) s.push(i); }
      if (!s.length) s.push(idx(u.fuga.x, u.fuga.z));
      for (const i of s) w[i] += pegou / s.length;
    }
    u.q = pegou / DT;
  }

  // ───────── renováveis, linhas
  planejarRenovavel(x, z, tipo) {
    const r = tipo === 'solar' ? 3 : 1;
    if (!dentro(x - r, z - r) || !dentro(x + r, z + r)) return { erro: 'Perto demais da borda' };
    let mn = 999, mx = -1; const cel = [];
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const i = idx(x + dx, z + dz); if (this.ocup[i] || this.dono[i] || this.sup[i] === T.ASFALTO) return { erro: 'Lugar ocupado' };
      if (this.agua.w[i] > 0.1) return { erro: 'Tem água aqui' };
      mn = Math.min(mn, this.h[i]); mx = Math.max(mx, this.h[i]); cel.push(i);
    }
    if (mx - mn > (tipo === 'solar' ? 4 : 5)) return { erro: 'Terreno inclinado demais' };
    const y = Math.round((mn + mx) / 2), alt = lim((y - this.mundo.leito(z)) / 40, 0, 1);
    return { x, z, y, tipo, cel, custo: D.RENOVAVEIS[tipo].custo, mw: D.RENOVAVEIS[tipo].mw * (tipo === 'eolica' ? 0.5 + 0.8 * alt : 1), fator: tipo === 'eolica' ? 0.5 + 0.8 * alt : 1 };
  }
  construirRenovavel(pl) {
    if (pl.erro) { this.avisar('erro', pl.erro); return null; }
    if (!this.liberado(D.RENOVAVEIS[pl.tipo])) { this.avisar('erro', 'Ainda não liberado'); return null; }
    if (!this.pagar(pl.custo)) return null;
    for (const i of pl.cel) { this.por(i, pl.y, this.h[i] < pl.y ? 4 : this.mat[i]); this.ocup[i] = 1; }
    const o = { id: 'R' + this.prox++, tipo: pl.tipo, x: pl.x, z: pl.z, y: pl.y, fator: pl.fator, cel: pl.cel, mw: 0 };
    this.renovaveis.push(o); this.versaoObjetos++; return o;
  }
  no(id) { return this.turbinas.find((u) => u.id === id) || this.renovaveis.find((u) => u.id === id) || this.cidades.find((u) => u.id === id); }
  planejarLinha(a, b) {
    const A = this.no(a), B = this.no(b);
    if (!A || !B || a === b) return { erro: 'Clique em uma usina ou cidade' };
    if (this.linhas.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) return { erro: 'Já estão ligadas' };
    const d = Math.hypot(A.x - B.x, A.z - B.z);
    return { a, b, d, custo: Math.round((D.CUSTO.linhaFixa + d * D.CUSTO.linha) * 10) / 10 };
  }
  construirLinha(pl) {
    if (pl.erro) { this.avisar('erro', pl.erro); return null; }
    if (!this.pagar(pl.custo)) return null;
    const l = { id: 'L' + this.prox++, a: pl.a, b: pl.b, custo: pl.custo }; this.linhas.push(l); this.versaoObjetos++; return l;
  }
  terraplanar(x, z, modo) {
    const cel = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dentro(x + dx, z + dz)) { const i = idx(x + dx, z + dz); if (!this.ocup[i] && !this.dono[i] && this.sup[i] !== T.ASFALTO) cel.push(i); }
    if (!cel.length) { this.avisar('erro', 'Não dá para mexer aqui'); return; }
    if (!this.pagar(cel.length * D.CUSTO.escavar)) return;
    const ref = this.h[idx(x, z)];
    for (const i of cel) {
      if (modo === 'cavar') { if (this.h[i] > 2 && this.h[i] >= ref) { const n = this.h[i] - 1; this.por(i, n, n > this.mundo.base[i] ? 4 : 0); } }
      else if (this.h[i] < 95 && this.h[i] <= ref) { const n = this.h[i] + 1; this.por(i, n, n > this.mundo.base[i] ? 4 : 0); }
    }
  }
  demolir(o) {
    const tirar = (arr) => { const k = arr.indexOf(o); if (k >= 0) arr.splice(k, 1); return k >= 0; };
    const cortar = (id) => { this.linhas = this.linhas.filter((l) => l.a !== id && l.b !== id); };
    if (tirar(this.turbinas)) { for (const i of o.pad) this.ocup[i] = 0; cortar(o.id); this.dinheiro += D.TURBINAS[o.tipo].custo * 0.4; }
    else if (tirar(this.renovaveis)) { for (const i of o.cel) this.ocup[i] = 0; cortar(o.id); this.dinheiro += D.RENOVAVEIS[o.tipo].custo * 0.4; }
    else if (tirar(this.linhas)) this.dinheiro += o.custo * 0.4;
    else if (tirar(this.comportas)) { for (const i of o.eixo) this.por(i, o.crista, 3); }
    else if (this.barragens.includes(o)) {
      if (this.turbinas.some((u) => u.barragem === o.id)) { this.avisar('erro', 'Retire antes as turbinas desta barragem'); return; }
      tirar(this.barragens); this.comportas = this.comportas.filter((c) => c.barragem !== o.id);
      for (let i = 0; i < N; i++) if (this.dono[i] === o.id + 1) { this.dono[i] = 0; this.alvo[i] = 0; this.por(i, this.mundo.base[i], 0); }
    }
    this.versaoObjetos++;
  }

  // ───────── rede elétrica
  despachar(dt) {
    const pai = {}, achar = (a) => (pai[a] === a ? a : (pai[a] = achar(pai[a])));
    const nos = [...this.turbinas, ...this.renovaveis, ...this.cidades];
    for (const n of nos) pai[n.id] = n.id;
    for (const l of this.linhas) if (pai[l.a] && pai[l.b]) pai[achar(l.a)] = achar(l.b);
    const redes = {};
    const h = this.hora, h0 = Math.floor(h), c = D.CARGA[h0 % 24] * (1 - h + h0) + D.CARGA[(h0 + 1) % 24] * (h - h0);
    for (const x of this.cidades) x.demanda = x.pop * D.ERAS[x.era].kw / 1000 * c;
    for (const r of this.renovaveis) r.mw = r.tipo === 'solar' ? D.RENOVAVEIS.solar.mw * this.sol * (1 - this.chovendo * 0.7) : D.RENOVAVEIS.eolica.mw * r.fator * this.vento;
    for (const n of nos) (redes[achar(n.id)] ||= []).push(n);
    let cheia = 0; this.geracao = this.demanda = this.exporta = this.receita = 0;
    for (const rede of Object.values(redes)) {
      const cid = rede.filter((n) => n.id[0] === 'C'), tur = rede.filter((n) => n.id[0] === 'T'), ren = rede.filter((n) => n.id[0] === 'R');
      const dem = cid.reduce((s, n) => s + n.demanda, 0);
      let of = ren.reduce((s, n) => s + n.mw, 0), autoMax = 0;
      for (const u of tur) {
        this.medirTurbina(u);
        const b = this.barragens.find((q) => q.id === u.barragem);
        u.cheio = !!b && u.nivel != null && u.nivel > b.crista - 3.4;
        if (u.modo === 'manual') u.alvo = u.manual; else if (u.modo === 'desligada') u.alvo = 0; else autoMax += u.mwMax;
        if (u.modo !== 'auto') of += u.mwMax * u.alvo;
      }
      const falta = Math.max(0, dem * 1.02 - of), ab = autoMax > 0 ? Math.min(1, falta / autoMax) : 0;
      for (const u of tur) {
        if (u.modo === 'auto') u.alvo = u.cheio && cid.length ? 1 : ab; // lago cheio: melhor turbinar do que verter
        u.abertura += lim(u.alvo - u.abertura, -dt * 0.5, dt * 0.5);
        u.mw = u.mwMax * u.abertura;
      }
      const ger = tur.reduce((s, u) => s + u.mw, 0) + ren.reduce((s, n) => s + n.mw, 0);
      const usa = Math.min(ger, dem), exp = cid.length ? ger - usa : 0;
      for (const x of cid) {
        x.ligada = rede.length > cid.length; x.atendida = x.ligada && dem > 0 ? usa / dem : 0;
        if (x.ligada && x.atendida < 0.9) this.apagaoNoMes = true;
      }
      this.geracao += ger; this.exporta += exp;
      if (rede.length > cid.length) this.demanda += dem;
      cheia += usa; this.receita += exp * D.TARIFA_EXPORTA;
    }
    this.receita += D.TARIFA * (cheia <= D.TARIFA_FAIXA ? cheia : D.TARIFA_FAIXA + (cheia - D.TARIFA_FAIXA) * 0.4);
    this.manutencao = D.MANUTENCAO * (this.barragens.reduce((s, b) => s + (b.custo || 0), 0) + this.turbinas.reduce((s, u) => s + D.TURBINAS[u.tipo].custo, 0) + this.renovaveis.reduce((s, u) => s + D.RENOVAVEIS[u.tipo].custo, 0));
    this.receita -= this.manutencao;
    this.dinheiro += this.receita / D.SEG_POR_MES * dt;
  }

  // ───────── cidades
  lotear(c) {
    const v = [];
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) {
      const x = c.x + a * 4 - 1, z = c.z + b * 4 - 1, d = Math.hypot(a, b);
      if (d * 4 > c.r) continue;
      let ok = true;
      for (let dz = 0; dz < 3 && ok; dz++) for (let dx = 0; dx < 3; dx++) if (!dentro(x + dx, z + dz) || this.mundo.base[idx(x + dx, z + dz)] !== c.y) { ok = false; break; }
      if (ok) v.push({ x, z, d: d + hash2(a, b, c.x) * 0.8 });
    }
    c.vagas = v.sort((p, q) => p.d - q.d);
    c.popMax = v.length * 0.55 * D.PREDIOS[3].cap;
  }
  capacidade(c) { return c.lotes.reduce((s, l) => s + D.PREDIOS[l.t].cap, 0); }
  novoLote(c) {
    const v = c.vagas.find((q) => !c.lotes.some((l) => l.x === q.x && l.z === q.z) && !(q.seco > this.t) && this.agua.w[idx(q.x + 1, q.z + 1)] < 0.1);
    if (!v) return false;
    for (let dz = -1; dz <= 3; dz++) for (let dx = -1; dx <= 3; dx++) {
      if (!dentro(v.x + dx, v.z + dz)) continue;
      const i = idx(v.x + dx, v.z + dz); if (this.h[i] !== c.y || this.dono[i]) continue;
      const rua = dx < 0 || dz < 0 || dx > 2 || dz > 2;
      if (!rua) this.ocup[i] = 2;
      if (!rua || !this.ocup[i]) this.sup[i] = rua ? T.ASFALTO : T.CALCADA;
      this.matarArvore(i); this.sujar(i);
    }
    c.lotes.push({ x: v.x, z: v.z, d: v.d, t: 0, v: Math.floor(hash2(v.x, v.z, 9) * 12), agua: 0 });
    this.versaoObjetos++; return true;
  }
  crescer(c) {
    if (this.capacidade(c) * 0.94 > c.pop) return;
    // alterna entre ocupar terreno novo e verticalizar o centro
    let tMax = 0; D.PREDIOS.forEach((p, k) => { if (c.pop >= p.pop) tMax = k; });
    const sobe = c.lotes.filter((l) => l.t < tMax).sort((p, q) => (p.d + p.t * 1.7) - (q.d + q.t * 1.7))[0];
    if (sobe && (sobe.d < 1.2 + c.lotes.length * 0.03 || !this.novoLote(c))) { sobe.t++; this.versaoObjetos++; } else if (!sobe) this.novoLote(c);
  }
  viverCidades(dt) {
    for (const c of this.cidades) {
      const w = this.agua.w;
      for (const l of [...c.lotes]) {
        const prof = w[idx(l.x + 1, l.z + 1)];
        l.agua = prof > 0.5 ? l.agua + dt : Math.max(0, l.agua - dt);
        if (l.agua > 5) {
          c.lotes.splice(c.lotes.indexOf(l), 1);
          const v = c.vagas.find((q) => q.x === l.x && q.z === l.z); if (v) v.seco = this.t + 60;
          for (let dz = 0; dz < 3; dz++) for (let dx = 0; dx < 3; dx++) this.ocup[idx(l.x + dx, l.z + dz)] = 0;
          const perde = Math.min(c.pop, D.PREDIOS[l.t].cap * 0.8), multa = [0.5, 1.5, 5, 15][l.t];
          c.pop -= perde; this.dinheiro -= multa; this.versaoObjetos++;
          if (!(c.avisoAgua > this.t)) { c.avisoAgua = this.t + 20; this.avisar('perigo', `${c.nome} está alagada! Você paga indenização por cada prédio perdido.`, { x: c.x, z: c.z }); }
        }
      }
      if (c.ligada) {
        c.satisf += (c.atendida - c.satisf) * dt * (c.atendida < c.satisf ? 0.05 : 0.03);
        const mesF = dt / D.SEG_POR_MES;
        if (c.satisf > 0.75) c.pop += c.pop * 0.13 * ((c.satisf - 0.75) / 0.25) * mesF * Math.max(0, 1 - c.pop / c.popMax) * (c.lotes.length ? 1 : 0);
        else if (c.satisf < 0.6) c.pop -= c.pop * 0.08 * ((0.6 - c.satisf) / 0.6) * mesF;
      }
      this.crescer(c);
      const e = D.eraDe(c.pop);
      if (e > c.era) this.avisar('bom', `${c.nome} agora é: ${D.ERAS[e].nome}!`, { x: c.x, z: c.z, som: 'nivel' });
      c.era = e;
    }
    // mata submersa morre
    if (this.passos % 50 === 0) for (const [i, k] of this.arvoreEm) if (!this.morta[k] && this.agua.w[i] > 1.2) { this.morta[k] = 1; this.versaoArvores++; }
  }
  popLuz() { return this.cidades.reduce((s, c) => s + (c.ligada ? c.pop * c.atendida : 0), 0); }
  popTotal() { return this.cidades.reduce((s, c) => s + c.pop, 0); }

  // ───────── missões e metas sem fim
  novaMeta() {
    const k = this.metasFeitas, tipo = k % 3, sig = (v) => { const e = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.ceil(v / e) * e; };
    if (tipo === 0) { const v = sig(Math.max(110000, this.popLuz() * 1.15)); return { tipo, v, txt: `Alcance ${v.toLocaleString('pt-BR')} pessoas com luz`, premio: 40 + k * 6 }; }
    if (tipo === 1) { const v = sig(Math.max(40, this.geracao * 1.2)); return { tipo, v, txt: `Gere ${v} MW ao mesmo tempo`, premio: 40 + k * 6 }; }
    return { tipo, v: Math.min(12, 3 + Math.floor(k / 3)), txt: `Passe ${Math.min(12, 3 + Math.floor(k / 3))} meses sem apagão`, premio: 40 + k * 6, de: this.mesAbs };
  }
  missaoAtual() { return this.missao < D.MISSOES.length ? D.MISSOES[this.missao] : this.meta; }
  verMissoes() {
    if (this.missao < D.MISSOES.length) {
      const m = D.MISSOES[this.missao];
      if (m.feito(this)) { this.dinheiro += m.premio; this.missao++; this.avisar('bom', `Missão cumprida: ${m.txt}. +R$ ${m.premio} mi`, { som: 'missao' }); }
    } else {
      if (!this.meta) this.meta = this.novaMeta();
      const m = this.meta, ok = m.tipo === 0 ? this.popLuz() >= m.v : m.tipo === 1 ? this.geracao >= m.v : Math.min(this.mesesSemApagao, this.mesAbs - m.de) >= m.v;
      if (ok) { this.dinheiro += m.premio; this.metasFeitas++; this.avisar('bom', `Meta cumprida: ${m.txt}. +R$ ${m.premio} mi`, { som: 'missao' }); this.meta = this.novaMeta(); }
    }
    while (this.nivel < D.NIVEIS.length - 1 && this.popLuz() >= D.NIVEIS[this.nivel + 1]) { this.nivel++; this.avisar('bom', `Companhia nível ${this.nivel}! Liberado: ${D.NIVEL_ABRE[this.nivel]}.`, { som: 'nivel' }); }
  }

  // ───────── laço: um passo = 0,1 s de jogo
  passo() {
    this.t += DT; this.passos++;
    this.clima(); this.tocarObras(DT); this.operarComportas(DT);
    for (const u of this.turbinas) this.passarAgua(u);
    this.agua.passo();
    if (this.passos % 5 === 0) { this.despachar(DT * 5); this.erosao(DT * 5); this.viverCidades(DT * 5); this.verMissoes(); }
    if (this.passos % 50 === 0) {
      const b = this.barragens[0];
      this.hist.push({ g: this.geracao, d: this.demanda, q: this.agua.vazao, n: b ? lim(((this.nivelMontante(b, b.L / 2) ?? b.fundo) - b.fundo) / (b.crista - b.fundo), 0, 1.1) : 0 });
      if (this.hist.length > 144) this.hist.shift();
    }
  }

  // ───────── salvar
  salvar() {
    const cel = []; const base = this.mundo.base, topo = this.mundo.topo;
    for (let i = 0; i < N; i++) if (this.h[i] !== base[i] || this.mat[i] || this.sup[i] !== topo[i] || this.dono[i] || this.ocup[i]) cel.push(i, Math.round(this.h[i] * 100) / 100, this.mat[i], this.sup[i], this.alvo[i], this.dono[i], this.ocup[i]);
    const a16 = (f, e, o = 0) => { const u = new Uint16Array(N); for (let i = 0; i < N; i++) u[i] = lim(Math.round((f[i] + o) * e), 0, 65535); return b64(new Uint8Array(u.buffer)); };
    const k = ['t', 'passos', 'dinheiro', 'nivel', 'missao', 'meta', 'metasFeitas', 'turbinas', 'comportas', 'renovaveis', 'linhas', 'prox', 'anoFator', 'cheia', 'mesVisto', 'mesesSemApagao', 'apagaoNoMes', 'hist'];
    const o = { v: 1, semente: this.mundo.semente, cel, w: a16(this.agua.w, 500), fx: a16(this.agua.fx, 400, 80), fz: a16(this.agua.fz, 400, 80), vz: this.agua.vazao, morta: b64(this.morta) };
    for (const n of k) o[n] = this[n];
    o.barragens = this.barragens.map((b) => ({ ...b, obra: null, emObra: !!b.obra }));
    o.cidades = this.cidades.map(({ vagas, ...c }) => c);
    return o;
  }
  carregar(o) {
    for (let k = 0; k < o.cel.length; k += 7) { const i = o.cel[k]; this.h[i] = o.cel[k + 1]; this.mat[i] = o.cel[k + 2]; this.sup[i] = o.cel[k + 3]; this.alvo[i] = o.cel[k + 4]; this.dono[i] = o.cel[k + 5]; this.ocup[i] = o.cel[k + 6]; }
    const ler = (s, f, e, d = 0) => { const u = new Uint16Array(deb64(s).buffer); for (let i = 0; i < N; i++) f[i] = u[i] / e - d; };
    ler(o.w, this.agua.w, 500); ler(o.fx, this.agua.fx, 400, 80); ler(o.fz, this.agua.fz, 400, 80);
    this.agua.vazao = o.vz; this.morta.set(deb64(o.morta));
    for (const n of ['t', 'passos', 'dinheiro', 'nivel', 'missao', 'meta', 'metasFeitas', 'turbinas', 'comportas', 'renovaveis', 'linhas', 'prox', 'anoFator', 'cheia', 'mesVisto', 'mesesSemApagao', 'apagaoNoMes', 'hist', 'barragens']) this[n] = o[n];
    this.cidades.forEach((c, k) => { const vagas = c.vagas; Object.assign(c, o.cidades[k]); c.vagas = vagas; });
    for (const b of this.barragens) if (b.emObra) { this.enfileirar(b); this.fecharFila(b); }
  }
}
function b64(u) { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }
function deb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
