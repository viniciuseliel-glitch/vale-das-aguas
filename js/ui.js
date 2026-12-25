// Interface: ferramentas, painéis, avisos, rótulos e gráficos.
import * as D from './dados.js';
import { NX, idx } from './sim/mundo.js';

const $ = (s) => document.querySelector(s);
const nf = (v, c = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const din = (v) => `R$ ${nf(v, Math.abs(v) < 20 ? 1 : 0)} mi`;
const met = (v) => `${nf(v * D.M_POR_VOXEL)} m`;
const I = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const FERR = [
  ['ver', 'Inspecionar', I('<circle cx="11" cy="11" r="6"/><path d="m16 16 5 5"/>')],
  ['barragem', 'Barragem', I('<path d="M9 4h4l6 16H9z"/><path d="M2 9c2 0 2 1.5 3.500 1.5S7 9 9 9M2 14c2 0 2 1.5 3.500 1.5S7 14 9 14"/>')],
  ['vertedouro', 'Vertedouro', I('<path d="M4 20V4M20 20V4M4 5h16M8 5v6h8V5"/><path d="M9 15v5M12 14v6M15 15v5"/>')],
  ['turbina', 'Turbina', I('<circle cx="12" cy="12" r="2.5"/><path d="M12 9.5C11 6 13 3 16 3c0 4-2 5-4 6.500M14.200 13.200c3.500.9 5 3.800 3.400 6.400-3.400-2-3.600-4-3.400-6.400M9.800 13.200C7.200 15.700 3.900 15.500 2.5 12.800c3.600-1.700 5.600-.9 7.300.4"/>')],
  ['linha', 'Linha', I('<path d="M8 21 12 3l4 18M9.5 14h5M6 8h12M10 9l5 5M14 9l-5 5"/>')],
  ['solar', 'Solar', I('<path d="M5 9h14l2 10H3zM12 9v10M4 14h16"/><path d="M12 2v3M6 3l1.5 2M18 3l-1.5 2"/>')],
  ['eolica', 'Eólica', I('<path d="M12 11v10M12 10 12 2M12 10l7 4M12 10l-7 4"/><circle cx="12" cy="10" r="1.5"/>')],
  ['terreno', 'Terreno', I('<path d="M2 19h20M4 19l5-8 4 5 3-4 4 7"/>')],
];

export class UI {
  constructor(app) {
    this.app = app; this.f = 'ver'; this.op = { barragem: 'terra', turbina: 'kaplan', terreno: 'cavar' }; this.sel = null; this.pl = null; this.a = null; this.rot = new Map();
    $('#barra').innerHTML = FERR.map(([k, n, i], q) => `<button data-f="${k}" title="${n} (${q + 1})">${i}<span>${n}</span></button>`).join('');
    $('#barra').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.ferramenta(b.dataset.f); app.som.tocar('clique'); } };
    $('#opcoes').onclick = (e) => { const b = e.target.closest('button'); if (b && !b.disabled) { this.op[this.f] = b.dataset.o; if (this.f === 'turbina') this.limpar(); this.opcoes(); if (this.f === 'barragem' && this.b) this.replanejar(); } };
    $('#vel').innerHTML = [0, 1, 2, 4, 8].map((v) => `<button data-v="${v}" aria-label="${v ? v + ' vezes' : 'Pausar'}">${v ? v + '×' : 'II'}</button>`).join('');
    $('#vel').onclick = (e) => { const b = e.target.closest('button'); if (b) this.velocidade(+b.dataset.v); };
    $('#b-graf').onclick = () => { $('#graf').hidden = !$('#graf').hidden; this.grafico(); };
    $('#painel').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) this.acao(b.dataset.a, b); });
    $('#painel').addEventListener('input', (e) => this.ajuste(e.target));
    this.velocidade(1); this.ferramenta('ver');
  }
  get j() { return this.app.jogo; }
  velocidade(v) { if (v) this.ultVel = v; this.app.vel = v; for (const b of $('#vel').children) b.classList.toggle('sel', +b.dataset.v === v); }
  ferramenta(f) { this.f = f; this.sel = null; this.limpar(); for (const b of $('#barra').children) b.classList.toggle('sel', b.dataset.f === f); this.opcoes(); }
  limpar() { this.pl = this.a = this.b = this.origem = null; this.app.cena.limparPrevia(); this.painel(null); $('#dicaMouse').hidden = true; }
  opcoes() {
    const el = $('#opcoes'), j = this.j, cad = (d) => (j && !j.liberado(d) ? `libera com ${nf(D.NIVEIS[d.nivel])} pessoas` : null); let h = '';
    const bt = (g, k, n, s, tr, dica) => `<button data-o="${k}" title="${dica || ''}" class="${this.op[g] === k ? 'sel' : ''}" ${tr ? 'disabled' : ''}>${n}<small>${tr || s}</small></button>`;
    if (this.f === 'barragem') h = Object.entries(D.MATERIAIS).map(([k, m]) => bt('barragem', k, m.nome, `até ${m.max * 4} m`, cad(m), m.dica)).join('');
    if (this.f === 'turbina') h = Object.entries(D.TURBINAS).map(([k, m]) => bt('turbina', k, m.nome, `queda ${m.h[1] * 4} a ${m.h[2] * 4} m · ${din(m.custo)}`, cad(m), m.dica)).join('');
    if (this.f === 'terreno') h = bt('terreno', 'cavar', 'Escavar', 'canais e desvios') + bt('terreno', 'aterrar', 'Aterrar', 'diques de proteção');
    el.innerHTML = h; el.hidden = !h;
  }

  // ───────── mapa
  mover(p, ev) {
    const j = this.j, c = this.app.cena, d = $('#dicaMouse'); let t = '';
    if (!p) { d.hidden = true; return; }
    if (this.f === 'barragem') { if (this.a && !this.b) { this.planejar(this.a, p); t = this.pl.erro || `${met(this.pl.altura)} de altura · ${din(this.pl.custo)}`; } else if (!this.a) t = 'Clique numa margem do vale'; }
    else if (!this.pl && ['vertedouro', 'turbina', 'solar', 'eolica'].includes(this.f)) { const q = this.plano(p); c.limparPrevia(); c.anel(p.x, p.z, 2.6, q.erro ? 0xe5533d : 0x74c98a); t = q.erro || (q.mw ? `${nf(q.mw, 1)} MW · ${din(q.custo)}` : din(q.custo)); }
    else if (this.f === 'linha') { const n = this.noEm(p); c.limparPrevia(); if (this.origem) { const o = j.no(this.origem); if (o) c.anel(o.x, o.z, 4, 0xf5bd4c); } if (n) c.anel(n.x, n.z, 4, 0x74c98a); if (this.origem && n && n.id !== this.origem) { const q = j.planejarLinha(this.origem, n.id); t = q.erro || din(q.custo); } else t = this.origem ? 'Agora a outra ponta' : 'Clique numa usina ou cidade'; }
    else if (this.f === 'terreno') { c.limparPrevia(); c.anel(p.x, p.z, 1.6, 0xf5bd4c); }
    d.hidden = !t; d.textContent = t; if (ev) { d.style.left = Math.min(innerWidth - 220, ev.clientX + 16) + 'px'; d.style.top = ev.clientY + 14 + 'px'; }
  }
  plano(p) { const j = this.j; return this.f === 'vertedouro' ? j.planejarComporta(p.x, p.z) : this.f === 'turbina' ? j.planejarTurbina(p.x, p.z, this.op.turbina) : j.planejarRenovavel(p.x, p.z, this.f); }
  planejar(a, b, crista) {
    const j = this.j, m = D.MATERIAIS[this.op.barragem];
    if (crista === undefined) { let f = 999; for (let k = 0; k <= 60; k++) { const x = Math.round(a.x + (b.x - a.x) * k / 60), z = Math.round(a.z + (b.z - a.z) * k / 60); f = Math.min(f, j.h[idx(x, z)]); } const q = j.barragemEm(a.x, a.z); crista = Math.floor(Math.max(f + 3, Math.min(j.h[idx(a.x, a.z)], j.h[idx(b.x, b.z)], f + Math.min(m.max, 14)))); if (q && !this.b) crista = Math.max(crista, q.crista); }
    this.crista = crista; this.pl = j.planejarBarragem({ x: a.x, z: a.z }, { x: b.x, z: b.z }, crista, this.op.barragem); this.app.cena.previaBarragem(this.pl);
  }
  replanejar() { this.planejar(this.a, this.b, this.crista); this.painelBarragem(); }
  noEm(p) { const j = this.j; let m = null, d = 6; for (const n of [...j.turbinas, ...j.renovaveis]) { const q = Math.hypot(n.x - p.x, n.z - p.z); if (q < d) { d = q; m = n; } } return m || j.cidades.find((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r + 2); }
  clicar(p) {
    const j = this.j, s = this.app.som; if (!p) return;
    if (this.f === 'barragem') {
      if (!this.a || this.b) { this.limpar(); this.a = p; this.app.cena.marca(p.x, p.z); this.painel('Barragem', '<p class="txt">Agora clique na outra margem. A água sobe até um pouco abaixo da crista.</p><div class="bts"><button data-a="cancela">Cancelar</button></div>'); } else { this.b = p; this.planejar(this.a, p); this.painelBarragem(); $('#dicaMouse').hidden = true; }
      s.tocar('clique');
    } else if (this.f === 'linha') {
      const n = this.noEm(p); if (!n) return this.erro('Clique em uma usina ou cidade');
      if (!this.origem) { this.origem = n.id; s.tocar('clique'); } else if (n.id !== this.origem) { if (j.construirLinha(j.planejarLinha(this.origem, n.id))) s.tocar('obra'); this.limpar(); }
    } else if (this.f === 'terreno') { j.terraplanar(p.x, p.z, this.op.terreno); s.tocar('obra'); } else if (this.f === 'ver') this.inspecionar(p);
    else {
      const q = this.plano(p); if (q.erro) return this.erro(q.erro);
      this.limpar(); this.pl = q; this.app.cena.anel(p.x, p.z, 2.6, 0x74c98a); s.tocar('clique');
      const def = D.TURBINAS[q.tipo] || D.RENOVAVEIS[q.tipo], mw = q.mw ? `<dt>Potência</dt><dd>${this.f === 'turbina' || this.f === 'solar' ? 'até ' : 'média até '}${nf(q.mw, 1)} MW</dd>` : '';
      this.painel(def ? (def.nome.startsWith('Parque') || def.nome.startsWith('Torre') ? def.nome : 'Turbina ' + def.nome) : 'Vertedouro', `<dl>${q.queda ? `<dt>Queda (lago cheio)</dt><dd>${met(q.queda)}</dd>` : ''}${mw}<dt>Custo</dt><dd>${din(q.custo)}</dd></dl><p class="txt">${def ? def.dica : 'Comportas que soltam a cheia com segurança. Abrem sozinhas quando o lago enche.'}</p>${q.aviso ? `<p class="av">${q.aviso}</p>` : ''}<div class="bts"><button class="forte" data-a="construir">Construir</button><button data-a="cancela">Cancelar</button></div>`);
    }
  }
  painelBarragem() {
    const p = this.pl, m = D.MATERIAIS[this.op.barragem], f = p.fundo ?? 0;
    const html = `<label class="txt" for="crista">Altura: <b>${met(p.altura || 0)}</b></label><input id="crista" type="range" min="${f + 3}" max="${f + m.max}" value="${this.crista}" data-r="crista">
      <dl><dt>Material</dt><dd>${m.nome}</dd><dt>Volume da obra</dt><dd>${nf(p.vol * 64)} m³</dd><dt>Custo</dt><dd>${din(p.custo)}</dd>${p.erro ? '' : `<dt>Área do lago</dt><dd>${nf(p.alagadas.length * 16 / 10000, 1)} ha</dd><dt>Enche em</dt><dd>${nf(p.meses, 1)} meses</dd><dt>Potencial médio</dt><dd>${nf(p.mw)} MW</dd>`}</dl>
      ${p.erro ? `<p class="av">${p.erro}</p>` : ''}${p.cidades?.length ? `<p class="av">O lago vai alagar parte de ${p.cidades.join(' e ')}. Você paga indenização por cada prédio.</p>` : ''}${p.altear != null ? '<p class="txt">Vai altear a barragem que já existe.</p>' : ''}<p class="txt">${m.dica}</p>
      <div class="bts"><button class="forte" data-a="construir" ${p.erro || p.custo > this.j.dinheiro ? 'disabled' : ''}>${p.custo > this.j.dinheiro && !p.erro ? 'Falta dinheiro' : 'Construir'}</button><button data-a="cancela">Cancelar</button></div>`;
    this.painel('Barragem', html);
  }
  construir() {
    const j = this.j, p = this.pl; if (!p || p.erro) return; let o;
    if (this.f === 'barragem') { if (!this.b) return; o = j.construirBarragem(p); } else if (this.f === 'vertedouro') o = j.construirComporta(p); else if (this.f === 'turbina') o = j.construirTurbina(p); else o = j.construirRenovavel(p);
    if (!o) return; this.app.som.tocar('obra'); const f = this.f; this.limpar();
    if (f === 'turbina' || f === 'solar' || f === 'eolica') { this.ferramenta('linha'); this.origem = o.id; this.app.cena.anel(o.x, o.z, 4, 0xf5bd4c); this.aviso('info', 'Agora clique numa cidade ou em outra usina para puxar a linha.'); }
  }
  inspecionar(p) {
    const j = this.j, perto = (l, r) => l.map((o) => [Math.hypot(o.x - p.x, o.z - p.z), o]).filter((q) => q[0] < r).sort((a, b) => a[0] - b[0])[0]?.[1];
    const t = perto(j.turbinas, 3.5), c = perto(j.comportas, 4), r = perto(j.renovaveis, 4), b = j.dono[idx(p.x, p.z)] ? j.barragemEm(p.x, p.z) : null, ci = j.cidades.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.r + 1);
    this.app.cena.limparPrevia(); this.conf = null;
    this.sel = t ? ['turbina', t] : c ? ['comporta', c] : r ? ['ren', r] : b ? ['barragem', b] : ci ? ['cidade', ci] : null;
    if (this.sel) { const o = this.sel[1]; if (o.x !== undefined) this.app.cena.anel(o.x, o.z, this.sel[0] === 'cidade' ? o.r : 3.5, 0xffffff); this.app.som.tocar('clique'); this.detalhe(true); } else this.painel(null);
  }
  detalhe(novo) {
    const j = this.j; if (!this.sel) return; const [k, o] = this.sel; let t, l, x = '', nivel = null;
    const vivo = { turbina: j.turbinas, comporta: j.comportas, ren: j.renovaveis, barragem: j.barragens, cidade: j.cidades }[k]; if (!vivo.includes(o)) { this.sel = null; this.painel(null); this.app.cena.limparPrevia(); return; }
    const dem = `<button class="ruim" data-a="demolir">${this.conf ? 'Confirmar demolição' : 'Demolir'}</button>`, seg = (v, n) => `<button data-a="modo" data-m="${v}" class="${o.modo === v ? 'sel' : ''}">${n}</button>`;
    if (k === 'turbina') { t = 'Turbina ' + D.TURBINAS[o.tipo].nome; l = [['Potência', `<b>${nf(o.mw, 1)} MW</b>`], ['Queda agora', met(o.queda)], ['Vazão', `${nf(o.q * D.M3S_POR_Q)} m³/s`], ['Rendimento', `${nf((o.eta || 0) * 100)}%`], ['Abertura', `${nf(o.abertura * 100)}%`], ['Rede', j.linhas.some((q) => q.a === o.id || q.b === o.id) ? 'Ligada' : '<span class="neg">Sem linha</span>']]; x = `${o.mwMax ? '' : `<p class="av">${o.nivel == null ? 'O lago está abaixo da tomada de água.' : 'Queda fora da faixa desta turbina.'}</p>`}<div class="bts">${seg('auto', 'Automática')}${seg('manual', 'Manual')}${seg('desligada', 'Desligada')}</div>${o.modo === 'manual' ? `<input type="range" min="0" max="1" step="0.05" value="${o.manual}" data-r="manual" aria-label="Abertura">` : ''}<p class="txt">P = ρ·g·Q·H·η. No automático, segue o consumo e guarda o resto da água.</p><div class="bts">${dem}</div>`; }
    if (k === 'comporta') { t = 'Vertedouro'; const b = j.barragens.find((q) => q.id === o.barragem), n = b && j.nivelMontante(b, o.t); l = [['Abertura', `${nf(o.abertura * 100)}%`], ['Lago abaixo da crista', n == null ? 'vazio' : `${nf((o.crista - n) * 4, 1)} m`]]; x = `<div class="bts"><button data-a="auto" class="${o.auto ? 'sel' : ''}">${o.auto ? 'Automático' : 'Manual'}</button></div>${o.auto ? '' : `<input type="range" min="0" max="1" step="0.05" value="${o.alvo}" data-r="comporta" aria-label="Abertura">`}<p class="txt">Abrir antes da cheia cria espaço no lago.</p><div class="bts">${dem}</div>`; }
    if (k === 'ren') { t = D.RENOVAVEIS[o.tipo].nome; l = [['Potência agora', `<b>${nf(o.mw, 1)} MW</b>`], ['Rede', j.linhas.some((q) => q.a === o.id || q.b === o.id) ? 'Ligada' : '<span class="neg">Sem linha</span>']]; x = `<div class="bts">${dem}</div>`; }
    if (k === 'barragem') { t = o.nome; let n = null; for (let q = 2; q < o.L; q += 3) n = Math.max(n ?? 0, j.nivelMontante(o, q) ?? 0) || null; nivel = n ? Math.min(1, Math.max(0, (n - o.fundo) / (o.crista - o.fundo))) : 0; const d = o.obra ? 0 : j.custoReparo(o); l = [['Material', D.MATERIAIS[o.material].nome], ['Altura', met(o.crista - o.fundo)], ['Lago', n ? `${nf((o.crista - n) * 4, 1)} m abaixo da crista` : 'vazio'], ['Estado', o.obra ? `Em obra, ${nf(o.obraK / o.obraTotal * 100)}%` : o.rompida ? '<span class="neg">Rompida</span>' : 'Íntegra']]; x = `<div class="bts">${d ? `<button class="forte" data-a="reparar">Reparar por ${din(d)}</button>` : ''}<button data-a="altear" ${o.obra ? 'disabled' : ''}>Altear</button>${dem}</div>`; }
    if (k === 'cidade') { t = o.nome; l = [['Tipo', D.ERAS[o.era].nome], ['População', nf(o.pop)], ['Consumo', `${nf(o.demanda, 1)} MW`], ['Atendimento', o.ligada ? `${nf(o.atendida * 100)}%` : '<span class="neg">Sem rede</span>'], ['Satisfação', `${nf(o.satisf * 100)}%`]]; x = `<p class="txt">${!o.ligada ? 'Puxe uma linha até aqui para a cidade começar a crescer.' : o.satisf > 0.75 ? 'Crescendo. Prepare mais geração.' : 'Com apagões, as pessoas vão embora.'}</p>`; }
    if (!novo && document.activeElement?.type === 'range' && $('#painel').contains(document.activeElement)) { $('#painel dl').innerHTML = l.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''); return; }
    this.painel(t, `${nivel != null ? `<div class="nivel"><span style="width:${nivel * 100}%"></span></div>` : ''}<dl>${l.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>${x}`);
  }
  painel(t, h) { const p = $('#painel'); document.body.classList.toggle('temPainel', !!t); p.hidden = !t; const n = t ? `<h2>${t}</h2><button class="x" data-a="cancela" aria-label="Fechar">✕</button>${h}` : ''; if (n !== this.ultP) { this.ultP = n; const r = p.querySelector('input:focus')?.dataset.r; p.innerHTML = n; if (r) p.querySelector(`[data-r="${r}"]`)?.focus(); } }
  acao(a, el) {
    const j = this.j, o = this.sel?.[1];
    if (a === 'construir') return this.construir(); if (a === 'cancela') { this.sel = null; return this.limpar(); }
    if (!o) return; if (a === 'modo') o.modo = el.dataset.m; if (a === 'auto') { o.auto = !o.auto; o.alvo = o.abertura; } if (a === 'reparar') { j.reparar(o); this.app.som.tocar('obra'); }
    if (a === 'altear') { this.ferramenta('barragem'); this.op.barragem = o.material; this.a = o.a; this.b = o.b; this.crista = o.crista + 2; this.opcoes(); return this.replanejar(); }
    if (a === 'demolir') { if (!this.conf) { this.conf = 1; setTimeout(() => { this.conf = null; }, 4000); } else { this.conf = null; j.demolir(o); this.app.som.tocar('obra'); } }
    this.detalhe(true);
  }
  ajuste(el) { const o = this.sel?.[1], v = +el.value; if (el.dataset.r === 'crista') { this.crista = v; const id = el.id; this.planejar(this.a, this.b, v); clearTimeout(this.tp); const alt = $('#painel label b'); if (alt) alt.textContent = met(this.pl.altura || 0); this.tp = setTimeout(() => this.painelBarragem(), 60); } if (el.dataset.r === 'manual') o.manual = v; if (el.dataset.r === 'comporta') o.alvo = v; }

  // ───────── avisos e atualização
  erro(t) { this.aviso('erro', t); this.app.som.tocar('erro'); }
  aviso(tipo, txt, x, z) { const l = $('#avisos'), d = document.createElement('div'); d.className = tipo; d.textContent = txt; if (x !== undefined) { d.style.cursor = 'pointer'; d.onclick = () => this.app.cena.irPara(x, z); } if (l.children.length > 3) l.firstChild.remove(); l.append(d); setTimeout(() => d.remove(), tipo === 'erro' ? 2600 : 7000); }
  atualizar() {
    const j = this.j; for (const e of j.eventos.splice(0)) { this.aviso(e.tipo, e.txt, e.x, e.z); if (e.som) this.app.som.tocar(e.som); else if (e.tipo === 'perigo' || e.tipo === 'erro') this.app.som.tocar(e.tipo); if (/Liberado/.test(e.txt)) this.opcoes(); }
    const s = (q, v) => { const e = $(q); if (e.textContent !== v) e.textContent = v; };
    s('#v-din', din(j.dinheiro)); $('#v-din').className = j.dinheiro < 0 ? 'neg' : ''; s('#v-rec', `${j.receita >= 0 ? '+' : '−'}${nf(Math.abs(j.receita), 1)} mi por mês`);
    s('#v-mw', `${nf(j.geracao, 1)} / ${nf(j.demanda, 1)} MW`); const at = j.demanda ? Math.min(1, j.geracao / j.demanda) : 0, b = $('#v-barra'); b.style.width = at * 100 + '%'; b.style.background = at > 0.97 ? 'var(--bom)' : 'var(--ruim)';
    const q = j.vazaoPrevista(1), v = j.agua.vazao; s('#v-rio', `${nf(v * D.M3S_POR_Q)} m³/s`); s('#v-riot', j.cheia ? (j.cheia.ativa ? 'cheia agora' : 'cheia a caminho') : q > v * 1.08 ? 'rio subindo' : q < v * 0.92 ? 'rio baixando' : 'rio estável');
    s('#v-pop', nf(j.popLuz())); s('#v-data', `${D.MESES[j.mes]}, ano ${j.ano}`); s('#v-hora', `${String(Math.floor(j.hora)).padStart(2, '0')}h · ${j.mes >= 4 && j.mes <= 8 ? 'estação seca' : 'estação chuvosa'}`);
    const m = j.missaoAtual(); if (m) { s('#m-tit', j.missao < D.MISSOES.length ? `Missão ${j.missao + 1} de ${D.MISSOES.length} · prêmio ${din(m.premio)}` : `Meta ${j.metasFeitas + 1} · prêmio ${din(m.premio)}`); s('#m-txt', m.txt); s('#m-dica', m.dica || ''); }
    if (this.sel) this.detalhe(); if (!$('#graf').hidden) this.grafico();
  }
  rotulos() {
    const j = this.j, c = this.app.cena, vivos = new Set(), por = (id, x, y, z, html, cl) => { const p = c.tela(x, y, z); if (!p || p.x < -80 || p.y < 60 || p.x > innerWidth + 80 || p.y > innerHeight) return; vivos.add(id); let e = this.rot.get(id); if (!e) { e = document.createElement('div'); $('#rotulos').append(e); this.rot.set(id, e); } if (e._h !== html) { e.innerHTML = html; e._h = html; } e.className = cl || ''; e.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%)`; };
    for (const q of j.cidades) por(q.id, q.x, q.y + 9 + q.era * 3, q.z, `${q.nome}<small>${nf(q.pop)} hab. · ${q.ligada ? (q.atendida > 0.97 ? 'com luz' : `${nf(q.atendida * 100)}% da luz`) : 'sem luz'}</small>`, q.ligada && q.atendida < 0.9 ? 'apagada' : '');
    if (c.cam.position.distanceTo(c.ctrl.target) < 130) for (const u of j.turbinas) por(u.id, u.x, u.y + 5, u.z, `${nf(u.mw, 1)} MW`);
    for (const b of j.barragens) if (b.obra) por('B' + b.id, (b.a.x + b.b.x) / 2, b.crista + 3, (b.a.z + b.b.z) / 2, `Obra ${nf(b.obraK / b.obraTotal * 100)}%`);
    for (const [k, e] of this.rot) if (!vivos.has(k)) { e.remove(); this.rot.delete(k); }
  }
  grafico() {
    const cv = $('#graf'), g = cv.getContext('2d'), h = this.j.hist, W = 560, H = 230; g.clearRect(0, 0, W, H); g.font = '13px Bahnschrift, Segoe UI, sans-serif';
    const area = (y, a, tit, series, mx) => { g.fillStyle = '#9db2bd'; g.fillText(tit, 14, y - 6); g.strokeStyle = 'rgba(190,214,226,.18)'; g.strokeRect(14, y, W - 28, a); let lx = W - 14; for (const [k, cor, n, f] of [...series].reverse()) { const t = `${n} ${f(h.at(-1)?.[k] ?? 0)}`; lx -= g.measureText(t).width; g.fillStyle = cor; g.fillText(t, lx, y - 6); lx -= 14; g.strokeStyle = cor; g.lineWidth = 2; g.beginPath(); h.forEach((p, i) => { const X = 14 + i / 143 * (W - 28), Y = y + a - Math.min(1, p[k] / mx) * (a - 4) - 2; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); g.lineWidth = 1; } };
    area(28, 84, 'Energia', [['g', '#f5bd4c', 'geração', (v) => nf(v, 1) + ' MW'], ['d', '#f0735a', 'consumo', (v) => nf(v, 1) + ' MW']], Math.max(5, ...h.flatMap((p) => [p.g, p.d])) * 1.1);
    area(138, 34, 'Rio', [['q', '#74c98a', '', (v) => nf(v * D.M3S_POR_Q) + ' m³/s']], Math.max(60, ...h.map((p) => p.q)) * 1.05);
    area(192, 28, 'Lago da primeira barragem', [['n', '#56b4e0', '', (v) => nf(v * 100) + '%']], 1.1);
  }
}
