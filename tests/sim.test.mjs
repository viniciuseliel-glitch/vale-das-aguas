// Testes da simulação: node tests/sim.test.mjs  (cada grupo roda em um processo, todos ao mesmo tempo)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Jogo } from '../js/sim/jogo.js';
import { NX, NZ, idx } from '../js/sim/mundo.js';
import { Anfitriao, Convidado } from '../js/sim/rede.js';
import { melhorBarragem, melhorPonto, vertedouro } from './ajuda.mjs';
let ok = 0, ruim = 0;
const t = (nome, c, x = '') => { c ? ok++ : ruim++; console.log((c ? 'ok    ' : 'FALHA ') + nome, x); };
const roda = (j, s) => { for (let i = 0; i < s * 10; i++) j.passo(); };
const rico = (s = 7) => { const j = new Jogo(s); j.dinheiro = 9999; j.nivel = 4; return j; };

const grupos = {
  mundo() {
    const j = rico();
    t('mesma semente, mesmo mundo', new Jogo(7).mundo.base.every((v, i) => v === j.mundo.base[i]));
    for (const s of [1, 2, 3, 7, 42]) {
      const g = new Jogo(s);
      t(`semente ${s}: cidades secas e com lotes`, g.cidades.every((c) => c.vagas.length >= 17 && c.lotes.length >= 3 && c.lotes.every((l) => g.agua.w[idx(l.x + 3, l.z + 3)] < 0.05)), g.cidades.map((c) => c.vagas.length).join());
      const ps = [g.mundo.g1, g.mundo.g2].map((z) => melhorBarragem(g, z, 10, 'terra'));
      t(`semente ${s}: as duas gargantas aceitam barragem`, ps.every((p) => !p.erro), ps.map((p) => p.erro || `R$${p.custo} mi`).join(' · '));
    }
    const v0 = j.agua.total(); roda(j, 20);
    const erro = Math.abs(j.agua.total() - v0 - j.agua.entrou + j.agua.saiu);
    t('água conservada no rio livre', erro < 5, erro.toFixed(3));
    t('rio em equilíbrio', Math.abs(j.agua.saiu / 20 - j.agua.vazao) < 12, (j.agua.saiu / 20).toFixed(1));
  },
  usina() {
    const j = rico(), pl = melhorBarragem(j, j.mundo.g2, 10, 'terra');
    t('plano fecha o vale', !pl.erro, `vol ${pl.vol} R$${pl.custo} mi · enche em ${pl.meses.toFixed(1)} meses · ${pl.mw.toFixed(0)} MW`);
    const b = j.construirBarragem(pl); roda(j, 60); t('obra termina', b.pronta);
    const n1 = j.nivelMontante(b, melhorPonto(j, b)); roda(j, 20); const n2 = j.nivelMontante(b, melhorPonto(j, b));
    t('reservatório enche', n2 > n1, `${n1?.toFixed(1)} → ${n2?.toFixed(1)} (crista ${b.crista})`);
    const p = j.ponto(b, melhorPonto(j, b), 0), pt = j.planejarTurbina(p.x, p.z, 'kaplan');
    t('turbina cabe', !pt.erro, `${pt.erro} ${pt.mw?.toFixed(1)} MW`);
    const u = j.construirTurbina(pt); j.construirLinha(j.planejarLinha(u.id, 'C0'));
    const v = vertedouro(j, b); t('vertedouro cabe', !v.erro, v.erro || '');
    vertedouro(j, b);
    j.agua.saiu = j.agua.entrou = 0; const v1 = j.agua.total(); roda(j, 40);
    t('gera energia', u.mw > 0.5, `${u.mw.toFixed(1)} MW, queda ${(u.queda * 4).toFixed(0)} m`);
    t('cidade atendida', j.cidades[0].atendida > 0.9, j.cidades[0].atendida);
    const erro = Math.abs(j.agua.total() - v1 - j.agua.entrou + j.agua.saiu);
    t('água conservada com turbina e vertedouro', erro < 8, erro.toFixed(2));
    const s = JSON.parse(JSON.stringify(j.salvar())), k = new Jogo(s.semente, s);
    t('salvar e carregar', Math.abs(k.agua.total() - j.agua.total()) < 80 && k.dinheiro === j.dinheiro && k.h.every((q, i) => Math.abs(q - j.h[i]) < 0.01), `${(JSON.stringify(s).length / 1024).toFixed(0)} KB`);
    roda(k, 10); t('jogo carregado continua', k.turbinas[0].mw > 0);
    let abriu = 0; for (let i = 0; i < 300; i++) { roda(j, 1); abriu = Math.max(abriu, ...j.comportas.map((c) => c.abertura)); }
    t('vertedouro abre e a barragem de terra não rompe', abriu > 0.3 && !b.rompida, `nível ${j.nivelMontante(b, melhorPonto(j, b))?.toFixed(1)}/${b.crista}, abertura máx ${abriu.toFixed(2)}, vazão ${j.agua.vazao.toFixed(0)}`);
  },
  terra() {
    const e = rico(), b = e.construirBarragem(melhorBarragem(e, e.mundo.g2, 5, 'terra'));
    for (let i = 0; i < 400 && !b.rompida; i++) roda(e, 1);
    t('terra sem vertedouro rompe', b.rompida);
    roda(e, 15); const d = e.danos(b); e.reparar(b); roda(e, 40);
    t('reparo refaz a barragem', d > 0 && b.pronta, `${d} voxels`);
  },
  concreto() {
    const c = rico(), b = c.construirBarragem(melhorBarragem(c, c.mundo.g2, 5, 'concreto'));
    roda(c, 260);
    t('concreto aguenta galgamento', c.nivelMontante(b, melhorPonto(c, b)) > b.crista && c.danos(b) === 0, `nível ${c.nivelMontante(b, melhorPonto(c, b))?.toFixed(1)}/${b.crista}`);
    t('potência = ρgQHη', Math.abs(c.potencia(10, 10, 0.9) - 9.81 * 40 * 40 * 0.9 / 1000) < 1e-9);
    const alto = melhorBarragem(c, c.mundo.g2, 9, 'concreto'); c.construirBarragem(alto); roda(c, 50);
    t('altear mantém uma barragem só', c.barragens.length === 1 && b.crista === alto.crista && b.pronta);
    const antes = c.agua.total(); c.demolir(b); roda(c, 50); t('demolir solta a água', c.agua.total() < antes);
  },
  blocos() {
    const j = rico(), i = idx(80, 20), h = j.h[i];
    j.matarArvore(i); t('coloca bloco no topo', j.porBloco(i, h, 6) && j.h[i] === h + 1 && j.tipoEm(i, h) === 6);
    t('bloco solto não mexe na coluna', j.porBloco(i, h + 4, 7) && j.h[i] === h + 1 && j.solido(80, h + 4, 20) && !j.solido(80, h + 3, 20));
    j.porBloco(i, h + 2, 5); j.porBloco(i, h + 1, 5); j.porBloco(i, h + 3, 5);
    t('blocos encostados viram coluna', j.h[i] === h + 5 && j.agua.teto[i] > 1e5);
    t('quebrar no meio deixa o resto no ar', j.tirarBloco(i, h - 2) && j.h[i] === h - 2 && j.tipoEm(i, h) === 6 && j.agua.teto[i] === h - 1);
    const s = JSON.parse(JSON.stringify(j.salvar())), k = new Jogo(s.semente, s);
    t('save guarda blocos', k.tipoEm(i, h) === 6 && k.tipoEm(i, h - 2) === 0 && k.tipoEm(i, h + 4) === 7);
    const p = j.entrar('h', '<b>Zé</b>', 1); t('nome sem HTML', !/[<>]/.test(p.nome));
    t('não constrói longe', j.acao({ k: 'bloco', i, y: h + 5, t: 1 }) === null);
    t('ação malformada é recusada', [{}, null, { k: 'bloco', i: 1e9, y: 1, t: 1 }, { k: 'barragem', a: {}, b: 1 }, { k: 'turbina', x: 'a' }].every((a) => !j.acao(a)));
    p.x = 80; p.y = h + 5; p.z = 20; const m = j.mochilas[p.nome][6]; j.acao({ k: 'bloco', i, y: h + 5, t: 6 }); j.acao({ k: 'quebrar', i, y: h + 5 });
    t('mochila gasta e devolve', j.mochilas[p.nome][6] === m && j.blocosPostos === 1);
  },
  fisica() {
    // canal de teste: parede de concreto, túnel no pé e água alta de um lado
    const j = rico(); j.agua.vazao = 0; j.agua.fontes = [0]; const A = j.agua; A.w.fill(0); A.fx.fill(0); A.fz.fill(0);
    for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) { const i = idx(x, z), dentro = x >= 60 && x < 70 && z >= 60 && z < 110; j.h[i] = dentro ? 10 : 40; j.mat[i] = 0; }
    for (let x = 60; x < 70; x++) for (let z = 80; z < 83; z++) j.h[idx(x, z)] = 20;
    for (let x = 60; x < 70; x++) for (let z = 60; z < 80; z++) A.w[idx(x, z)] = 8;
    const v0 = A.total(); for (let i = 0; i < 100; i++) A.passo();
    const passou = () => { let s = 0; for (let x = 60; x < 70; x++) for (let z = 83; z < 110; z++) s += A.w[idx(x, z)]; return s; };
    t('parede segura a água', passou() === 0);
    for (let z = 80; z < 83; z++) j.tirarBloco(idx(65, z), 10);
    let vmax = 0; for (let i = 0; i < 60; i++) { A.passo(); vmax = Math.max(vmax, Math.abs(A.fz[idx(65, 82)])); }
    t('túnel de 1 bloco vira duto sob pressão', passou() > 25, `${passou().toFixed(0)} em 6 s`);
    t('vazão do duto respeita a abertura', vmax <= 6.6, vmax.toFixed(1));
    let lat = 0; for (let x = 60; x < 70; x++) lat = Math.max(lat, x === 65 ? 0 : A.vz[idx(x, 88)]); t('jato: centro mais rápido que as laterais', A.vz[idx(65, 85)] > 1, `${A.vz[idx(65, 85)].toFixed(1)}`);
    for (let i = 0; i < 6000; i++) A.passo(); const a = j.h[idx(65, 70)] + A.w[idx(65, 70)], b = j.h[idx(65, 100)] + A.w[idx(65, 100)];
    t('vasos comunicantes: os dois lados igualam', Math.abs(a - b) < 0.1, `${a.toFixed(2)} / ${b.toFixed(2)}`);
    t('conserva dentro do duto', Math.abs(A.total() - v0) < 1, (A.total() - v0).toFixed(3));
    let agito = 0; let onde = ''; for (let i = 0; i < N; i++) { const v = A.w[i] > 0.05 ? Math.max(Math.abs(A.vx[i]), Math.abs(A.vz[i])) : 0; if (v > agito) { agito = v; onde = `${i % NX},${(i / NX) | 0} w${A.w[i].toFixed(2)}`; } } t('água parada fica parada', agito < 0.1, `${agito.toFixed(3)} ${onde}`);
  },
  equipamentos() {
    const j = rico(); let a, b, pl; // procura uma encosta onde caiba um túnel de verdade
    busca: for (let z = 100; z < 130; z += 2) for (const s of [1, -1]) { const x0 = Math.round(j.mundo.rioX(z)); for (let d = 6; d < 30; d++) { const x = x0 + d * s, y = j.h[idx(x0, z)] + 3; if (j.h[idx(x, z)] > y + 8 && j.h[idx(x, z + 18)] > y + 8) { a = { x, y, z }; b = { x, y, z: z + 18 }; pl = j.planejarTunel(a, b, 'adutora'); if (!pl.erro) break busca; } } }
    t('túnel planejado', pl && !pl.erro, `${pl?.vol} blocos, R$ ${pl?.custo} mi`);
    const cima = j.topoDe(idx(a.x, a.z + 9)), arv = j.mundo.arvores.filter((q, k) => !j.morta[k]).length; j.acao({ k: 'tunel', a, b, tam: 'adutora' }); roda(j, 60);
    t('túnel aberto', !j.tuneis.length && j.h[idx(a.x, a.z + 9)] === a.y && j.solido(a.x, a.y + 3, a.z + 9) && !j.solido(a.x, a.y + 2, a.z + 9));
    t('a montanha continua por cima', j.topoDe(idx(a.x, a.z + 9)) === cima); t('árvores do alto ficam', arv - j.mundo.arvores.filter((q, k) => !j.morta[k]).length < 8);
    t('comporta fora do vão é recusada', !!j.planejarAdufa(a.x, cima, a.z + 9).erro);
    const g = j.acao({ k: 'adufa', x: a.x, y: a.y, z: a.z + 9 }); t('comporta no túnel', g && g.cel.length === 3 && g.alt === 3, `${g?.cel.length} × ${g?.alt}`);
    // água alta de um lado, dentro do próprio túnel
    const A = j.agua, enche = () => { for (let z = a.z + 2; z < a.z + 8; z++) for (let x = a.x - 1; x <= a.x + 1; x++) A.w[idx(x, z)] = 6; }, depois = () => { let s = 0; for (let z = a.z + 10; z < a.z + 18; z++) for (let x = a.x - 1; x <= a.x + 1; x++) s += A.w[idx(x, z)]; return s; };
    enche(); roda(j, 5); t('fechada, segura a pressão', depois() < 0.01, depois().toFixed(3));
    j.acao({ k: 'adufaCtl', id: g.id, alvo: 0.3 }); enche(); roda(j, 2); const p = depois(); t('entreaberta, passa um jato', p > 0.3, p.toFixed(1));
    j.acao({ k: 'adufaCtl', id: g.id, modo: 'montante', limite: g.y + 4 }); enche(); roda(j, 0.3); t('automática abre com nível alto', g.alvo > 0.5, g.alvo.toFixed(2));
    const z0 = 150, xr = Math.round(j.mundo.rioX(z0)); let s; for (let d = 3; d < 20 && !s; d++) if (!j.planejarSirene(xr + d, z0).erro) s = j.acao({ k: 'sirene', x: xr + d, z: z0 });
    t('sirene na margem acha o rio', s && s.nivel != null, `nível ${s?.nivel?.toFixed(1)}, marca ${s?.limite}`); roda(j, 2); t('quieta com o rio normal', !s.ativa);
    j.eventos.length = 0; j.acao({ k: 'sireneCtl', id: s.id, limite: s.nivel - 0.5 }); roda(j, 1); t('toca quando passa da marca', s.ativa && j.eventos.some((e) => e.som === 'sirene'));
    const sv = JSON.parse(JSON.stringify(j.salvar())), k = new Jogo(sv.semente, sv), ii = idx(a.x, a.z + 9); t('save guarda túnel, comporta e sirene', k.adufas.length === 1 && k.sirenes.length === 1 && k.agua.teto[ii] === j.agua.teto[ii] && k.topoDe(ii - 0 + 3 * NX) === j.topoDe(ii + 3 * NX), `${(JSON.stringify(sv).length / 1024).toFixed(0)} KB`);
    j.acao({ k: 'demolir', id: g.id }); t('demolir reabre o vão', !j.adufaEm.size && j.agua.teto[ii] === a.y + 3 && !j.ocup[ii]);
    t('ações ruins recusadas', [{ k: 'tunel', a: { x: 1 }, b: {}, tam: 'x' }, { k: 'tunel', a, b, tam: 'constructor' }, { k: 'adufa', x: 5 }, { k: 'sirene' }].every((q) => !j.acao(q)));
  },
  rede() {
    const j = rico(); j.entrar('h', 'Ana', 0); const H = new Anfitriao(j), fila = []; let bytes = 0;
    const tam = (m) => Object.values(m).reduce((s, v) => s + (v?.byteLength ?? (typeof v === 'string' ? v.length : JSON.stringify(v ?? 0).length)), 0);
    let C; const praC = (m) => { bytes += tam(m); fila.push(structuredClone(m)); }; C = new Convidado((m) => H.receber('c1', structuredClone(m), praC), 'Beto', 2);
    const entrega = () => { while (fila.length) C.receber(fila.shift()); }; entrega();
    t('convidado recebe o mundo', C.j && C.pid === 'c1' && C.j.h.every((v, i) => v === j.h[i])); bytes = 0;
    const vive = (s) => { for (let i = 0; i < s * 10; i++) { j.passo(); H.quadro(0.1); entrega(); C.passo(); } };
    const pl = melhorBarragem(j, j.mundo.g2, 9, 'terra'); C.agir({ k: 'barragem', a: pl.a, b: pl.b, crista: pl.crista, mat: 'terra' }); vive(70);
    t('convidado constrói barragem', j.barragens[0]?.pronta && C.j.barragens[0]?.pronta);
    const i = idx(j.cidades[0].x + 30, 188), y = j.h[i]; C.enviar({ t: 'p', x: i % NX, y: y + 1, z: 188 }); C.agir({ k: 'bloco', i, y, t: 6 }); vive(2);
    t('bloco do convidado aparece nos dois', j.tipoEm(i, y) === 6 && C.j.tipoEm(i, y) === 6, `y ${y}`);
    vive(40); H.espalharMudancas(); H.estado(); entrega();
    const dif = [...j.h].filter((v, q) => Math.abs(v - C.j.h[q]) > 0.3).length, da = Math.abs(j.agua.total() - C.j.agua.total()) / j.agua.total();
    t('terreno igual', dif === 0, `${dif} diferenças`); t('água igual', da < 0.02, `${(da * 100).toFixed(2)}%`);
    t('dinheiro igual', C.j.dinheiro === j.dinheiro); t('tráfego por convidado', bytes / 112 < 90000, `${(bytes / 112 / 1024).toFixed(0)} KB/s`);
    H.receber('intruso', { t: 'a', a: { k: 'demolir', id: 1 } }, () => {}); t('quem não entrou não age', j.barragens.length === 1);
    { const x = 80, z = 20; for (const q of [x - 1, x + 1]) for (let k = 0; k < 4; k++) j.porBloco(idx(q, z), j.h[idx(q, z)], 3); C.agir({ k: 'adufa', x, y: Math.max(j.h[idx(x, z)], j.h[idx(x - 1, z)] - 3, j.h[idx(x + 1, z)] - 3), z }); vive(3); t('comporta aparece no convidado', j.adufas.length === 1 && C.j.adufas.length === 1 && C.j.adufaEm.size === j.adufaEm.size, j.eventos.at(-1)?.txt || ''); }
    H.sair('c1'); t('sair remove o jogador', !j.jogadores.c1);
  },
};
const N = NX * NZ;
const g = process.argv[2];
if (g) { grupos[g](); console.log(`${g}: ${ok} ok, ${ruim} falha(s)`); process.exit(ruim ? 1 : 0); }
const rs = await Promise.all(Object.keys(grupos).map((n) => new Promise((r) => {
  let s = ''; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), n]);
  p.stdout.setEncoding('utf8'); p.stdout.on('data', (d) => { s += d; }); p.stderr.on('data', (d) => { s += d; }); p.on('close', (c) => { console.log(s); r(c); });
})));
console.log(rs.some(Boolean) ? 'HÁ FALHAS' : 'TUDO OK'); process.exit(rs.some(Boolean) ? 1 : 0);
