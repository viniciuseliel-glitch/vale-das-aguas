// Som sintetizado: rio e turbinas no fundo, avisos curtos.
export class Audio {
  constructor() { this.vol = 0.6; }
  iniciar() {
    if (this.c) { this.c.resume(); return; }
    const c = this.c = new (window.AudioContext || window.webkitAudioContext)(); this.m = c.createGain(); this.m.gain.value = this.vol; this.m.connect(c.destination);
    const n = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6; }
    const f = (tipo, freq, dest) => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; const q = c.createBiquadFilter(); q.type = tipo; q.frequency.value = freq; const g = c.createGain(); g.gain.value = 0; s.connect(q).connect(g).connect(this.m); s.start(0, Math.random() * 2); return g; };
    this.rio = f('lowpass', 900); this.chuva = f('highpass', 1800);
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 60; this.tur = c.createGain(); this.tur.gain.value = 0; o.connect(this.tur).connect(this.m); o.start();
  }
  volume(v) { this.vol = v; if (this.m) this.m.gain.setTargetAtTime(v, this.c.currentTime, 0.05); }
  ambiente(rio, chuva, tur) { if (!this.c) return; const t = this.c.currentTime; this.rio.gain.setTargetAtTime(rio * 0.3, t, 0.5); this.chuva.gain.setTargetAtTime(chuva * 0.22, t, 0.8); this.tur.gain.setTargetAtTime(tur * 0.035, t, 0.5); }
  nota(f, q = 0, dur = 0.25, tipo = 'sine', v = 0.16) { if (!this.c) return; const t = this.c.currentTime + q, o = this.c.createOscillator(), g = this.c.createGain(); o.type = tipo; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); o.connect(g).connect(this.m); o.start(t); o.stop(t + dur + 0.05); }
  sirene(v = 1) { // sobe e desce, como sirene de barragem
    if (!this.c || v < 0.02) return; const t = this.c.currentTime, o = this.c.createOscillator(), g = this.c.createGain(), f = this.c.createBiquadFilter(); o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 1500;
    o.frequency.setValueAtTime(320, t); o.frequency.linearRampToValueAtTime(760, t + 1); o.frequency.linearRampToValueAtTime(320, t + 2.3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13 * v, t + 0.2); g.gain.setValueAtTime(0.13 * v, t + 1.9); g.gain.linearRampToValueAtTime(0, t + 2.35); o.connect(f).connect(g).connect(this.m); o.start(t); o.stop(t + 2.4);
  }
  tocar(k) {
    if (k === 'sirene') return this.sirene(0.7);
    if (k === 'clique') this.nota(620, 0, 0.07, 'triangle', 0.08);
    else if (k === 'bate') this.nota(150 + Math.random() * 60, 0, 0.07, 'square', 0.035);
    else if (k === 'quebra') { this.nota(210, 0, 0.09, 'square', 0.05); this.nota(130, 0.04, 0.12, 'triangle', 0.14); }
    else if (k === 'poe') this.nota(260 + Math.random() * 40, 0, 0.09, 'triangle', 0.2);
    else if (k === 'agua') [500, 380, 620].forEach((f, i) => this.nota(f, i * 0.05, 0.14, 'sine', 0.09));
    else if (k === 'erro') { this.nota(190, 0, 0.16, 'square', 0.05); this.nota(150, 0.1, 0.2, 'square', 0.05); }
    else if (k === 'obra') { this.nota(120, 0, 0.18, 'triangle', 0.25); this.nota(240, 0.05, 0.1, 'square', 0.04); }
    else if (k === 'perigo') for (let i = 0; i < 4; i++) this.nota(i % 2 ? 520 : 700, i * 0.24, 0.24, 'sawtooth', 0.06);
    else if (k === 'nivel' || k === 'missao') [523, 659, 784, 1047].forEach((f, i) => this.nota(f, i * 0.1, 0.5));
    else [440, 660].forEach((f, i) => this.nota(f, i * 0.09, 0.3));
  }
}
