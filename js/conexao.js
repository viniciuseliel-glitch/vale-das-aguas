// Transporte do multiplayer: WebRTC direto entre os navegadores (PeerJS só apresenta um ao outro).
import { Anfitriao, Convidado } from './sim/rede.js';

const PRE = 'vale-das-aguas-2-', LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', SITE = 'https://viniciuseliel-glitch.github.io/vale-das-aguas/';
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
export const novoCodigo = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => LETRAS[b % LETRAS.length]).join('');
export const limparCodigo = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const linkSala = (c) => (location.protocol === 'file:' ? SITE : location.origin + location.pathname) + '?sala=' + c;
const ida = (m) => (m.save ? { ...m, save: JSON.stringify(m.save) } : m), volta = (m) => { if (m && typeof m.save === 'string') m.save = JSON.parse(m.save); return m; };
const erroTxt = (e) => ({ 'peer-unavailable': 'Sala não encontrada. Confira o código e se o dono está com o jogo aberto.', network: 'Sem conexão com a internet.', 'browser-incompatible': 'Este navegador não faz conexão direta.' }[e?.type] || 'Não foi possível conectar.');
const abrir = (id) => new Promise((ok, no) => { if (!window.Peer) return no({ type: 'browser-incompatible' }); const p = id ? new window.Peer(id, { config: ICE, debug: 0 }) : new window.Peer({ config: ICE, debug: 0 }); const t = setTimeout(() => { p.destroy(); no({ type: 'network' }); }, 12000); p.once('open', () => { clearTimeout(t); ok(p); }); p.once('error', (e) => { clearTimeout(t); p.destroy(); no(e); }); });

export async function hospedar(jogo) {
  let p, codigo; try { codigo = novoCodigo(); p = await abrir(PRE + codigo); } catch (e) { throw new Error(erroTxt(e)); }
  const H = new Anfitriao(jogo), vistos = new Map(); H.codigo = codigo; const conexoes = new Map();
  p.on('connection', (c) => {
    const pid = c.peer, sai = () => { if (conexoes.get(pid) !== c) return; conexoes.delete(pid); vistos.delete(pid); H.sair(pid); };
    c.on('open', () => conexoes.set(pid, c)); c.on('data', (m) => { vistos.set(pid, Date.now()); H.receber(pid, m, (q) => { if (c.open) c.send(ida(q)); }); }); c.on('close', sai); c.on('error', sai);
  });
  p.on('disconnected', () => { if (!H.fim) setTimeout(() => { try { p.reconnect(); } catch { /* tenta na próxima */ } }, 2000); }); p.on('error', () => {});
  const r = setInterval(() => { for (const [id, t] of vistos) if (Date.now() - t > 15000) conexoes.get(id)?.close(); }, 4000);
  H.fechar = () => { H.fim = true; clearInterval(r); p.destroy(); }; return H;
}
export async function visitar(codigo, nome, cor, aoReceber, aoCair) {
  let p; try { p = await abrir(); } catch (e) { throw new Error(erroTxt(e)); }
  return new Promise((ok, no) => {
    const c = p.connect(PRE + codigo, { reliable: true, serialization: 'binary' }); let C = null, fim = false, pronto = false; const falha = (m) => { clearTimeout(t); if (fim) return; fim = true; p.destroy(); if (pronto) aoCair(m); else no(new Error(m)); };
    const t = setTimeout(() => falha('A sala não respondeu. Redes muito fechadas podem bloquear a conexão direta.'), 20000); let visto = Date.now();
    p.on('error', (e) => { if (!pronto) falha(erroTxt(e)); });
    c.on('open', () => { C = new Convidado((m) => { if (c.open) c.send(m); }, nome, cor); C.fechar = () => { fim = true; clearInterval(v); p.destroy(); }; });
    c.on('data', (m) => { visto = Date.now(); m = volta(m); const q = C.receber(m); if (q === 'oi') { pronto = true; clearTimeout(t); ok(C); } else if (q === 'nao') falha(m.txt); else aoReceber(q, m); });
    c.on('close', () => falha('A conexão com a sala caiu.')); const v = setInterval(() => { if (pronto && Date.now() - visto > 15000) { clearInterval(v); falha('O dono da sala saiu ou perdeu a conexão.'); } }, 3000);
  });
}
