// Superfície da água: segue a simulação, com ondas levadas pela correnteza, cor por profundidade e espuma.
import * as THREE from 'three';
import { NX, NZ, idx, hash2 } from '../sim/mundo.js';

function texOndas() { // xy = inclinação, z = altura (espuma)
  const S = 256, h = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
  const r = (x, y, p, s) => { const x0 = Math.floor(x), y0 = Math.floor(y), f = (t) => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - x0), v = f(y - y0), m = (a) => ((a % p) + p) % p; const a = hash2(m(x0), m(y0), s), b = hash2(m(x0 + 1), m(y0), s), c = hash2(m(x0), m(y0 + 1), s), e = hash2(m(x0 + 1), m(y0 + 1), s); return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0, a = 0.5, p = 8; for (let o = 0; o < 4; o++) { v += a * (1 - Math.abs(r(x / S * p, y / S * p, p, 200 + o) * 2 - 1)); a *= 0.5; p *= 2; } h[y * S + x] = v; }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * S + x, dx = h[y * S + ((x + 1) % S)] - h[k], dy = h[((y + 1) % S) * S + x] - h[k];
    d[k * 4] = 128 + Math.max(-1, Math.min(1, dx * 9)) * 127; d[k * 4 + 1] = 128 + Math.max(-1, Math.min(1, dy * 9)) * 127; d[k * 4 + 2] = h[k] * 255; d[k * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

export class MalhaAgua {
  constructor(jogo, cena) {
    this.j = jogo; const VX = NX + 1, VZ = NZ + 1, n = VX * VZ;
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.dado = new Float32Array(n * 4); this.ind = new Uint32Array(NX * NZ * 6);
    for (let z = 0; z < VZ; z++) for (let x = 0; x < VX; x++) { const k = (z * VX + x) * 3; this.pos[k] = x; this.pos[k + 2] = z; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('dado', new THREE.BufferAttribute(this.dado, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(this.ind, 1).setUsage(THREE.DynamicDrawUsage)); this.g = g;
    this.u = { uT: { value: 0 }, uOnda: { value: texOndas() }, uBarro: { value: 0 } };
    const m = this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, transparent: true, envMapIntensity: 1.25 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 dado; varying vec4 vD; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD=dado; vW=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vD; varying vec3 vW; uniform float uT; uniform sampler2D uOnda; uniform float uBarro; vec3 onda; float espuma;`)
        .replace('#include <map_fragment>', `
        { vec2 v=vD.xy*.11; float vel=length(vD.xy); float p1=fract(uT*.22), p2=fract(uT*.22+.5), k=abs(p1*2.-1.);
          vec2 q=vW.xz*.09, vento=vec2(.012,.02)*uT;
          vec3 a=texture2D(uOnda,q-v*p1+vento).xyz, b=texture2D(uOnda,q*1.07-v*p2+.37+vento).xyz, c=texture2D(uOnda,q*.31+vento*.6).xyz;
          vec3 m=mix(a,b,k); onda=vec3((m.xy*2.-1.)*(.13+min(vel,5.)*.07)+(c.xy*2.-1.)*.09, m.z);
          float d=vD.z, ab=1.-exp(-d*.55);
          vec3 raso=mix(vec3(.075,.21,.19),vec3(.30,.24,.13),uBarro), fundo=mix(vec3(.008,.05,.062),vec3(.10,.085,.045),uBarro);
          espuma=clamp(vD.w,0.,1.)*smoothstep(.38,.72,m.z+vD.w*.32);
          float margem=(1.-smoothstep(.04,.3,d))*.22*smoothstep(.55,.8,m.z); espuma=max(espuma,margem);
          diffuseColor.rgb=mix(mix(raso,fundo,ab),vec3(.62,.72,.75)+.26*m.z,espuma);
          diffuseColor.a=max(mix(.5,.965,1.-exp(-d*.95)),espuma*.93)*smoothstep(.02,.1,d); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.75,espuma);')
        .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(-onda.x,0.,-onda.y,0.)).xyz*(1./(1.+length(vViewPosition)*.006)));');
    };
    this.malha = new THREE.Mesh(g, m); this.malha.frustumCulled = false; this.malha.receiveShadow = true; this.malha.renderOrder = 2; cena.add(this.malha);
    this.fora(cena); this.atualizar();
  }
  fora(cena) { // rio além do mapa
    const w = this.j.mundo, P = [], N = [], D = [], I = [];
    const trecho = (z0, z1) => { for (let z = z0; z < z1; z += 2) {
      const b = P.length / 3; for (const [zz, s] of [[z, -1], [z + 2, -1], [z + 2, 1], [z, 1]]) { P.push(w.rioX(zz) + s * (w.larguraRio(zz) + 2.5), w.leito(zz) + 1.9, zz); N.push(0, 1, 0); D.push(0, 2.4, 2.2, 0.1); }
      I.push(b, b + 1, b + 2, b, b + 2, b + 3); } };
    trecho(-220, 0); trecho(NZ, NZ + 220);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('dado', new THREE.Float32BufferAttribute(D, 4)); g.setIndex(I);
    const m = new THREE.Mesh(g, this.material); m.renderOrder = 2; cena.add(m);
  }
  atualizar() {
    const { h } = this.j, { w, fx, fz } = this.j.agua, VX = NX + 1, { pos, nor, dado, ind } = this, MIN = 0.045;
    let k = 0;
    for (let z = 0; z <= NZ; z++) for (let x = 0; x <= NX; x++) {
      let n = 0, sy = 0, sd = 0, vx = 0, vz = 0, mx = -1e9, mn = 1e9;
      for (let c = 0; c < 4; c++) {
        const a = x - (c & 1), b = z - (c >> 1); if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
        const i = b * NX + a, d = w[i]; if (d < MIN) continue;
        const H = h[i] + d; n++; sy += H; sd += d; if (H > mx) mx = H; if (H < mn) mn = H;
        const q = d < 0.25 ? 0.25 : d; vx += fx[i] / q; vz += fz[i] / q;
      }
      const v = z * VX + x; if (!n) { dado[v * 4 + 2] = 0; pos[v * 3 + 1] = -5; continue; }
      const y = sy / n; pos[v * 3 + 1] = y; vx /= n; vz /= n;
      const vel = Math.hypot(vx, vz), queda = mx - mn;
      dado[v * 4] = vx; dado[v * 4 + 1] = vz; dado[v * 4 + 2] = sd / n;
      const e = (vel - 2.6) * 0.28 + (queda > 0.35 ? (queda - 0.35) * 0.7 : 0), ant = dado[v * 4 + 3];
      dado[v * 4 + 3] = ant + ((e < 0 ? 0 : e > 1.2 ? 1.2 : e) - ant) * 0.15;
    }
    for (let z = 0; z <= NZ; z++) for (let x = 0; x <= NX; x++) {
      const v = z * VX + x; if (dado[v * 4 + 2] === 0) { nor[v * 3 + 1] = 1; continue; }
      const y = pos[v * 3 + 1], g = (q) => (dado[q * 4 + 2] === 0 ? y : pos[q * 3 + 1]);
      const a = x > 0 ? g(v - 1) : y, b = x < NX ? g(v + 1) : y, c = z > 0 ? g(v - VX) : y, d = z < NZ ? g(v + VX) : y;
      const nx = (a - b) * 0.5, nz = (c - d) * 0.5, l = 1 / Math.sqrt(nx * nx + nz * nz + 1); nor[v * 3] = nx * l; nor[v * 3 + 1] = l; nor[v * 3 + 2] = nz * l;
    }
    for (let z = 0, i = 0; z < NZ; z++) for (let x = 0; x < NX; x++, i++) if (w[i] >= MIN) { const v = z * VX + x; ind[k++] = v; ind[k++] = v + VX; ind[k++] = v + VX + 1; ind[k++] = v; ind[k++] = v + VX + 1; ind[k++] = v + 1; }
    const g = this.g; g.setDrawRange(0, k); g.index.needsUpdate = g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.dado.needsUpdate = true;
  }
}
