// Cena: câmera, luz do dia, céu, chuva, objetos instanciados e prévias de construção.
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { NX, NZ, idx, hash2 } from '../sim/mundo.js';
import { Terreno, texturas, materialVoxel } from './terreno.js';
import { MalhaAgua } from './agua-malha.js';
import * as M from './modelos.js';
import { Bonecos } from './bonecos.js';

export const QUALIDADES = {
  baixa: { px: 1, sombra: 0, bloom: false, arv: 0.45, msaa: 0 },
  media: { px: 1.25, sombra: 2048, bloom: true, arv: 0.8, msaa: 2 },
  alta: { px: 2, sombra: 4096, bloom: true, arv: 1, msaa: 4 },
};
const V = THREE.Vector3, Y = new V(0, 1, 0);

export class Cena {
  constructor(canvas, jogo, qualidade = 'alta') {
    this.j = jogo; this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.info.autoReset = false;
    this.c = new THREE.Scene(); this.c.fog = new THREE.Fog(0xb8cbd8, 160, 460);
    this.cam = new THREE.PerspectiveCamera(42, 1, 1, 900);
    this.ctrl = new MapControls(this.cam, canvas); Object.assign(this.ctrl, { enableDamping: true, dampingFactor: 0.09, minDistance: 14, maxDistance: 260, maxPolarAngle: 1.45, zoomToCursor: true });
    this.sol = new THREE.DirectionalLight(0xffffff, 3); this.sol.castShadow = true; this.c.add(this.sol, this.sol.target);
    this.sol.shadow.bias = -0.0004; this.sol.shadow.normalBias = 0.12; this.hemi = new THREE.HemisphereLight(0xbfd9f2, 0x6b5a40, 0.5); this.c.add(this.hemi);
    this.noite = { value: 0 }; this.ceu(); this.chuva();
    this.tex = texturas(r.capabilities.getMaxAnisotropy()); this.matT = materialVoxel(this.tex, this.noite); this.matM = M.materialModelo(this.noite);
    this.pmrem = new THREE.PMREMGenerator(r); this.tAmb = -99;
    this.pe = null; this.c.add(this.cam); this.luzes = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffb45e, 0, 16, 1.6); this.c.add(l); return l; }); this.bonecos = new Bonecos(this); this.montar(jogo); this.definirQualidade(qualidade);
    addEventListener('resize', () => this.tamanho());
  }
  montar(j) { // também usado ao trocar de jogo
    if (this.mundoG) { this.c.remove(this.mundoG); this.mundoG.traverse((o) => { o.geometry?.dispose(); }); }
    this.j = j; const g = this.mundoG = new THREE.Group(); this.c.add(g);
    this.terreno = new Terreno(j, g, this.matT); this.agua = new MalhaAgua(j, g);
    this.geoP ||= M.PREDIOS_GEO(); this.geoA ||= M.ARVORES_GEO();
    this.objs = new THREE.Group(); g.add(this.objs); this.arvG = new THREE.Group(); g.add(this.arvG); this.previa = new THREE.Group(); g.add(this.previa);
    this.vA = this.vO = -1; const s = j.mundo.sitios[0], z = j.mundo.g2;
    this.ctrl.target.set((j.mundo.rioX(z) + s.x) / 2, 18, z + 14); this.cam.position.set(this.ctrl.target.x + 34, 74, z + 112); this.sincronizar();
  }
  definirQualidade(q) {
    this.q = QUALIDADES[q] ? q : 'alta'; const c = QUALIDADES[this.q]; this.r.setPixelRatio(Math.min(devicePixelRatio, c.px));
    this.sol.castShadow = c.sombra > 0; if (c.sombra) { this.sol.shadow.mapSize.set(c.sombra, c.sombra); this.sol.shadow.map?.dispose(); this.sol.shadow.map = null; }
    this.comp?.dispose(); this.comp = null;
    if (c.bloom) { const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: c.msaa }); this.comp = new EffectComposer(this.r, rt); this.comp.addPass(new RenderPass(this.c, this.cam)); this.comp.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.28, 0.6, 1)); this.comp.addPass(new OutputPass()); }
    this.vA = -1; this.tamanho();
  }
  tamanho() { const w = innerWidth, h = innerHeight; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.comp?.setPixelRatio(this.r.getPixelRatio()); this.comp?.setSize(w, h); }

  // ───────── céu
  ceu() {
    this.uC = { sol: { value: new V(0, 1, 0) }, dia: { value: 1 }, nub: { value: 0.2 }, uT: { value: 0 }, hor: { value: new THREE.Color() } };
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.uC,
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 sol,hor; uniform float dia,nub,uT;
        float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fb(vec2 p){ float a=.5,r=0.; for(int i=0;i<5;i++){ r+=a*n(p); p=p*2.03+7.1; a*=.5; } return r; }
        void main(){ vec3 v=normalize(d); float e=max(v.y,0.);
          vec3 zen=mix(vec3(.006,.011,.028),vec3(.09,.24,.56),dia); vec3 c=mix(hor,zen,pow(smoothstep(0.,.75,e),.55));
          float s=max(dot(v,sol),0.); c+=vec3(1.,.55,.25)*pow(s,7.)*.32*dia*(1.-smoothstep(.1,.5,sol.y)); c+=vec3(1.,.85,.6)*(pow(s,260.)*1.2+smoothstep(.9994,.9998,s)*14.)*dia*(1.-nub*.9);
          float l=max(dot(v,-sol),0.); c+=vec3(.7,.8,1.)*smoothstep(.9993,.9997,l)*1.3*(1.-dia);
          vec2 g=v.xz/(abs(v.y)+.05)*70.; float st=step(.9965,h(floor(g)))*(1.-dia)*smoothstep(.05,.3,e); c+=st*.7*(1.-nub);
          if(v.y>.01){ vec2 p=v.xz/(v.y+.12)*1.5+uT*.004; float f=fb(p), k=smoothstep(.62-nub*.38,.9-nub*.3,f+.08*fb(p*3.)); float lz=clamp(fb(p+sol.xz*.12)-f+.55,0.,1.);
            vec3 nu=mix(vec3(.42,.46,.53),vec3(1.05,1.02,.98),lz)*mix(1.,.55,nub); nu=mix(nu,nu*vec3(1.2,.75,.55),(1.-smoothstep(.05,.4,sol.y))*.7); nu*=mix(.05,1.,dia); c=mix(c,nu,k*smoothstep(.01,.2,v.y)*.92); }
          gl_FragColor=vec4(c,1.); }` });
    this.domo = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), m); this.domo.frustumCulled = false; this.domo.renderOrder = -1; this.c.add(this.domo);
    this.cenaAmb = new THREE.Scene(); const d2 = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m.clone()); d2.material.uniforms = this.uC; d2.material.vertexShader = 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }'; this.cenaAmb.add(d2);
  }
  luz(tempo) {
    const j = this.j, a = (j.hora - 6) / 24 * Math.PI * 2, d = new V(Math.cos(a) * 0.85, Math.sin(a), 0.42).normalize(), nub = this.uC.nub.value += (Math.min(1, 0.12 + j.chovendo * 0.95) - this.uC.nub.value) * 0.02;
    const dia = THREE.MathUtils.smoothstep(d.y, -0.12, 0.22), baixo = 1 - THREE.MathUtils.smoothstep(d.y, 0.04, 0.5);
    this.uC.sol.value.copy(d); this.uC.dia.value = dia; this.uC.uT.value = tempo; this.noite.value = 1 - THREE.MathUtils.smoothstep(d.y, 0, 0.3);
    const hor = this.uC.hor.value.setRGB(0.035, 0.052, 0.09).lerp(new THREE.Color(0.56, 0.68, 0.78), dia).lerp(new THREE.Color(0.85, 0.5, 0.3), baixo * dia * 0.6 * (1 - nub)).multiplyScalar(1 - nub * 0.35);
    this.c.fog.color.copy(hor); const k = this.cam.position.distanceTo(this.ctrl.target); this.c.fog.near = 110 + k * 0.7 - nub * 60; this.c.fog.far = 430 + k * 0.6 - nub * 130;
    const lua = d.y < -0.02, dir = lua ? d.clone().negate() : d;
    this.sol.color.setRGB(1, 0.95, 0.86).lerp(new THREE.Color(1, 0.52, 0.24), baixo * 0.75); if (lua) this.sol.color.setRGB(0.55, 0.7, 1);
    this.sol.intensity = lua ? 1.5 * THREE.MathUtils.smoothstep(-d.y, 0.02, 0.25) : 3.4 * THREE.MathUtils.smoothstep(d.y, -0.02, 0.2) * (1 - nub * 0.75);
    this.hemi.intensity = 0.85 - 0.3 * dia; this.hemi.color.setRGB(0.3, 0.42, 0.68).lerp(new THREE.Color(0.75, 0.85, 0.95), dia);
    const R = Math.min(130, (this.pe ? 52 : 30) + k * 0.75), t = this.ctrl.target, s = this.sol.shadow.camera, passo = 2 * R / 1024;
    if (this.R !== R) { s.left = s.bottom = -R; s.right = s.top = R; s.near = 1; s.far = 420; s.updateProjectionMatrix(); this.R = R; }
    this.sol.target.position.set(Math.round(t.x / passo) * passo, t.y, Math.round(t.z / passo) * passo); this.sol.position.copy(this.sol.target.position).addScaledVector(dir, 200);
    if (Math.abs(j.t - this.tAmb) > 1.2) { this.tAmb = j.t; const v = this.pmrem.fromScene(this.cenaAmb, 0, 0.1, 100); this.c.environment = v.texture; this.rtAmb?.dispose(); this.rtAmb = v; }
  }
  chuva() {
    const n = 2600, p = new Float32Array(n * 6), a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random() * 90 - 45, y = Math.random() * 60, z = Math.random() * 90 - 45; p.set([x, y, z, x + 0.12, y + 1.5, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.uR = { uT: { value: 0 }, f: { value: 0 } };
    this.gotas = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.uR, vertexShader: 'uniform float uT; void main(){ vec3 p=position; float k=float(gl_VertexID%2)*1.5; p.y=mod(p.y-k-uT*46.,60.)+k-30.; gl_Position=projectionMatrix*viewMatrix*(modelMatrix*vec4(p,1.)); }', fragmentShader: 'uniform float f; void main(){ gl_FragColor=vec4(.7,.78,.86,.28*f); }' }));
    this.gotas.frustumCulled = false; this.gotas.renderOrder = 5; this.c.add(this.gotas);
  }

  // ───────── objetos
  inst(geo, lista, mat = this.matM) { // lista: {x,y,z,r,s,luz}
    if (!lista.length) return null; const g = geo.clone(), m = new THREE.InstancedMesh(g, mat, lista.length), t = new THREE.Matrix4(), q = new THREE.Quaternion(), l = new Float32Array(lista.length);
    lista.forEach((o, i) => { q.setFromAxisAngle(Y, o.r || 0); t.compose(new V(o.x, o.y, o.z), q, new V(o.s || 1, o.s || 1, o.s || 1)); m.setMatrixAt(i, t); l[i] = o.luz ?? 1; });
    g.setAttribute('luz', new THREE.InstancedBufferAttribute(l, 1)); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); return m;
  }
  limpar(g) { for (const o of [...g.children]) { g.remove(o); if (o.isGroup) o.children[0]?.geometry?.dispose(); o.geometry?.dispose(); o.dispose?.(); } }
  sincronizar() {
    const j = this.j;
    if (this.vA !== j.versaoArvores && !(this.esperaA > performance.now())) {
      this.vA = j.versaoArvores; this.esperaA = performance.now() + 700; this.limpar(this.arvG); const f = QUALIDADES[this.q || 'alta'].arv, l = [[], [], [], []], lg = [[], [], [], []];
      j.mundo.arvores.forEach((a, k) => { if (!j.morta[k] && hash2(a.x, a.z, 77) < f) l[a.t].push({ x: a.x + 0.5, y: j.mundo.base[a.i], z: a.z + 0.5, r: a.rot * Math.PI / 2, s: a.esc }); });
      for (const a of this.terreno.arvoresLonge) if (hash2(a.x, a.z, 77) < f) lg[a.t].push({ x: a.x, y: a.y, z: a.z, r: a.rot * Math.PI / 2, s: a.esc * 1.2 });
      l.forEach((q, t) => { const m = this.inst(this.geoA[t], q); if (m) this.arvG.add(m); }); lg.forEach((q, t) => { const m = this.inst(this.geoA[t], q); if (m) { m.castShadow = false; this.arvG.add(m); } });
    }
    if (this.vO !== j.versaoObjetos && !(this.esperaO > performance.now())) { this.vO = j.versaoObjetos; this.esperaO = performance.now() + 150; this.objetos(); }
  }
  objetos() {
    const j = this.j; this.limpar(this.objs); this.predios = []; this.paineis = []; this.rotores = [];
    const por = (m) => { if (m) this.objs.add(m); return m; };
    // terreno embaixo das comportas é desenhado na soleira
    const s = new Map(); for (const c of j.comportas) for (const i of c.eixo) s.set(i, c.soleira);
    for (const i of new Set([...s.keys(), ...this.terreno.soleiras.keys()])) if (s.get(i) !== this.terreno.soleiras.get(i)) j.sujar(i); this.terreno.soleiras = s;
    const grupos = new Map(); for (const c of j.cidades) for (const l of c.lotes) { const k = l.t * 6 + (l.v % 6); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push({ x: l.x + 3, y: c.y, z: l.z + 3, r: Math.floor(l.v / 3) * Math.PI / 2, c, luz: 0 }); }
    for (const [k, l] of grupos) { const m = por(this.inst(this.geoP[(k / 6) | 0][k % 6], l)); this.predios.push({ m, l }); }
    this.gU ||= { kaplan: M.usina('kaplan'), francis: M.usina('francis'), pelton: M.usina('pelton') };
    for (const t of Object.keys(this.gU)) por(this.inst(this.gU[t], j.turbinas.filter((u) => u.tipo === t).map((u) => ({ x: u.x, y: u.y, z: u.z, r: u.rot }))));
    this.gC ||= [M.comportaFixa(), M.comportaPainel(), M.torreLinha(), M.eolicaTorre(), M.eolicaPas(), M.solar(), M.guindaste()]; const g = this.gC, rot = (b) => Math.atan2(b.px, b.pz);
    for (const c of j.comportas) { const b = j.barragens.find((q) => q.id === c.barragem); if (!b) continue; const p = { x: c.x + 0.5, y: c.soleira - 0.2, z: c.z + 0.5, r: rot(b) }; por(this.inst(g[0], [{ ...p, s: 0.985 }])); this.paineis.push({ m: por(this.inst(g[1], [{ ...p, y: 0 }])), c }); }
    const eol = j.renovaveis.filter((r) => r.tipo === 'eolica'); por(this.inst(g[3], eol.map((r) => ({ x: r.x + 0.5, y: r.y, z: r.z + 0.5 }))));
    this.matPa ||= new THREE.MeshStandardMaterial({ color: 0xf2f4f5, roughness: 0.5 });
    for (const r of eol) { const o = new THREE.Group(); for (const q of g[4]) { const m = new THREE.Mesh(q, this.matPa); m.castShadow = true; o.add(m); } o.position.set(r.x + 0.5, r.y + 11.5, r.z + 2.2); this.objs.add(o); this.rotores.push(o); }
    por(this.inst(g[5], j.renovaveis.filter((r) => r.tipo === 'solar').map((r) => ({ x: r.x + 0.5, y: r.y, z: r.z + 0.5 }))));
    por(this.inst(g[6], j.barragens.filter((b) => b.obra).map((b) => ({ x: b.a.x + b.ux * 3, y: b.crista - 3, z: b.a.z + b.uz * 3, r: Math.atan2(-b.uz, b.ux) }))));
    this.linhas(por, g[2]); this.comportasESirenes();
  }
  comportasESirenes() {
    const j = this.j, geo = new THREE.BoxGeometry(1, 1, 1), mat = this.matE ||= { aco: new THREE.MeshStandardMaterial({ color: 0x5d7480, roughness: 0.55, metalness: 0.5 }), faixa: new THREE.MeshStandardMaterial({ color: 0xe0a92a, roughness: 0.7 }), branco: new THREE.MeshStandardMaterial({ color: 0xe9ecec, roughness: 0.7 }), verm: new THREE.MeshStandardMaterial({ color: 0xc23a2c, roughness: 0.6 }), luz: new THREE.MeshStandardMaterial({ color: 0xff3a20, emissive: 0xff2a10, emissiveIntensity: 5 }) };
    const cx = (m, x, y, z, w, h, d, g = this.objs) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(w, h, d); o.castShadow = o.receiveShadow = true; g.add(o); return o; }; this.folhas = []; this.luzS = [];
    for (const a of j.adufas) {
      const ex = a.dir[0] ? 0.3 : 1, ez = a.dir[0] ? 1 : 0.3; for (const c of a.cel) { const x = c.i % NX + 0.5, z = ((c.i / NX) | 0) + 0.5, h = c.t - c.c, g = new THREE.Group(); cx(mat.aco, 0, h / 2, 0, ex, h, ez, g); for (let k = 0; k < h; k++) cx(mat.aco, 0, k + 0.5, 0, a.dir[0] ? 0.46 : 1, 0.14, a.dir[0] ? 1 : 0.46, g); cx(mat.faixa, 0, 0.12, 0, a.dir[0] ? 0.36 : 1, 0.24, a.dir[0] ? 1 : 0.36, g); g.position.set(x, c.c, z); this.objs.add(g); this.folhas.push({ g, a, c }); }
      const m = a.cel.reduce((s, c) => Math.max(s, c.t), 0); if (!a.cel.some((c) => j.oco(c.i) && j.vox.has(c.i))) { const n = a.cel.length / 2 + 0.15; for (const s of [-1, 1]) cx(mat.faixa, a.x + 0.5 + (a.dir[0] ? 0 : s * n), m + a.alt / 2, a.z + 0.5 + (a.dir[0] ? s * n : 0), 0.35, a.alt + 1, 0.35); cx(mat.faixa, a.x + 0.5, m + a.alt + 0.5, a.z + 0.5, a.dir[0] ? 0.5 : n * 2 + 0.35, 0.4, a.dir[0] ? n * 2 + 0.35 : 0.5); }
    }
    for (const s of j.sirenes) {
      const x = s.x + 0.5, z = s.z + 0.5; cx(mat.branco, x, s.y + 1.7, z, 0.18, 3.4, 0.18); for (const d of [-1, 1]) { cx(mat.faixa, x + d * 0.35, s.y + 3.1, z, 0.42, 0.3, 0.3); cx(mat.faixa, x + d * 0.62, s.y + 3.1, z, 0.16, 0.5, 0.5); } this.luzS.push({ m: cx(mat.verm, x, s.y + 3.6, z, 0.34, 0.34, 0.34), s });
      const X = s.sx + 0.5, Z = s.sz + 0.5, n = Math.max(3, Math.ceil(s.limite - s.fundo) + 1); for (let k = 0; k < Math.min(n, 60); k++) cx(k % 2 ? mat.verm : mat.branco, X, s.fundo + k + 0.5, Z, 0.24, 1, 0.12); s._marca = cx(mat.faixa, X, s.limite, Z, 0.9, 0.14, 0.3); this.luzS.at(-1).marca = s._marca; delete s._marca;
    }
  }
  chao(x, z) { x = Math.max(0, Math.min(NX - 1, Math.round(x))); z = Math.max(0, Math.min(NZ - 1, Math.round(z))); return this.j.topoDe(idx(x, z)); }
  linhas(por, geo) {
    const j = this.j, torres = [], P = [];
    for (const l of j.linhas) {
      const A = j.no(l.a), B = j.no(l.b); if (!A || !B) continue;
      const borda = (n, o) => { if (n.id[0] !== 'C') return n.id[0] === 'R' ? { x: n.x + (n.tipo === 'solar' ? 5 : 3), z: n.z } : { x: n.x, z: n.z, y: n.y + 2.7 }; const d = Math.hypot(o.x - n.x, o.z - n.z); return { x: n.x + (o.x - n.x) / d * Math.min(n.r * 0.8, d * 0.45), z: n.z + (o.z - n.z) / d * Math.min(n.r * 0.8, d * 0.45) }; };
      const a = borda(A, B), b = borda(B, A), d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(d / 15)), r = Math.atan2(b.x - a.x, b.z - a.z), pts = [];
      for (let k = 0; k <= n; k++) { const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n, y = (k === 0 && a.y) || (k === n && b.y) || this.chao(x, z); torres.push({ x, y, z, r }); pts.push([x, y, z]); }
      const cx = Math.cos(r), cz = -Math.sin(r);
      for (let k = 0; k < n; k++) for (const [o, h] of [[-2.4, 5.8], [2.4, 5.8], [-1.7, 7.5], [1.7, 7.5]]) {
        const p = pts[k], q = pts[k + 1], at = (t) => [p[0] + (q[0] - p[0]) * t + cx * o, p[1] + (q[1] - p[1]) * t + h - 4 * t * (1 - t) * 1.1, p[2] + (q[2] - p[2]) * t + cz * o];
        for (let s = 0; s < 8; s++) P.push(...at(s / 8), ...at((s + 1) / 8));
      }
    }
    por(this.inst(geo, torres)); if (!P.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); this.matL ||= new THREE.LineBasicMaterial({ color: 0x23282c }); this.objs.add(new THREE.LineSegments(g, this.matL));
  }

  // ───────── prévias
  limparPrevia() { this.limpar(this.previa); }
  colunas(cel, cor, op = 0.5, atras = false) { // cel: [{x,z,y0,y1}]
    if (!cel.length) return; const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: op, depthWrite: false, depthTest: !atras, fog: false }), cel.length), t = new THREE.Matrix4();
    cel.forEach((c, i) => { const h = Math.max(0.1, c.y1 - c.y0); t.makeScale(1.01, h, 1.01).setPosition(c.x + 0.5, c.y0 + h / 2 + 0.03, c.z + 0.5); m.setMatrixAt(i, t); }); m.frustumCulled = false; m.renderOrder = 4; this.previa.add(m);
  }
  previaBarragem(p) {
    this.limparPrevia(); const h = { get: (i) => this.j.topoDe(i) }; this.colunas(p.celulas.map((c) => ({ x: c.i % NX, z: (c.i / NX) | 0, y0: h.get(c.i), y1: c.alvo })), p.erro ? 0xe5533d : 0xf2b544, 0.55);
    this.colunas(p.alagadas.map((i) => ({ x: i % NX, z: (i / NX) | 0, y0: p.nivel - 0.1, y1: p.nivel })), 0x2f9be8, 0.42);
    for (const q of [p.a, p.b]) this.marca(q.x, q.z, 0xffffff);
  }
  marca(x, z, cor = 0xffffff, r = 0.7) { const y = this.chao(x, z), m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.35, r * 0.35, 7, 12), new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.75, fog: false })); m.position.set(x + 0.5, y + 3.5, z + 0.5); m.renderOrder = 4; this.previa.add(m); }
  anel(x, z, r, cor) { const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.5, 48), new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.85, depthTest: false, fog: false, side: 2 })); m.rotation.x = -Math.PI / 2; m.position.set(x + 0.5, this.chao(x, z) + 1, z + 0.5); m.renderOrder = 4; this.previa.add(m); }

  // ───────── toque/clique: anda pelo raio até bater em uma coluna
  mirar(px, py, de = 0) {
    const n = new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), rc = this.rc ||= new THREE.Raycaster(); rc.setFromCamera(n, this.cam); const { origin: o, direction: d } = rc.ray, j = this.j;
    let t = Math.max(de, d.y < 0 ? (98 - o.y) / d.y : 0);
    for (; t < 700; t += 0.2) { const y = o.y + d.y * t; if (y < 0) return null; const x = Math.floor(o.x + d.x * t), z = Math.floor(o.z + d.z * t); if (x < 0 || z < 0 || x >= NX || z >= NZ) continue; const h = j.topoDe(idx(x, z)); if (y <= h) return { x, z, y: h, py: Math.max(1, Math.min(h - 1, Math.floor(y))) }; }
    return null;
  }
  tela(x, y, z) { const v = new V(x, y, z).project(this.cam); return v.z > 1 ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }
  modoPe(jogador) { // liga ou desliga a câmera do personagem
    this.pe = jogador; this.ctrl.enabled = !jogador; this.cam.near = jogador ? 0.12 : 1; this.cam.fov = jogador ? 68 : 42; this.cam.updateProjectionMatrix(); this.voo = null;
    if (!jogador) { const t = this.ctrl.target; this.cam.position.set(t.x + 26, t.y + 46, t.z + 52); }
  }
  lampadas() { // as 4 lâmpadas mais próximas iluminam de verdade
    if (!(performance.now() > (this.tL || 0))) return; this.tL = performance.now() + 500; const t = this.ctrl.target, l = [];
    for (const [i, m] of this.j.vox) { const x = i % NX, z = (i / NX) | 0; if (Math.abs(x - t.x) < 40 && Math.abs(z - t.z) < 40) for (const [y, b] of m) if (b === 9) l.push([Math.hypot(x - t.x, y - t.y, z - t.z), x, y, z]); }
    l.sort((a, b) => a[0] - b[0]); this.luzes.forEach((p, k) => { const q = l[k]; p.intensity = q ? 5 + 34 * this.noite.value : 0; if (q) p.position.set(q[1] + 0.5, q[2] + 1.4, q[3] + 0.5); });
  }
  irPara(x, z) { if (this.pe) return; const y = this.chao(x, z), d = this.cam.position.clone().sub(this.ctrl.target); this.voo = { alvo: new V(x, y, z), d: d.setLength(Math.min(d.length(), 75)) }; }

  quadro(tempo, dt, simulou) {
    const j = this.j; if (this.voo) { const k = 1 - Math.exp(-dt * 5); this.ctrl.target.lerp(this.voo.alvo, k); this.cam.position.lerp(this.voo.alvo.clone().add(this.voo.d), k); if (this.ctrl.target.distanceTo(this.voo.alvo) < 0.4) this.voo = null; }
    if (this.pe) this.ctrl.target.copy(this.pe.pos); else this.ctrl.update(); const t = this.ctrl.target; if (!this.pe) { const px = THREE.MathUtils.clamp(t.x, 0, NX), pz = THREE.MathUtils.clamp(t.z, 0, NZ); this.cam.position.x += px - t.x; this.cam.position.z += pz - t.z; t.x = px; t.z = pz;
    const chao = this.chao(this.cam.position.x, this.cam.position.z) + 3; if (this.cam.position.y < chao) this.cam.position.y = chao; }
    this.bonecos.quadro(dt, simulou); this.lampadas(); this.terreno.atualizar(); this.sincronizar(); if (simulou) this.agua.atualizar();
    this.agua.u.uT.value = tempo; this.agua.u.uBarro.value += (Math.min(0.75, Math.max(0, (j.agua.vazao - 55) / 90)) - this.agua.u.uBarro.value) * 0.01;
    this.uR.uT.value = tempo; this.uR.f.value += (j.chovendo - this.uR.f.value) * 0.03; this.gotas.visible = this.uR.f.value > 0.02; this.gotas.position.copy(this.cam.position).lerp(t, 0.35);
    this.luz(tempo); this.domo.position.copy(this.cam.position);
    for (const { m, l } of this.predios) { const a = m.geometry.attributes.luz; let mudou = false; l.forEach((o, i) => { const v = o.c.ligada ? (o.c.atendida > 0.97 ? 1 : o.c.atendida * (hash2(o.x, o.z, 1) < o.c.atendida ? 1 : 0)) : 0.1; if (Math.abs(a.array[i] - v) > 0.01) { a.array[i] = v; mudou = true; } }); if (mudou) a.needsUpdate = true; }
    for (const { m, c } of this.paineis) m.position.y = c.soleira + 0.05 + c.abertura * 4.2;
    for (const { g, a, c } of this.folhas || []) g.position.y = c.c + a.abertura * (c.t - c.c) * 0.97;
    for (const { m, s, marca } of this.luzS || []) { m.material = s.ativa && Math.floor(tempo * 3) % 2 ? this.matE.luz : this.matE.verm; marca.position.y = s.limite; }
    for (const r of this.rotores) r.rotation.z -= dt * j.vento * 3.2;
    this.r.info.reset(); if (this.comp) this.comp.render(dt); else this.r.render(this.c, this.cam);
  }
}
