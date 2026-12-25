// Jogador simulado: mede o ritmo da economia. node tests/jogador.mjs [minutos=45]
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Jogo } from '../js/sim/jogo.js';
import { TURBINAS } from '../js/dados.js';
import { melhorBarragem, melhorPonto, vertedouro } from './ajuda.mjs';
const min = +(process.argv[2] || 45), semente = +process.argv[3];
if (!semente) {
  const rs = await Promise.all([3, 7, 42].map((s) => new Promise((r) => { let o = ''; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), min, s]); p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', () => r(o)); })));
  console.log(rs.join('\n')); process.exit();
}
const j = new Jogo(semente), log = []; j.blocosPostos = 10;
console.log(`semente ${semente}\n min  mês     R$ mi   pop luz  ger/dem MW  cap  nív missão`);
const turbinar = (b) => {
  const c = melhorPonto(j, b);
  for (const tp of j.nivel >= 3 ? ['francis', 'kaplan'] : ['kaplan']) for (const d of [0, -5, 5, -10, 10, -15, 15]) {
    const q = j.ponto(b, c + d, 0), p = j.planejarTurbina(q.x, q.z, tp);
    if (!p.erro && !p.aviso && p.mw > 3 && p.custo < j.dinheiro - 5) return j.construirTurbina(p);
  }
  return null;
};
let naRede = null;
const ligar = (id) => { const alvo = naRede || 'C0'; const p = j.planejarLinha(id, alvo); if (!p.erro) j.construirLinha(p); naRede = 'C0'; };
for (let i = 0; i < min * 600; i++) {
  j.passo();
  for (const e of j.eventos.splice(0)) if (e.tipo === 'perigo' || /nível/.test(e.txt)) log.push(`  ${(j.t / 60).toFixed(1)}min ${e.txt}`);
  if (i % 50) continue;
  const cap = j.turbinas.reduce((s, u) => s + (u.mwMax || 0), 0), falta = j.demanda * 1.25 > cap * 0.8;
  const [b1, b2] = j.barragens;
  if (!b1) { const p = melhorBarragem(j, j.mundo.g2, 10, 'terra'); j.construirBarragem(p); }
  else if (b1.pronta && !j.turbinas.length) { const u = turbinar(b1); if (u) ligar(u.id); }
  else if (b1.pronta && j.comportas.filter((c) => c.barragem === b1.id).length < 3 && j.dinheiro > 8) { if (vertedouro(j, b1).erro) b1.semLugar = 1; }
  if (b1?.pronta && j.turbinas.length) {
    if (j.missaoAtual()?.id === 'sirene' && j.dinheiro > 5) { const z = 170, x = Math.round(j.mundo.rioX(z)); for (let d = 3; d < 25 && !j.sirenes.length; d++) j.acao({ k: 'sirene', x: x + d, z }); }
    if (j.missaoAtual()?.id === 'tunel') { j.dinheiro -= 8; j.missao++; } // o simulado só paga o preço de um túnel com comporta
    if (!j.cidades[1].ligada && j.missao >= 5 && j.dinheiro > 15) ligar('C1');
    if (falta && j.dinheiro > 24) { let u = null; for (const b of [b1, b2]) if (b?.pronta && !u) u = turbinar(b); if (u) ligar(u.id); }
    if (!b2 && j.dinheiro > 60 && j.missao >= 7) { const p = melhorBarragem(j, j.mundo.g1, 13, 'terra'); if (!p.erro && p.custo < j.dinheiro) j.construirBarragem(p); }
    if (b2?.pronta && j.comportas.filter((c) => c.barragem === b2.id).length < 3 && j.dinheiro > 8) vertedouro(j, b2);
    if (b2 && !j.cidades[2].ligada && j.dinheiro > 40) ligar('C2');
    if (falta && j.nivel >= 3 && j.dinheiro > 60 && j.renovaveis.length < 12) { for (let k = 0; k < 60; k++) { const p = j.planejarRenovavel(10 + Math.floor(j.rnd() * 140), 10 + Math.floor(j.rnd() * 200), 'eolica'); if (!p.erro && p.fator > 0.9) { ligar(j.construirRenovavel(p).id); break; } } }
  }
  for (const b of [b1, b2]) if (b?.rompida && !b.obra && j.custoReparo(b) < j.dinheiro) { j.reparar(b); }
  if (i % (Math.max(1, Math.round(min / 9)) * 600) === 0) console.log(`${(i / 600).toFixed(0).padStart(4)} ${String(j.mesAbs).padStart(4)} ${j.dinheiro.toFixed(0).padStart(9)} ${j.popLuz().toFixed(0).padStart(9)}  ${j.geracao.toFixed(1).padStart(5)}/${j.demanda.toFixed(1).padEnd(5)} ${cap.toFixed(0).padStart(4)}  ${j.nivel}  ${j.missao}`);
}
console.log(log.slice(0, 14).join('\n'));
