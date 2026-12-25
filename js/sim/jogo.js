// Estado e regras do jogo. Não importa three.js: roda igual no navegador e nos testes em Node.
import { Mundo, NX, NZ, idx, prng, hash2, T, LOTE, PASSO_LOTE } from './mundo.js';
import { Agua, DT, SEM_TETO } from './agua.js';
import * as D from '../dados.js';

const N = NX * NZ;
const dentro = (x, z) => x >= 0 && z >= 0 && x < NX && z < NZ;
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const MAT_POR_ID = Object.fromEntries(Object.entries(D.MATERIAIS).map(([k, m]) => [m.id, k]));
const EROSAO = [0, D.MATERIAIS.terra.erosao, D.MATERIAIS.rocha.erosao, 0, 1.2], MAT_BLOCO = [0, 1, 2, 3, 1];
const NATURAL = { [T.GRAMA]: 1, [T.TERRA]: 1, [T.ROCHA]: 2, [T.AREIA]: 8, [T.ASFALTO]: 2, [T.CALCADA]: 2, [T.SECO]: 1 };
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
    this.vox = new Map();             // coluna -> Map(y -> bloco): blocos colocados; os com y >= h estão soltos no ar
    this.mudou = new Set(); this.voxMudou = new Set(); this.mortasNovas = [];  // para a rede
    this.jogadores = {}; this.mochilas = {}; this.blocosPostos = 0;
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
    this.adufas = []; this.sirenes = []; this.tuneis = []; this.adufaEm = new Map(); // comportas avulsas, sirenes e túneis em obra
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
    this.mudou.add(i);
    const x = i % NX, z = (i / NX) | 0;
    for (const [a, b] of [[x, z], [x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]])
      if (dentro(a, b)) this.sujos.add(((b / CHUNK) | 0) * 100 + ((a / CHUNK) | 0));
  }
  matarArvore(i) { const k = this.arvoreEm.get(i); if (k !== undefined && !this.morta[k]) { this.morta[k] = 1; this.mortasNovas.push(k); this.versaoArvores++; return true; } return false; }
  arvoreViva(i) { const k = this.arvoreEm.get(i); return k !== undefined && !this.morta[k]; }
  por(i, alt, mat) {
    const v = this.vox.get(i), h0 = this.h[i];
    if (v) { const a = Math.min(h0, alt), b = Math.max(h0, alt); for (const y of [...v.keys()]) if (y >= a && y < b) v.delete(y); this.voxMudou.add(i); }
    this.h[i] = alt; if (mat !== undefined) this.mat[i] = mat; this.er[i] = 0; this.matarArvore(i); this.assentar(i);
  }

  // ───────── blocos (o mundo é coluna + blocos soltos)
  tipoEm(i, y) { // que bloco existe em (i, y); 0 = ar
    const v = this.vox.get(i)?.get(y); if (v) return v; if (y >= this.h[i] || y < 0) return 0;
    const b = this.mundo.base[i], m = this.mat[i]; if (m && y >= b) return MAT_BLOCO[m];
    if (y === b - 1) return NATURAL[this.sup[i]]; return b - y > 3 || this.sup[i] === T.ROCHA ? 2 : 1;
  }
  solido(x, y, z) { if (y < 0) return true; if (!dentro(x, z)) return true; const i = idx(x, z); return y < this.h[i] || !!this.vox.get(i)?.has(y); }
  topoDe(i) { const t = this.agua.tampa[i]; return t > this.h[i] && !this.adufaEm.has(i) ? t : this.h[i]; } // superfície vista de cima, mesmo com túnel embaixo
  oco(i) { return this.agua.teto[i] < SEM_TETO; }
  assentar(i, quieto = false) { // blocos soltos encostados no topo passam a fazer parte da coluna; recalcula o teto da água
    const v = this.vox.get(i); let te = SEM_TETO, ta = 0;
    if (v) {
      if (Number.isInteger(this.h[i]) && !this.adufaEm.has(i)) while (v.has(this.h[i])) this.h[i]++;
      for (const y of v.keys()) if (y >= this.h[i]) { te = Math.min(te, y); ta = Math.max(ta, y + 1); }
      if (!v.size) this.vox.delete(i);
    }
    const g = this.adufaEm.get(i); if (g) { const c = g.a.cel[g.k]; te = Math.min(te, c.c + g.a.abertura * (c.t - c.c)); ta = Math.max(ta, c.t); }
    this.agua.teto[i] = te; this.agua.tampa[i] = ta; if (!quieto) this.sujar(i);
  }
  bloqueado(i) { return !!this.ocup[i] || !Number.isInteger(this.h[i]) || this.ehComporta(i); }
  porBloco(i, y, t) {
    if (this.tipoEm(i, y) || this.bloqueado(i) || y < 1 || y > 110) return false;
    let v = this.vox.get(i); if (!v) this.vox.set(i, v = new Map());
    v.set(y, t); this.voxMudou.add(i); this.er[i] = 0; const b = this.mundo.base[i]; if (y >= b && y <= b + 3) this.matarArvore(i); this.assentar(i); return true;
  }
  tirarBloco(i, y) {
    const t = this.tipoEm(i, y); if (!t || y < 1 || this.bloqueado(i)) return 0;
    this.vazar(i, y, y + 1); return t === 11 ? 1 : t;
  }
  vazar(i, y0, y1) { // abre o vão [y0, y1) na coluna; o que está acima fica suspenso, como no Minecraft
    let v = this.vox.get(i); const h = this.h[i], b = this.mundo.base[i];
    if (y0 < h) {
      const cima = []; for (let k = y1; k < h; k++) cima.push([k, !v?.has(k) && !this.mat[i] && k === b - 1 && this.sup[i] === T.GRAMA ? 11 : this.tipoEm(i, k)]);
      if (cima.length && !v) this.vox.set(i, v = new Map()); for (const [k, q] of cima) v.set(k, q);
      this.h[i] = y0; if (y0 <= b && !this.dono[i]) this.mat[i] = 0;
    }
    if (v) for (let k = y0; k < y1; k++) v.delete(k);
    if (y0 <= b + 3 && y1 >= b) this.matarArvore(i); this.voxMudou.add(i); this.er[i] = 0; this.assentar(i);
  }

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
      if (q < 1) fundo = Math.min(fundo, this.dono[i] ? this.mundo.base[i] : this.topoDe(i));
      let alt = crista;
      if (q > m.meia) { const tal = p > 0 ? m.jus : m.mon; if (!tal) continue; alt = Math.floor(crista - (q - m.meia) / tal); }
      if (alt <= this.topoDe(i)) { if (q <= m.meia) plano.set(i, -1); continue; }
      if (this.oco(i)) { r.erro = 'Há um túnel ou blocos soltos no caminho'; continue; }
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
      if (this.topoDe(i) < nivel && (!melhor || this.h[i] < this.h[melhor])) melhor = i;
      break;
    }
    r.volAgua = 0; r.vaza = false;
    if (melhor != null) { fila.push(melhor); vis[melhor] = 1; }
    while (fila.length) {
      const i = fila.pop(), x = i % NX, z = (i / NX) | 0;
      r.alagadas.push(i); r.volAgua += nivel - this.h[i] - this.agua.w[i] * 0.5;
      if (z === NZ - 1) { r.vaza = true; break; }
      const v = (a, b) => { if (!dentro(a, b)) return; const j = idx(a, b); if (vis[j] || plano.has(j) || this.topoDe(j) >= nivel) return; vis[j] = 1; fila.push(j); };
      v(x + 1, z); v(x - 1, z); v(x, z + 1); v(x, z - 1);
    }
    r.nivel = nivel;
    if (r.vaza) { r.erro = 'A água escapa pelos lados: apoie as pontas em terreno mais alto'; r.alagadas = []; }
    for (const c of this.cidades) if (c.lotes.some((l) => vis[idx(l.x + 3, l.z + 3)]) && !r.vaza) r.cidades.push(c.nome);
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
    for (const c of pl.celulas) { this.alvo[c.i] = c.alvo; this.dono[c.i] = b.id + 1; this.mudou.add(c.i); }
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
      b.cred = (b.cred || 0) + dt * Math.max(45, b.obraTotal / 35) * this.ritmoObra(b);
      while (b.cred >= 1 && b.obraK < b.obra.length) {
        b.cred--; const v = b.obra[b.obraK++], i = v % N, y = (v - i) / N;
        b.ult = v; if (this.h[i] < y) this.por(i, y, this.mat[i] === 3 && this.h[i] > this.mundo.base[i] ? 3 : D.MATERIAIS[b.material].id);
      }
      if (b.obraK >= b.obra.length) { b.obra = null; b.pronta = true; b.rompida = false; this.versaoObjetos++; this.avisar('bom', `${b.nome} pronta. O reservatório começou a encher.`, { som: 'pronto' }); }
    }
  }
  ritmoObra(b) { // quem está perto ajuda; sem jogadores (testes) a obra anda no ritmo normal
    const js = Object.values(this.jogadores); if (!js.length) return 1;
    const mx = (b.a.x + b.b.x) / 2, mz = (b.a.z + b.b.z) / 2, n = js.filter((p) => Math.hypot(p.x - mx, p.z - mz) < b.L / 2 + 16).length; b.ajuda = n;
    return n ? 1 + (n - 1) * 0.5 : 0.5;
  }
  danos(b) { let d = 0; for (let i = 0; i < N; i++) if (this.dono[i] === b.id + 1 && this.alvo[i] > this.h[i] && !this.ehComporta(i)) d += this.alvo[i] - this.h[i]; return d; }
  custoReparo(b) { return Math.round(this.danos(b) * D.MATERIAIS[b.material].custo * 13) / 10; }
  reparar(b) { if (b.obra || !this.pagar(this.custoReparo(b))) return; this.enfileirar(b); this.fecharFila(b); b.pronta = false; }
  fecharFila(b) { b.obra = b.obra.filter((v) => !this.ehComporta(v % N)); b.obraTotal = b.obra.length; }
  ehComporta(i) { return this.comportas.some((c) => c.eixo.includes(i)); }

  erosao(dt) {
    const { h, mat, dono, vox } = this, { w, fx, fz } = this.agua, base = this.mundo.base;
    for (let i = NX; i < N; i++) {
      if (w[i] < 0.1 || h[i] <= base[i] + 1) continue;
      const top = vox.get(i)?.get(h[i] - 1), e = top ? D.BLOCOS[top].ero : EROSAO[mat[i]]; if (!e) continue;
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
        this.er[i] = 0; h[i] -= 1; if (top) { vox.get(i).delete(h[i]); this.voxMudou.add(i); } this.assentar(i);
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
    for (const i of pl.muro) { this.mat[i] = 3; this.sujar(i); } for (const { i } of pl.calha) this.vox.delete(i);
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

  // ───────── túneis
  planejarTunel(a, b, tam) {
    const d = D.TUNEIS[tam], g = this.geometria(a, b), r = { a, b, tam, cel: [], vol: 0, custo: 0, L: g.L, erro: null }, meia = d.l === 1 ? 0.71 : d.l / 2;
    if (g.L < 3) { r.erro = 'Marque a saída mais longe'; return r; }
    if (g.L > 130) { r.erro = 'Comprido demais (máximo 520 m)'; return r; }
    if (Math.min(a.y, b.y) < 1) { r.erro = 'Fundo demais'; return r; }
    const l = []; for (let z = Math.floor(Math.min(a.z, b.z)) - 2; z <= Math.max(a.z, b.z) + 2; z++) for (let x = Math.floor(Math.min(a.x, b.x)) - 2; x <= Math.max(a.x, b.x) + 2; x++) {
      if (!dentro(x, z)) continue; const q = this.local({ a, ...g }, x, z); if (q.t < -0.5 || q.t > g.L + 0.5 || Math.abs(q.p) > meia) continue;
      const i = idx(x, z), y = Math.round(a.y + (b.y - a.y) * lim(q.t / g.L, 0, 1)); if (this.topoDe(i) <= y) continue;
      if (this.dono[i]) { r.erro = 'Passe pela rocha, ao lado da barragem'; continue; } if (this.ocup[i]) { r.erro = 'Há uma construção no caminho'; continue; }
      if (this.h[i] < y) { r.erro = 'Cruza outra escavação'; continue; }
      let n = 0; for (let k = y; k < y + d.h; k++) if (this.tipoEm(i, k)) n++; if (n) { l.push([a.y <= b.y ? q.t : -q.t, i, y]); r.vol += n; }
    }
    l.sort((p, q) => p[0] - q[0]); for (const [, i, y] of l) r.cel.push(i, y); r.custo = Math.round(r.vol * D.CUSTO.tunel * 100) / 100;
    if (!r.erro && !r.vol) r.erro = 'Não há nada para escavar entre os dois pontos'; return r;
  }
  construirTunel(pl) {
    if (pl.erro) { this.avisar('erro', pl.erro); return null; } if (this.tuneis.length > 5) { this.avisar('erro', 'Espere os outros túneis terminarem'); return null; }
    if (!this.pagar(pl.custo)) return null; const t = { id: 'V' + this.prox++, h: D.TUNEIS[pl.tam].h, cel: pl.cel, k: 0, n: pl.cel.length, x: pl.a.x, y: pl.a.y, z: pl.a.z }; this.tuneis.push(t); return t;
  }
  escavarTuneis(dt) {
    for (const t of [...this.tuneis]) {
      t.cred = (t.cred || 0) + dt * Math.max(10, t.n / 40);
      while (t.cred >= 1 && t.k < t.n) { t.cred--; const i = t.cel[t.k], y = t.cel[t.k + 1]; t.k += 2; if (!this.bloqueado(i) && !this.dono[i]) this.vazar(i, y, y + t.h); t.x = i % NX; t.y = y; t.z = (i / NX) | 0; }
      if (t.k >= t.n) { this.tuneis.splice(this.tuneis.indexOf(t), 1); this.avisar('bom', 'Túnel aberto de ponta a ponta.', { som: 'pronto', x: t.x, z: t.z }); }
    }
  }

  // ───────── comportas avulsas: fecham túneis e canais. Na água, são um teto que sobe e desce.
  planejarAdufa(x, y, z) {
    if (!dentro(x, z) || y < 1 || this.solido(x, y, z)) return { erro: 'Mire no vão do túnel ou do canal' };
    let m = null; for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const cel = [[x, z]], borda = []; for (const s of [1, -1]) { let k = 1; while (k < 9 && dentro(x + dx * s * k, z + dz * s * k) && !this.solido(x + dx * s * k, y, z + dz * s * k)) { cel.push([x + dx * s * k, z + dz * s * k]); k++; } const X = x + dx * s * k, Z = z + dz * s * k; if (k < 9 && dentro(X, Z)) borda.push([X, Z]); }
      if (borda.length === 2 && cel.length <= 8 && (!m || cel.length < m.cel.length)) m = { cel, borda, dir: [dz, dx] };
    }
    if (!m) return { erro: 'Precisa de parede dos dois lados (vão de até 8 blocos)' };
    let margem = 99; for (const [a, b] of m.borda) { let k = y; while (k < y + 9 && this.solido(a, k, b)) k++; margem = Math.min(margem, k); }
    const cel = []; let area = 0; for (const [a, b] of m.cel) {
      const i = idx(a, b), c = this.h[i], te = this.agua.teto[i]; if (this.ocup[i] || !Number.isInteger(c)) return { erro: 'Lugar ocupado' };
      if (te <= y) return { erro: 'O chão aqui está solto: feche o vão de baixo antes' }; const t = te < SEM_TETO ? te : margem;
      if (t - c < 1 || t - c > 12) return { erro: 'Vão alto demais (máximo 12 blocos)' }; cel.push({ i, c, t }); area += t - c;
    }
    return { x, y, z, cel, dir: m.dir, larg: cel.length, alt: Math.max(...cel.map((q) => q.t - q.c)), custo: Math.round((D.CUSTO.adufa + area * D.CUSTO.adufaArea) * 10) / 10 };
  }
  construirAdufa(pl) {
    if (pl.erro) { this.avisar('erro', pl.erro); return null; } if (!this.pagar(pl.custo)) return null;
    const mx = pl.cel.reduce((s, q) => s + q.i % NX, 0) / pl.cel.length, mz = pl.cel.reduce((s, q) => s + ((q.i / NX) | 0), 0) / pl.cel.length, c = Math.min(...pl.cel.map((q) => q.c));
    const o = { id: 'G' + this.prox++, x: mx, z: mz, y: c, alt: pl.alt, cel: pl.cel, dir: pl.dir, abertura: 0, alvo: 0, modo: 'manual', limite: c + pl.alt, custo: pl.custo, alta: null, baixa: null };
    this.adufas.push(o); for (const q of o.cel) { this.ocup[q.i] = 1; this.matarArvore(q.i); this.mudou.add(q.i); } this.religarAdufas(); this.versaoObjetos++; return o;
  }
  religarAdufas() { const v = [...this.adufaEm.keys()]; this.adufaEm.clear(); for (const a of this.adufas) a.cel.forEach((c, k) => this.adufaEm.set(c.i, { a, k })); for (const i of new Set([...v, ...this.adufaEm.keys()])) this.assentar(i, true); }
  nivelEm(x, z, r = 0) { let n = null; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (dentro(x + a, z + b)) { const i = idx(x + a, z + b); if (this.agua.w[i] > 0.15) n = Math.max(n ?? 0, this.h[i] + this.agua.w[i]); } return n; }
  operarAdufas(dt) {
    for (const a of this.adufas) {
      const l = [1, -1].map((s) => { let n = null; for (let k = 1; k <= 3; k++) { const q = this.nivelEm(Math.round(a.x) + a.dir[0] * s * k, Math.round(a.z) + a.dir[1] * s * k); if (q != null) n = Math.max(n ?? 0, q); } return n; });
      a.alta = l[0] == null ? l[1] : l[1] == null ? l[0] : Math.max(l[0], l[1]); a.baixa = l[0] == null || l[1] == null ? null : Math.min(l[0], l[1]);
      if (a.modo === 'montante') a.alvo = a.alta == null ? 0 : lim((a.alta - a.limite) / 0.6, 0, 1); else if (a.modo === 'jusante') a.alvo = a.baixa == null ? 1 : lim(1 - (a.baixa - a.limite) / 0.6, 0, 1);
      const antes = a.abertura; a.abertura += lim(a.alvo - a.abertura, -dt * 0.25, dt * 0.25); if (a.abertura !== antes) for (const c of a.cel) this.assentar(c.i, true);
    }
  }

  // ───────── sirenes: uma régua na água mais próxima e um alarme quando ela passa da marca
  planejarSirene(x, z) {
    if (!dentro(x, z)) return { erro: 'Fora do mapa' }; const i = idx(x, z);
    if (this.ocup[i] || this.sup[i] === T.ASFALTO || !Number.isInteger(this.h[i])) return { erro: 'Lugar ocupado' }; if (!this.oco(i) && this.agua.w[i] > 0.1) return { erro: 'Ponha em terra firme, perto da água' };
    let m = null, dm = 15; for (let b = -14; b <= 14; b++) for (let a = -14; a <= 14; a++) { const d = Math.hypot(a, b); if (d < dm && dentro(x + a, z + b)) { const k = idx(x + a, z + b); if (this.agua.w[k] > 0.3 && !this.oco(k)) { dm = d; m = { x: x + a, z: z + b }; } } }
    const s = m || { x, z }, n = m && this.nivelEm(s.x, s.z), fundo = this.topoDe(idx(s.x, s.z)); return { x, z, y: this.topoDe(i), sx: s.x, sz: s.z, fundo, nivel: n, limite: Math.round((n == null ? fundo + 0.5 : n + 1.5) * 4) / 4, custo: D.CUSTO.sirene };
  }
  construirSirene(pl) {
    if (pl.erro) { this.avisar('erro', pl.erro); return null; } if (this.sirenes.length >= 40) { this.avisar('erro', 'Limite de 40 sirenes'); return null; } if (!this.pagar(pl.custo)) return null;
    const { erro, custo, ...q } = pl, s = { id: 'S' + this.prox++, ...q, ativa: false, muda: false }, i = idx(s.x, s.z); this.sirenes.push(s); this.ocup[i] = 1; this.matarArvore(i); this.mudou.add(i); this.versaoObjetos++; return s;
  }
  verSirenes() {
    for (const s of this.sirenes) {
      s.nivel = this.nivelEm(s.sx, s.sz, 1); const liga = s.nivel != null && s.nivel > s.limite - (s.ativa ? 0.4 : 0);
      if (liga && !s.ativa) this.avisar('perigo', `Sirene: a água passou de ${Math.round((s.limite - s.fundo) * 4)} m na régua!`, { x: s.x, z: s.z, som: 'sirene' }); if (!liga) s.muda = false; s.ativa = liga;
    }
  }

  // ───────── turbinas
  planejarTurbina(x, z, tipo) {
    const b = this.barragemEm(x, z), def = D.TURBINAS[tipo];
    if (!b) return this.planejarTurbinaLivre(x, z, tipo);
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
  // parede feita à mão, ou cachoeira: procura água alta de um lado e saída baixa do outro
  planejarTurbinaLivre(x, z, tipo) {
    const def = D.TURBINAS[tipo], w = this.agua.w; let m = null;
    for (const [dx, dz] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
      let a = null; for (let k = 0; k < 24; k++) { const X = x - dx * k, Z = z - dz * k; if (!dentro(X, Z)) break; if (w[idx(X, Z)] > 0.6) { a = { x: X, z: Z }; break; } }
      if (!a) continue; const sup = this.h[idx(a.x, a.z)] + w[idx(a.x, a.z)];
      let k = 0; while (k < 24 && dentro(x + dx * (k + 1), z + dz * (k + 1)) && this.topoDe(idx(x + dx * (k + 1), z + dz * (k + 1))) >= sup - 2) k++;
      const ponto = (n) => ({ x: x + dx * (k + n), z: z + dz * (k + n) }), tomada = { x: a.x - dx * 2, z: a.z - dz * 2 }, casa = ponto(3), fuga = ponto(7);
      if (![tomada, casa, fuga].every((q) => dentro(q.x - 3, q.z - 3) && dentro(q.x + 3, q.z + 3))) continue;
      const f = idx(fuga.x, fuga.z), queda = sup - this.h[f] - w[f]; if (queda < 1.6 || (m && m.queda >= queda)) continue;
      const pad = []; let livre = true; for (let q = -2; q <= 1; q++) for (let p = -2; p <= 1; p++) { const i = idx(casa.x + p, casa.z + q); if (this.ocup[i] || this.dono[i]) livre = false; pad.push(i); }
      if (!livre) continue; const fq = this.fatorQueda(def, queda);
      m = { b: null, t: 0, tipo, tomada, casa, fuga, pad, y: Math.round(this.h[f]) + 1, queda, dir: [dx, dz], mw: this.potencia(def.q, queda, def.eta * fq), custo: def.custo, aviso: fq < 0.7 ? `Queda de ${Math.round(queda * 4)} m fora da faixa ideal da ${def.nome}` : null };
    }
    return m || { erro: 'Precisa de água alta de um lado da parede e saída baixa do outro' };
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
    const u = { id: 'T' + this.prox++, tipo: pl.tipo, barragem: pl.b ? pl.b.id : null, t: pl.t, tomada: pl.tomada, casa: pl.casa, fuga: pl.fuga, y: pl.y, pad: pl.pad, rot: pl.b ? Math.atan2(pl.b.px, pl.b.pz) : Math.atan2(pl.dir[0], pl.dir[1]), modo: 'auto', manual: 1, abertura: 0, mw: 0, q: 0, queda: 0, x: pl.casa.x, z: pl.casa.z };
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
      const i = idx(x + dx, z + dz); if (this.ocup[i] || this.dono[i] || this.sup[i] === T.ASFALTO) return { erro: 'Lugar ocupado' }; if (this.oco(i)) return { erro: 'Há um túnel aqui embaixo' };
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
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dentro(x + dx, z + dz)) { const i = idx(x + dx, z + dz); if (!this.ocup[i] && !this.dono[i] && !this.oco(i) && this.sup[i] !== T.ASFALTO) cel.push(i); }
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
    else if (tirar(this.adufas)) { for (const q of o.cel) { this.ocup[q.i] = 0; this.mudou.add(q.i); } this.religarAdufas(); this.dinheiro += o.custo * 0.4; }
    else if (tirar(this.sirenes)) { const i = idx(o.x, o.z); this.ocup[i] = 0; this.mudou.add(i); this.dinheiro += D.CUSTO.sirene * 0.4; }
    else if (tirar(this.linhas)) this.dinheiro += o.custo * 0.4;
    else if (tirar(this.comportas)) { for (const i of o.eixo) this.por(i, o.crista, 3); }
    else if (this.barragens.includes(o)) {
      if (this.turbinas.some((u) => u.barragem === o.id)) { this.avisar('erro', 'Retire antes as turbinas desta barragem'); return; }
      tirar(this.barragens); this.comportas = this.comportas.filter((c) => c.barragem !== o.id);
      for (let i = 0; i < N; i++) if (this.dono[i] === o.id + 1) { this.dono[i] = 0; this.alvo[i] = 0; this.por(i, this.mundo.base[i], 0); }
    }
    for (const i of [...(o.pad || []), ...(o.cel || [])]) if (Number.isInteger(i)) this.mudou.add(i); this.versaoObjetos++;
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
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
      const x = c.x + a * PASSO_LOTE - 3, z = c.z + b * PASSO_LOTE - 3, d = Math.hypot(a, b);
      if (d * PASSO_LOTE > c.r) continue;
      let ok = true;
      for (let dz = 0; dz < LOTE && ok; dz++) for (let dx = 0; dx < LOTE; dx++) if (!dentro(x + dx, z + dz) || this.mundo.base[idx(x + dx, z + dz)] !== c.y) { ok = false; break; }
      if (ok) v.push({ x, z, d: d + hash2(a, b, c.x) * 0.8 });
    }
    c.vagas = v.sort((p, q) => p.d - q.d);
    c.popMax = v.length * 0.55 * D.PREDIOS[3].cap;
  }
  capacidade(c) { return c.lotes.reduce((s, l) => s + D.PREDIOS[l.t].cap, 0); }
  terrenoLivre(c, q) { for (let dz = 0; dz < LOTE; dz++) for (let dx = 0; dx < LOTE; dx++) { const i = idx(q.x + dx, q.z + dz); if (this.h[i] !== c.y || this.vox.has(i) || this.ocup[i]) return false; } return true; }
  novoLote(c) {
    const v = c.vagas.find((q) => !c.lotes.some((l) => l.x === q.x && l.z === q.z) && !(q.seco > this.t) && this.agua.w[idx(q.x + 3, q.z + 3)] < 0.1 && this.terrenoLivre(c, q));
    if (!v) return false;
    for (let dz = -2; dz <= LOTE + 1; dz++) for (let dx = -2; dx <= LOTE + 1; dx++) {
      if (!dentro(v.x + dx, v.z + dz)) continue;
      const i = idx(v.x + dx, v.z + dz); if (this.h[i] !== c.y || this.dono[i]) continue;
      const rua = dx < 0 || dz < 0 || dx >= LOTE || dz >= LOTE;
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
    if (sobe && (sobe.d < 1.2 + c.lotes.length * 0.08 || !this.novoLote(c))) { sobe.t++; this.versaoObjetos++; } else if (!sobe) this.novoLote(c);
  }
  viverCidades(dt) {
    for (const c of this.cidades) {
      const w = this.agua.w;
      for (const l of [...c.lotes]) {
        const prof = w[idx(l.x + 3, l.z + 3)];
        l.agua = prof > 0.5 ? l.agua + dt : Math.max(0, l.agua - dt);
        if (l.agua > 5) {
          c.lotes.splice(c.lotes.indexOf(l), 1);
          const v = c.vagas.find((q) => q.x === l.x && q.z === l.z); if (v) v.seco = this.t + 60;
          for (let dz = 0; dz < LOTE; dz++) for (let dx = 0; dx < LOTE; dx++) { const i = idx(l.x + dx, l.z + dz); this.ocup[i] = 0; this.mudou.add(i); }
          const avisada = this.sirenes.some((s) => s.ativa && Math.hypot(s.x - c.x, s.z - c.z) < c.r + 20), perde = Math.min(c.pop, D.PREDIOS[l.t].cap * (avisada ? 0.4 : 0.8)), multa = [1.4, 4, 13, 40][l.t] * (avisada ? 0.5 : 1); // sirene dá tempo de evacuar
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
    if (this.passos % 50 === 0) for (const [i, k] of this.arvoreEm) if (!this.morta[k] && this.h[i] + this.agua.w[i] > this.mundo.base[i] + 1.2 && !this.oco(i)) this.matarArvore(i);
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
    this.clima(); this.tocarObras(DT); this.escavarTuneis(DT); this.operarComportas(DT); this.operarAdufas(DT);
    for (const u of this.turbinas) this.passarAgua(u);
    this.agua.passo();
    if (this.passos % 5 === 0) { this.despachar(DT * 5); this.erosao(DT * 5); this.verSirenes(); this.viverCidades(DT * 5); this.verMissoes(); }
    if (this.passos % 50 === 0) {
      const b = this.barragens[0];
      this.hist.push({ g: this.geracao, d: this.demanda, q: this.agua.vazao, n: b ? lim(((this.nivelMontante(b, b.L / 2) ?? b.fundo) - b.fundo) / (b.crista - b.fundo), 0, 1.1) : 0 });
      if (this.hist.length > 144) this.hist.shift();
    }
  }

  // ───────── ações: tudo que um jogador faz passa por aqui (na rede, só o anfitrião executa)
  entrar(pid, nome, cor) {
    nome = String(nome || 'Jogador').replace(/[<>&"]/g, '').slice(0, 16); const c = this.cidades[0];
    this.mochilas[nome] ||= { ...D.MOCHILA };
    return this.jogadores[pid] = { nome, cor: cor | 0, x: c.x + 4, y: this.h[idx(c.x + 4, c.z + 4)] + 0.01, z: c.z + 4, ry: 0, rx: 0, item: 1, gesto: 0, anda: 0 };
  }
  sair(pid) { delete this.jogadores[pid]; }
  acao(a, pid = 'h') {
    const int = (v, m) => Number.isInteger(v) && v >= 0 && v < m, xz = (o) => o && int(o.x, NX) && int(o.z, NZ), p = this.jogadores[pid];
    const no = (l) => l.find((o) => o.id === a.id), moch = p && this.mochilas[p.nome];
    const perto = (i, y) => !p || Math.hypot(i % NX + 0.5 - p.x, y + 0.5 - p.y - 1.4, ((i / NX) | 0) + 0.5 - p.z) < 10;
    switch (a?.k) {
      case 'bloco': {
        if (!int(a.i, N) || !int(a.y, 111) || !int(a.t, 10) || !D.BLOCOS[a.t] || !perto(a.i, a.y)) return null;
        const tem = moch?.[a.t] > 0; if (!tem && this.dinheiro < D.BLOCOS[a.t].preco) { this.avisar('erro', 'Mochila vazia e sem dinheiro para comprar'); return null; }
        if (!this.porBloco(a.i, a.y, a.t)) return null;
        if (tem) moch[a.t]--; else this.dinheiro -= D.BLOCOS[a.t].preco; this.blocosPostos++; return true;
      }
      case 'quebrar': {
        if (!int(a.i, N) || !int(a.y, 111) || !perto(a.i, a.y)) return null;
        if (this.arvoreViva(a.i) && a.y >= this.mundo.base[a.i]) { this.matarArvore(a.i); if (moch) moch[4] = (moch[4] || 0) + 4; return true; }
        const t = this.tirarBloco(a.i, a.y); if (t && moch) moch[t] = Math.min(999, (moch[t] || 0) + 1); return t || null;
      }
      case 'balde': if (!int(a.i, N) || !perto(a.i, this.h[a.i])) return null; if (a.tira) this.agua.w[a.i] = Math.max(0, this.agua.w[a.i] - 2); else this.agua.w[a.i] += 1.5; return true;
      case 'barragem': return xz(a.a) && xz(a.b) && int(a.crista, 120) && D.MATERIAIS[a.mat] ? this.construirBarragem(this.planejarBarragem({ x: a.a.x, z: a.a.z }, { x: a.b.x, z: a.b.z }, a.crista, a.mat)) : null;
      case 'comporta': return xz(a) ? this.construirComporta(this.planejarComporta(a.x, a.z)) : null;
      case 'turbina': return xz(a) && D.TURBINAS[a.tipo] ? this.construirTurbina(this.planejarTurbina(a.x, a.z, a.tipo)) : null;
      case 'ren': return xz(a) && D.RENOVAVEIS[a.tipo] ? this.construirRenovavel(this.planejarRenovavel(a.x, a.z, a.tipo)) : null;
      case 'linha': return this.construirLinha(this.planejarLinha(a.a, a.b));
      case 'terreno': return xz(a) ? (this.terraplanar(a.x, a.z, a.modo === 'cavar' ? 'cavar' : 'aterrar'), true) : null;
      case 'reparar': { const b = no(this.barragens); if (b) this.reparar(b); return true; }
      case 'modo': { const u = no(this.turbinas); if (u) { if (['auto', 'manual', 'desligada'].includes(a.modo)) u.modo = a.modo; if (a.manual >= 0) u.manual = lim(+a.manual, 0, 1); } return true; }
      case 'gate': { const c = no(this.comportas); if (c) { if (typeof a.auto === 'boolean') { c.auto = a.auto; c.alvo = c.abertura; } if (a.alvo >= 0) c.alvo = lim(+a.alvo, 0, 1); } return true; }
      case 'tunel': return xz(a.a) && xz(a.b) && int(a.a.y, 100) && int(a.b.y, 100) && Object.hasOwn(D.TUNEIS, a.tam) ? this.construirTunel(this.planejarTunel({ x: a.a.x, y: a.a.y, z: a.a.z }, { x: a.b.x, y: a.b.y, z: a.b.z }, a.tam)) : null;
      case 'adufa': return xz(a) && int(a.y, 111) ? this.construirAdufa(this.planejarAdufa(a.x, a.y, a.z)) : null;
      case 'adufaCtl': { const c = no(this.adufas); if (!c) return null; if (['manual', 'montante', 'jusante'].includes(a.modo)) { c.modo = a.modo; c.alvo = c.abertura; } if (a.alvo >= 0) c.alvo = lim(+a.alvo, 0, 1); if (Number.isFinite(a.limite)) c.limite = lim(a.limite, c.y, c.y + 60); return true; }
      case 'sirene': return xz(a) ? this.construirSirene(this.planejarSirene(a.x, a.z)) : null;
      case 'sireneCtl': { const s = no(this.sirenes); if (!s) return null; if (Number.isFinite(a.limite)) s.limite = lim(a.limite, s.fundo, s.fundo + 60); if (typeof a.muda === 'boolean') s.muda = a.muda; return true; }
      case 'demolir': { const o = no(this.turbinas) || no(this.renovaveis) || no(this.comportas) || no(this.adufas) || no(this.sirenes) || no(this.barragens); if (o) this.demolir(o); return true; }
      default: return null;
    }
  }

  // ───────── salvar
  salvar() {
    const cel = []; const base = this.mundo.base, topo = this.mundo.topo;
    for (let i = 0; i < N; i++) if (this.h[i] !== base[i] || this.mat[i] || this.sup[i] !== topo[i] || this.dono[i] || this.ocup[i]) cel.push(i, Math.round(this.h[i] * 100) / 100, this.mat[i], this.sup[i], this.alvo[i], this.dono[i], this.ocup[i]);
    const a16 = (f, e, o = 0) => { const u = new Uint16Array(N); for (let i = 0; i < N; i++) u[i] = lim(Math.round((f[i] + o) * e), 0, 65535); return b64(new Uint8Array(u.buffer)); };
    const k = ['t', 'passos', 'dinheiro', 'nivel', 'missao', 'meta', 'metasFeitas', 'turbinas', 'comportas', 'renovaveis', 'linhas', 'prox', 'anoFator', 'cheia', 'mesVisto', 'mesesSemApagao', 'apagaoNoMes', 'hist', 'blocosPostos', 'mochilas', 'adufas', 'sirenes', 'tuneis'];
    const o = { v: 2, vox: this.compactarVox(), semente: this.mundo.semente, cel, w: a16(this.agua.w, 500), fx: a16(this.agua.fx, 400, 80), fz: a16(this.agua.fz, 400, 80), vz: this.agua.vazao, morta: b64(this.morta) };
    for (const n of k) o[n] = this[n];
    o.barragens = this.barragens.map((b) => ({ ...b, obra: null, emObra: !!b.obra }));
    o.cidades = this.cidades.map(({ vagas, ...c }) => c);
    return o;
  }
  compactarVox() { const r = []; for (const [i, m] of this.vox) { let u = null; for (const [y, t] of [...m].sort((p, q) => p[0] - q[0])) if (u && u[1] + u[3] === y && u[2] === t) u[3]++; else { if (u) r.push(...u); u = [i, y, t, 1]; } if (u) r.push(...u); } return r; } // [coluna, y, bloco, quantos]
  carregar(o) {
    for (let k = 0; k < o.cel.length; k += 7) { const i = o.cel[k]; this.h[i] = o.cel[k + 1]; this.mat[i] = o.cel[k + 2]; this.sup[i] = o.cel[k + 3]; this.alvo[i] = o.cel[k + 4]; this.dono[i] = o.cel[k + 5]; this.ocup[i] = o.cel[k + 6]; }
    const ler = (s, f, e, d = 0) => { const u = new Uint16Array(deb64(s).buffer); for (let i = 0; i < N; i++) f[i] = u[i] / e - d; };
    ler(o.w, this.agua.w, 500); ler(o.fx, this.agua.fx, 400, 80); ler(o.fz, this.agua.fz, 400, 80);
    this.agua.vazao = o.vz; this.morta.set(deb64(o.morta));
    for (const n of ['t', 'passos', 'dinheiro', 'nivel', 'missao', 'meta', 'metasFeitas', 'turbinas', 'comportas', 'renovaveis', 'linhas', 'prox', 'anoFator', 'cheia', 'mesVisto', 'mesesSemApagao', 'apagaoNoMes', 'hist', 'barragens', 'blocosPostos', 'mochilas']) this[n] = o[n];
    for (let k = 0; k < o.vox.length; k += 4) { let v = this.vox.get(o.vox[k]); if (!v) this.vox.set(o.vox[k], v = new Map()); for (let q = 0; q < o.vox[k + 3]; q++) v.set(o.vox[k + 1] + q, o.vox[k + 2]); }
    for (const n of ['adufas', 'sirenes', 'tuneis']) this[n] = o[n] || []; this.religarAdufas();
    for (const i of this.vox.keys()) this.assentar(i);
    this.cidades.forEach((c, k) => { const vagas = c.vagas; Object.assign(c, o.cidades[k]); c.vagas = vagas; });
    for (const b of this.barragens) if (b.emObra) { this.enfileirar(b); this.fecharFila(b); }
  }
}
function b64(u) { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }
function deb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
