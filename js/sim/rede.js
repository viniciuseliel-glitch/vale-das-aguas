// Protocolo do multiplayer, sem saber por onde as mensagens viajam (o transporte fica em js/conexao.js).
// O anfitrião manda: roda a simulação inteira, executa as ações e espalha o que mudou.
// O convidado roda só a água e as comportas entre uma correção e outra, para tudo parecer imediato.
import { Jogo } from './jogo.js';
import { NX, NZ } from './mundo.js';
import { DT } from './agua.js';

export const VERSAO = 2, MAX_JOGADORES = 6;
const LISTAS = ['barragens', 'turbinas', 'comportas', 'renovaveis', 'linhas', 'adufas', 'sirenes', 'tuneis'], FAIXA = 28;
const SOLTOS = ['t', 'passos', 'dinheiro', 'nivel', 'missao', 'meta', 'metasFeitas', 'geracao', 'demanda', 'exporta', 'receita', 'cheia', 'anoFator', 'mesesSemApagao', 'blocosPostos', 'mochilas', 'hist'];
const num = (v, a, b, p = 0) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : p);

export class Anfitriao {
  constructor(jogo) { this.j = jogo; this.c = new Map(); this.r = { m: 0, e: 0, w: 0, p: 0 }; this.z = 0; this.vel = 1; this.vO = -1; this.pedidoVel = null; }
  receber(pid, msg, enviar) {
    const j = this.j; if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'oi') {
      if (msg.v !== VERSAO) return enviar({ t: 'nao', txt: 'Versões diferentes do jogo. Atualizem a página.' });
      if (this.c.size + 1 >= MAX_JOGADORES) return enviar({ t: 'nao', txt: 'A sala está cheia.' });
      const p = j.entrar(pid, msg.nome, num(msg.cor, 0, 7)); this.c.set(pid, enviar);
      this.espalharMudancas(); enviar({ t: 'oi', pid, vel: this.vel, save: j.salvar(), js: j.jogadores }); this.estado(); j.avisar('info', `${p.nome} entrou no vale`); return;
    }
    const p = j.jogadores[pid]; if (!p || !this.c.has(pid)) return;
    if (msg.t === 'p') Object.assign(p, { x: num(msg.x, 0, NX, p.x), y: num(msg.y, -5, 200, p.y), z: num(msg.z, 0, NZ, p.z), ry: num(msg.ry, -99, 99), rx: num(msg.rx, -2, 2), item: num(msg.item, 0, 99), gesto: num(msg.gesto, 0, 1e6), anda: num(msg.anda, 0, 9), voa: !!msg.voa });
    else if (msg.t === 'vel') { const v = num(msg.v, 0, 8); this.pedidoVel = v; } else if (msg.t === 'a') {
      let r = null; const n = j.eventos.length; try { r = j.acao(msg.a, pid); } catch (e) { console.warn('ação recusada', e); }
      const meus = j.eventos.splice(n); const erros = meus.filter((e) => e.tipo === 'erro'); j.eventos.push(...meus.filter((e) => e.tipo !== 'erro')); if (erros.length) enviar({ t: 'av', l: erros });
      if (r?.id && msg.a.k !== 'linha') { this.estado(); enviar({ t: 'feito', k: msg.a.k, id: r.id }); }
      this.espalharMudancas();
    }
  }
  sair(pid) { const p = this.j.jogadores[pid]; this.c.delete(pid); if (p) { this.j.sair(pid); this.j.avisar('info', `${p.nome} saiu`); } }
  todos(m) { for (const e of this.c.values()) e(m); }
  avisos(l) { l = l.filter((e) => e.tipo !== 'erro'); if (l.length) this.todos({ t: 'av', l }); }
  espalharMudancas() {
    const j = this.j; if (!j.mudou.size && !j.voxMudou.size && !j.mortasNovas.length) return;
    const c = new Float32Array(j.mudou.size * 7); let k = 0; for (const i of j.mudou) { c.set([i, j.h[i], j.mat[i], j.sup[i], j.alvo[i], j.dono[i], j.ocup[i]], k); k += 7; }
    const v = [...j.voxMudou].map((i) => [i, [...(j.vox.get(i) || [])].flat()]);
    this.todos({ t: 'm', c, v, a: j.mortasNovas.slice() }); j.mudou.clear(); j.voxMudou.clear(); j.mortasNovas.length = 0;
  }
  estado() {
    const j = this.j, e = { vazao: j.agua.vazao, vel: this.vel }; for (const n of SOLTOS) e[n] = j[n];
    for (const n of LISTAS) e[n] = n === 'barragens' ? j.barragens.map((b) => ({ ...b, obra: b.obra ? [] : null })) : n === 'tuneis' ? j.tuneis.map((t) => ({ ...t, cel: [] })) : j[n];
    e.cidades = j.cidades.map(({ vagas, ...c }) => c); e.vO = j.versaoObjetos; this.todos({ t: 'e', e: JSON.stringify(e) }); this.vO = j.versaoObjetos;
  }
  quadro(dt) {
    const r = this.r, j = this.j; for (const k in r) r[k] += dt;
    if (!this.c.size) { if (r.m > 1) { r.m = 0; j.mudou.clear(); j.voxMudou.clear(); j.mortasNovas.length = 0; } return; }
    if (r.p > 0.08) { r.p = 0; this.todos({ t: 'p', js: j.jogadores, passos: j.passos }); }
    if (r.m > 0.15) { r.m = 0; this.espalharMudancas(); }
    if (r.e > 1 || (this.vO !== j.versaoObjetos && r.e > 0.15)) { r.e = 0; this.estado(); }
    if (r.w > 0.4) { r.w = 0; const a = this.z * NX, u = new Uint16Array(FAIXA * NX); for (let i = 0; i < u.length; i++) u[i] = Math.min(65535, j.agua.w[a + i] * 1000); this.todos({ t: 'w', z: this.z, w: u }); this.z = (this.z + FAIXA) % NZ; }
  }
}

export class Convidado {
  constructor(enviar, nome, cor) { this.enviar = enviar; this.j = null; this.pid = null; this.vel = 1; this.alvoPassos = 0; enviar({ t: 'oi', v: VERSAO, nome, cor }); }
  receber(m) { // devolve o tipo tratado; quem usa reage a 'oi', 'nao', 'av' e 'feito'
    const j = this.j;
    if (m.t === 'oi') { this.j = new Jogo(m.save.semente, m.save); this.j.cliente = true; this.j.jogadores = m.js; this.pid = m.pid; this.vel = m.vel; this.alvoPassos = this.j.passos; return 'oi'; }
    if (!j) return m.t;
    if (m.t === 'm') {
      const c = m.c instanceof Float32Array ? m.c : new Float32Array(m.c.buffer ? m.c.buffer.slice(m.c.byteOffset, m.c.byteOffset + m.c.byteLength) : m.c);
      for (const [i, l] of m.v) { if (!l.length) j.vox.delete(i); else { const q = new Map(); for (let k = 0; k < l.length; k += 2) q.set(l[k], l[k + 1]); j.vox.set(i, q); } }
      for (let k = 0; k < c.length; k += 7) { const i = c[k]; j.h[i] = c[k + 1]; j.mat[i] = c[k + 2]; j.sup[i] = c[k + 3]; j.alvo[i] = c[k + 4]; j.dono[i] = c[k + 5]; j.ocup[i] = c[k + 6]; j.assentar(i); }
      for (const k of m.a) if (!j.morta[k]) { j.morta[k] = 1; j.versaoArvores++; }
    } else if (m.t === 'e') {
      const e = JSON.parse(m.e); for (const n of SOLTOS) j[n] = e[n]; j.agua.vazao = e.vazao; this.vel = e.vel;
      const junta = (velhos, novos) => novos.map((o) => { const v = velhos.find((q) => q.id === o.id); return v ? Object.assign(v, o) : o; });
      for (const n of LISTAS) j[n] = junta(j[n], e[n]); junta(j.cidades, e.cidades); if (j.adufas.length || j.adufaEm.size) j.religarAdufas();
      if (this.vO !== e.vO) { this.vO = e.vO; j.versaoObjetos++; }
    } else if (m.t === 'w') {
      const u = m.w instanceof Uint16Array ? m.w : new Uint16Array(m.w.buffer ? m.w.buffer.slice(m.w.byteOffset, m.w.byteOffset + m.w.byteLength) : m.w), w = j.agua.w, a = m.z * NX;
      for (let i = 0; i < u.length; i++) { const d = u[i] / 1000 - w[a + i]; w[a + i] += Math.abs(d) < 0.4 ? d * 0.5 : d; }
    } else if (m.t === 'p') { const eu = j.jogadores[this.pid]; j.jogadores = m.js; if (eu) j.jogadores[this.pid] = eu; this.alvoPassos = m.passos; }
    return m.t;
  }
  agir(a) { // blocos aparecem na hora; o anfitrião confirma ou desfaz em seguida
    if (a.k === 'bloco') this.j.porBloco(a.i, a.y, a.t); else if (a.k === 'quebrar' && !this.j.arvoreViva(a.i)) this.j.tirarBloco(a.i, a.y);
    this.enviar({ t: 'a', a });
  }
  passo() { const j = this.j; j.t += DT; j.passos++; j.operarComportas(DT); j.operarAdufas(DT); for (const u of j.turbinas) j.passarAgua(u); j.agua.passo(); j.mudou.clear(); j.voxMudou.clear(); j.mortasNovas.length = 0; }
}
