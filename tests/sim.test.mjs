// Testes da simulação: node tests/sim.test.mjs  (cada grupo roda em um processo, todos ao mesmo tempo)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Jogo } from '../js/sim/jogo.js';
import { idx } from '../js/sim/mundo.js';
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
      t(`semente ${s}: cidades secas e com lotes`, g.cidades.every((c) => c.vagas.length >= 25 && c.lotes.length > 4 && c.lotes.every((l) => g.agua.w[idx(l.x + 1, l.z + 1)] < 0.05)), g.cidades.map((c) => c.vagas.length).join());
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
    const antes = c.agua.total(); c.demolir(b); roda(c, 30); t('demolir solta a água', c.agua.total() < antes);
  },
};
const g = process.argv[2];
if (g) { grupos[g](); console.log(`${g}: ${ok} ok, ${ruim} falha(s)`); process.exit(ruim ? 1 : 0); }
const rs = await Promise.all(Object.keys(grupos).map((n) => new Promise((r) => {
  let s = ''; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), n]);
  p.stdout.on('data', (d) => { s += d; }); p.stderr.on('data', (d) => { s += d; }); p.on('close', (c) => { console.log(s); r(c); });
})));
console.log(rs.some(Boolean) ? 'HÁ FALHAS' : 'TUDO OK'); process.exit(rs.some(Boolean) ? 1 : 0);
