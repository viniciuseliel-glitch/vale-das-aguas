import { Jogo } from './sim/jogo.js';
import { Cena } from './render/cena.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';

const $ = (s) => document.querySelector(s), SAVE = 'represa-save-v1', PREF = 'represa-pref-v1';
const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const pref = Object.assign({ q: matchMedia('(pointer:coarse)').matches ? 'media' : 'alta', v: 0.6 }, ler(PREF));
const app = { jogo: null, cena: null, ui: null, som: new Audio(), vel: 1, jogando: false };
window.app = app; // útil para testes no console
const guardarPref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch { /* sem espaço */ } };
let avisouSave = false;
function salvar() {
  if (!app.jogando) return;
  try { localStorage.setItem(SAVE, JSON.stringify(app.jogo.salvar())); } catch { if (!avisouSave) { avisouSave = true; app.ui.aviso('alerta', 'O navegador não deixou salvar o jogo.'); } }
}
function abrir(jogo) { app.jogo = jogo; app.cena.montar(jogo); app.ui.ferramenta('ver'); }
function jogar() { $('#menu').hidden = true; $('#hud').hidden = false; app.jogando = true; app.som.volume(pref.v); app.som.iniciar(); }

setTimeout(() => {
  try {
    let salvo = ler(SAVE); try { app.jogo = new Jogo(salvo?.semente ?? 7, salvo); } catch (e) { console.error('save inválido', e); salvo = null; app.jogo = new Jogo(7); }
    app.cena = new Cena($('#cena'), app.jogo, pref.q); app.ui = new UI(app);
    $('#carga').remove(); $('#mn-cont').hidden = !salvo; $('#mn-novo').classList.toggle('forte', !salvo); iniciar(!!salvo);
  } catch (e) { console.error(e); $('#carga').textContent = 'Este navegador não conseguiu abrir o jogo em 3D. Tente o Chrome ou o Edge atualizados.'; }
}, 30);

function iniciar(temSave) {
  let confirma = !temSave, usado = temSave;
  $('#mn-cont').onclick = jogar;
  $('#mn-novo').onclick = () => {
    if (!confirma) { confirma = true; $('#mn-novo').textContent = 'Apagar o jogo salvo e começar de novo?'; return; }
    if (usado) abrir(new Jogo(1 + Math.floor(Math.random() * 9999))); usado = true; confirma = false; $('#mn-novo').textContent = 'Novo vale'; jogar(); salvar();
  };
  $('#b-menu').onclick = () => { salvar(); app.jogando = false; confirma = false; $('#mn-novo').textContent = 'Novo vale'; $('#mn-novo').classList.remove('forte'); $('#mn-cont').hidden = false; $('#menu').hidden = false; $('#hud').hidden = true; $('#rotulos').replaceChildren(); app.ui.rot.clear(); };
  $('#mn-q').value = pref.q; $('#mn-q').onchange = (e) => { pref.q = e.target.value; app.cena.definirQualidade(pref.q); guardarPref(); };
  $('#mn-v').value = pref.v; $('#mn-v').oninput = (e) => { pref.v = +e.target.value; app.som.volume(pref.v); guardarPref(); };

  const cv = $('#cena'); let ini = null, dedos = 0, ultMove = 0;
  cv.addEventListener('pointerdown', (e) => { dedos++; ini = dedos === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY } : null; app.cena.voo = null; });
  addEventListener('pointerup', (e) => { dedos = Math.max(0, dedos - 1); if (ini && app.jogando && e.target === cv && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) < 7) app.ui.clicar(app.cena.mirar(e.clientX, e.clientY)); ini = null; });
  addEventListener('pointercancel', () => { dedos = 0; ini = null; });
  cv.addEventListener('pointermove', (e) => { if (!app.jogando || e.buttons || e.pointerType === 'touch' || performance.now() - ultMove < 45) return; ultMove = performance.now(); app.ui.mover(app.cena.mirar(e.clientX, e.clientY), e); });
  cv.addEventListener('pointerleave', () => { $('#dicaMouse').hidden = true; });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  const tec = new Set(), F = ['ver', 'barragem', 'vertedouro', 'turbina', 'linha', 'solar', 'eolica', 'terreno'];
  addEventListener('keydown', (e) => {
    if (!app.jogando || e.ctrlKey || e.metaKey) return; tec.add(e.code);
    if (/^Digit[1-8]$/.test(e.code)) app.ui.ferramenta(F[+e.code[5] - 1]);
    if (e.code === 'Space') { e.preventDefault(); app.ui.velocidade(app.vel ? 0 : app.ui.ultVel || 1); }
    if (e.code === 'Escape') { if (app.ui.a || app.ui.pl || app.ui.origem || app.ui.sel) { app.ui.sel = null; app.ui.limpar(); } else app.ui.ferramenta('ver'); }
    if (e.code === 'Enter' && e.target.tagName !== 'BUTTON') app.ui.construir();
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

  let ant = performance.now(), acum = 0, tUI = 0;
  function quadro(agora) {
    requestAnimationFrame(quadro); const dt = Math.min(0.1, (agora - ant) / 1000); ant = agora; let n = 0;
    acum = Math.min(acum + dt * (app.jogando ? app.vel : 1), 2); const lim = performance.now() + 14;
    if (app.jogando) while (acum >= 0.1 && performance.now() < lim) { app.jogo.passo(); acum -= 0.1; n++; } else { while (acum >= 0.1 && n < 2) { app.jogo.agua.passo(); acum -= 0.1; n++; } }
    if (app.jogando) { camera(dt); if (agora - tUI > 200) { tUI = agora; app.ui.atualizar(); const j = app.jogo; app.som.ambiente(app.vel ? Math.min(1, 24 / app.cena.cam.position.distanceTo(app.cena.ctrl.target) + j.agua.vazao / 300) : 0, app.vel ? j.chovendo : 0, app.vel && j.geracao ? Math.min(1, 0.2 + j.geracao / 60) : 0); } }
    app.cena.quadro(agora / 1000, dt, n > 0); if (app.jogando) app.ui.rotulos();
  }
  requestAnimationFrame(quadro);
}
