import { Jogo } from './sim/jogo.js';
import { Cena } from './render/cena.js';
import { CORES } from './render/bonecos.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { Jogador } from './jogador.js';
import { hospedar, visitar, linkSala, limparCodigo } from './conexao.js';

const $ = (s) => document.querySelector(s), SAVE = 'represa-save-v2', PREF = 'represa-pref-v1';
const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const toque = matchMedia('(pointer:coarse)').matches;
const pref = Object.assign({ q: toque ? 'media' : 'alta', v: 0.6, nome: '', cor: Math.floor(Math.random() * 8) }, ler(PREF));
const app = {
  jogo: null, cena: null, ui: null, eu: null, som: new Audio(), vel: 1, jogando: false, meuId: 'h', H: null, C: null, avs: [],
  meuJogador() { return this.jogo.jogadores[this.meuId]; },
  // toda ação passa por aqui: executa já (dono do vale) ou manda para o dono (convidado)
  agir(a) { if (this.C) { this.C.agir(a); return true; } return this.jogo.acao(a, 'h'); },
  pedirVel(v) { if (this.C) this.C.enviar({ t: 'vel', v }); this.ui.mostrarVel(v); },
  eventos() { if (this.C) return this.avs.splice(0); const l = this.jogo.eventos.splice(0); this.H?.avisos(l); return l; },
  trocarVista() { const pe = !this.cena.pe; this.cena.modoPe(pe ? this.eu : null); document.body.classList.toggle('mapa', !pe); this.ui.ferramenta('ver'); $('#barra').hidden = pe; $('#b-vista').textContent = pe ? 'Mapa' : 'Voltar ao personagem'; if (!pe) document.exitPointerLock?.(); },
};
window.app = app; // útil para testes no console
document.body.classList.toggle('toque', toque);
const guardarPref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch { /* sem espaço */ } };
const nome = () => pref.nome.trim() || 'Jogador ' + (1 + pref.cor);
let avisouSave = false;
function salvar() {
  if (!app.jogando || app.C) return;
  try { localStorage.setItem(SAVE, JSON.stringify(app.jogo.salvar())); } catch { if (!avisouSave) { avisouSave = true; app.ui.aviso('alerta', 'O navegador não deixou salvar o jogo.'); } }
}
function abrir(jogo) { app.jogo = jogo; app.cena.montar(jogo); app.ui.ferramenta('ver'); app.ui.rot.clear(); $('#rotulos').replaceChildren(); app.eu.nasceu = false; }
function jogar() {
  $('#menu').hidden = true; $('#hud').hidden = false; app.som.volume(pref.v); app.som.iniciar();
  if (!app.C) { const p = app.jogo.jogadores.h; if (!p || p.nome !== nome()) { const n = app.jogo.entrar('h', nome(), pref.cor); if (p) Object.assign(n, { x: p.x, y: p.y, z: p.z }); } else p.cor = pref.cor; }
  app.cena.bonecos.meuId = app.meuId; if (!app.eu.nasceu) { app.eu.nascer(app.meuJogador()); app.eu.nasceu = true; }
  app.jogando = true; if (!app.cena.pe) app.trocarVista(); else $('#barra').hidden = true; app.ui.mochila();
}
function menu() { salvar(); app.jogando = false; document.exitPointerLock?.(); $('#mn-novo').textContent = 'Novo vale'; $('#mn-novo').classList.remove('forte'); $('#mn-novo').hidden = !!app.C; $('#mn-cont').hidden = false; $('#menu').hidden = false; $('#hud').hidden = true; $('#rotulos').replaceChildren(); app.ui.rot.clear(); }

setTimeout(() => {
  try {
    let salvo = ler(SAVE); try { app.jogo = new Jogo(salvo?.semente ?? 7, salvo); } catch (e) { console.error('save inválido', e); salvo = null; app.jogo = new Jogo(7); }
    app.cena = new Cena($('#cena'), app.jogo, pref.q); app.eu = new Jogador(app); app.ui = new UI(app);
    $('#carga').remove(); $('#mn-cont').hidden = !salvo; $('#mn-novo').classList.toggle('forte', !salvo); iniciar(!!salvo);
  } catch (e) { console.error(e); $('#carga').textContent = 'Este navegador não conseguiu abrir o jogo em 3D. Tente o Chrome ou o Edge atualizados.'; }
}, 30);

function iniciar(temSave) {
  let confirma = !temSave, usado = temSave; const st = (t) => { $('#mn-st').textContent = t; };
  $('#mn-cont').onclick = jogar;
  $('#mn-novo').onclick = () => {
    if (!confirma) { confirma = true; $('#mn-novo').textContent = 'Apagar o jogo salvo e começar de novo?'; return; }
    fecharSala(); if (usado) abrir(new Jogo(1 + Math.floor(Math.random() * 9999))); usado = true; confirma = false; $('#mn-novo').textContent = 'Novo vale'; jogar(); salvar();
  };
  $('#b-menu').onclick = () => { confirma = false; menu(); };
  $('#mn-q').value = pref.q; $('#mn-q').onchange = (e) => { pref.q = e.target.value; app.cena.definirQualidade(pref.q); guardarPref(); };
  $('#mn-v').value = pref.v; $('#mn-v').oninput = (e) => { pref.v = +e.target.value; app.som.volume(pref.v); guardarPref(); };
  $('#mn-nome').value = pref.nome; $('#mn-nome').placeholder = nome(); $('#mn-nome').oninput = (e) => { pref.nome = e.target.value; guardarPref(); };
  $('#mn-cores').innerHTML = CORES.map((c, i) => `<button data-c="${i}" aria-label="Cor ${i + 1}" class="${i === pref.cor ? 'sel' : ''}" style="background:#${c.toString(16).padStart(6, '0')}"></button>`).join('');
  $('#mn-cores').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; pref.cor = +b.dataset.c; for (const x of $('#mn-cores').children) x.classList.toggle('sel', x === b); guardarPref(); };

  // ───────── salas
  function fecharSala() { if (app.H) { app.H.fechar(); app.H = null; for (const id of Object.keys(app.jogo.jogadores)) if (id !== 'h') app.jogo.sair(id); } if (app.C) { app.C.fechar(); app.C = null; app.meuId = 'h'; } $('#mn-sala').hidden = true; $('#mn-abrir').hidden = $('#mn-entra').hidden = false; }
  $('#mn-abrir').onclick = async () => {
    const b = $('#mn-abrir'); b.disabled = true; st('Abrindo a sala…');
    try { usado = true; jogar(); app.H = await hospedar(app.jogo); app.H.vel = app.vel; $('#mn-cod').textContent = app.H.codigo; $('#mn-sala').hidden = false; $('#mn-abrir').hidden = $('#mn-entra').hidden = true; st('Mande o link ou o código. A sala fica aberta enquanto seu jogo estiver aberto.'); menu(); } catch (e) { st(e.message); menu(); }
    b.disabled = false;
  };
  $('#mn-copia').onclick = async () => { const l = linkSala(app.H.codigo); try { await navigator.clipboard.writeText(l); st('Link copiado.'); } catch { st(l); } };
  $('#mn-fecha').onclick = () => { fecharSala(); st('Sala fechada.'); };
  const entrar = async () => {
    const c = limparCodigo($('#mn-codigo').value); if (c.length < 6) return st('O código tem 6 letras ou números.'); const b = $('#mn-ir'); b.disabled = true; st('Entrando…'); salvar();
    try {
      const C = await visitar(c, nome(), pref.cor, (q, m) => { if (q === 'av') app.avs.push(...m.l); else if (q === 'feito') { if (m.k !== 'barragem' && m.k !== 'comporta') setTimeout(() => app.ui.depois(m.id), 60); } }, (txt) => { app.C = null; app.meuId = 'h'; const s = ler(SAVE); abrir(new Jogo(s?.semente ?? 7, s)); menu(); $('#mn-entra').hidden = $('#mn-abrir').hidden = false; $('#mn-novo').hidden = false; st(txt); });
      app.C = C; app.meuId = C.pid; app.avs.length = 0; abrir(C.j); $('#mn-entra').hidden = $('#mn-abrir').hidden = true; st('Você está no vale de um amigo. Para sair, recarregue a página.'); jogar();
    } catch (e) { st(e.message); } b.disabled = false;
  };
  $('#mn-ir').onclick = entrar; $('#mn-codigo').onkeydown = (e) => { if (e.key === 'Enter') entrar(); };
  const sala = limparCodigo(new URLSearchParams(location.search).get('sala')); if (sala) { $('#mn-codigo').value = sala; st('Escolha seu nome e toque em Entrar.'); }

  // ───────── entradas do mapa visto de cima
  const cv = $('#cena'), mapa = () => app.jogando && !app.cena.pe; let ini = null, dedos = 0, ultMove = 0;
  cv.addEventListener('pointerdown', (e) => { dedos++; ini = dedos === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY } : null; app.cena.voo = null; });
  addEventListener('pointerup', (e) => { dedos = Math.max(0, dedos - 1); if (ini && mapa() && e.target === cv && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) < 7) app.ui.clicar(app.cena.mirar(e.clientX, e.clientY)); ini = null; });
  addEventListener('pointercancel', () => { dedos = 0; ini = null; });
  cv.addEventListener('pointermove', (e) => { if (!mapa() || e.buttons || e.pointerType === 'touch' || performance.now() - ultMove < 45) return; ultMove = performance.now(); app.ui.mover(app.cena.mirar(e.clientX, e.clientY), e); });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  const tec = new Set(), F = ['ver', 'barragem', 'vertedouro', 'turbina', 'linha', 'tunel', 'adufa', 'sirene', 'solar', 'eolica', 'terreno'];
  addEventListener('keydown', (e) => {
    if (!app.jogando || e.ctrlKey || e.metaKey || e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    if (e.code === 'KeyM' && !e.repeat) app.trocarVista();
    if (e.code === 'KeyP') app.ui.velocidade(app.vel ? 0 : app.ui.ultVel || 1);
    if (e.code === 'Escape') { if (app.ui.a || app.ui.pl || app.ui.origem || app.ui.sel) { app.ui.sel = null; app.ui.limpar(); } else app.ui.ferramenta('ver'); }
    if (e.code === 'Enter' && e.target.tagName !== 'BUTTON') app.ui.construir();
    if (!mapa()) return; tec.add(e.code); if (/^Digit\d$/.test(e.code)) app.ui.ferramenta(F[(+e.code[5] || 10) - 1]); if (e.code === 'Space') { e.preventDefault(); app.ui.velocidade(app.vel ? 0 : app.ui.ultVel || 1); }
  });
  addEventListener('keyup', (e) => tec.delete(e.code)); addEventListener('blur', () => tec.clear());
  function camera(dt) {
    const c = app.cena, t = c.ctrl.target, d = c.cam.position.clone().sub(t), v = d.length() * dt * 0.7, l = Math.hypot(d.x, d.z) || 1, fx = -d.x / l, fz = -d.z / l; let mx = 0, mz = 0;
    if (tec.has('KeyW') || tec.has('ArrowUp')) { mx += fx; mz += fz; } if (tec.has('KeyS') || tec.has('ArrowDown')) { mx -= fx; mz -= fz; }
    if (tec.has('KeyD') || tec.has('ArrowRight')) { mx -= fz; mz += fx; } if (tec.has('KeyA') || tec.has('ArrowLeft')) { mx += fz; mz -= fx; }
    if (mx || mz) { c.voo = null; for (const p of [t, c.cam.position]) { p.x += mx * v; p.z += mz * v; } }
    const g = (tec.has('KeyQ') ? 1 : 0) - (tec.has('KeyE') ? 1 : 0); if (g) { const a = g * dt * 1.4, cs = Math.cos(a), sn = Math.sin(a); c.cam.position.set(t.x + d.x * cs + d.z * sn, c.cam.position.y, t.z - d.x * sn + d.z * cs); }
  }
  setInterval(salvar, 20000); addEventListener('visibilitychange', () => { if (document.hidden) salvar(); }); addEventListener('pagehide', salvar);

  // ───────── simulação e laço
  let ant = performance.now(), acum = 0, tUI = 0;
  function simular(dt, orc) { // devolve quantos passos deu
    let n = 0; const lim = performance.now() + orc, j = app.jogo;
    if (app.C) { const C = app.C; if (C.vel !== app.vel) app.ui.mostrarVel(C.vel); C.alvoPassos += dt * 10 * C.vel; if (C.alvoPassos - j.passos > 80) j.passos = Math.floor(C.alvoPassos); while (j.passos < C.alvoPassos && performance.now() < lim) { C.passo(); n++; } return n; }
    const H = app.H; if (H) { if (H.pedidoVel !== null) { app.ui.mostrarVel(H.pedidoVel); H.pedidoVel = null; } H.vel = app.vel; }
    acum = Math.min(acum + dt * (app.jogando || H?.c.size ? app.vel : 1), 2);
    if (app.jogando || H?.c.size) while (acum >= 0.1 && performance.now() < lim) { j.passo(); acum -= 0.1; n++; } else while (acum >= 0.1 && n < 2) { j.agua.passo(); acum -= 0.1; n++; }
    if (H) H.quadro(dt); else if (j.mudou.size > 4000) { j.mudou.clear(); j.voxMudou.clear(); j.mortasNovas.length = 0; }
    return n;
  }
  const mandarPos = () => { const p = app.meuJogador(); if (app.C && p) app.C.enviar({ t: 'p', x: p.x, y: p.y, z: p.z, ry: p.ry, rx: p.rx, item: p.item, gesto: p.gesto, anda: p.anda, voa: p.voa }); }; setInterval(mandarPos, 90);
  setInterval(() => { if (!document.hidden || !(app.H || app.C)) return; ant = performance.now(); simular(1, 400); }, 1000); // aba escondida: a sala continua viva
  function quadro(agora) {
    requestAnimationFrame(quadro); const dt = Math.min(0.1, Math.max(0, (agora - ant) / 1000)); ant = agora; const n = simular(dt, 14);
    if (app.jogando) {
      if (app.cena.pe) app.eu.quadro(dt); else camera(dt);
      if (agora - tUI > 200) { tUI = agora; app.ui.atualizar(); const j = app.jogo, A = j.agua, t = app.cena.ctrl.target; let perto = 0; for (let z = -8; z <= 8; z += 4) for (let x = -8; x <= 8; x += 4) { const X = Math.floor(t.x + x), Z = Math.floor(t.z + z); if (X >= 0 && Z >= 0 && X < 160 && Z < 224) perto = Math.max(perto, Math.min(1, Math.abs(A.fz[Z * 160 + X]) * 0.12)); } app.som.ambiente(app.vel ? 0.08 + perto : 0, app.vel ? j.chovendo : 0, app.vel && j.geracao ? Math.max(0, ...j.turbinas.map((u) => (u.mw > 0.2 ? 1 - Math.hypot(u.x - t.x, u.z - t.z) / 40 : 0))) : 0); }
    }
    app.cena.quadro(agora / 1000, dt, n > 0); if (app.jogando) app.ui.rotulos();
  }
  requestAnimationFrame(quadro);
}
