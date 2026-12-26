// The night ground in 3D (plan 3.11): tonight's real moon (faint, high in a corner), far out-of-focus bubbles for depth, fine dust, and on the
// full tier a low mist along the floor. The aurora itself is the kit's CSS layer. Only colour and atmosphere: the faint gothic tint.
import * as THREE from "three";
import { ADD_LIGHT } from "../../../../components/scan/world/blend";
import { moonLit, moonPhase } from "../../../../components/scan/world/moon";
import { seeded } from "../scroll";

function moonTexture(phase: number): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  if (g) {
    const m = S / 2;
    const R = S * 0.3;
    const halo = g.createRadialGradient(m, m, R * 0.95, m, m, m);
    halo.addColorStop(0, "rgba(230,220,255,.18)");
    halo.addColorStop(1, "rgba(230,220,255,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, S, S);
    const lit = "rgba(236,232,250,.9)";
    const dark = "rgba(40,38,62,.75)";
    g.fillStyle = dark;
    g.beginPath();
    g.arc(m, m, R, 0, Math.PI * 2);
    g.fill();
    const waxing = phase < 0.5;
    const k = Math.cos(2 * Math.PI * phase);
    g.fillStyle = lit;
    g.beginPath();
    g.arc(m, m, R, -Math.PI / 2, Math.PI / 2, !waxing);
    g.fill();
    g.fillStyle = k > 0 ? dark : lit;
    g.beginPath();
    g.ellipse(m, m, Math.abs(k) * R, R, 0, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function discTexture(ring: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    if (ring) {
      gr.addColorStop(0, "rgba(255,255,255,0.05)");
      gr.addColorStop(0.78, "rgba(255,255,255,0.10)");
      gr.addColorStop(0.9, "rgba(255,255,255,0.35)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
    } else {
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(0.25, "rgba(255,255,255,.35)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const MIST_FRAGMENT = `uniform float t; varying vec2 v;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*n(p); p *= 2.03; a *= .5; } return s; }
void main(){ float f = fbm(v*vec2(4.,2.) + vec2(t*.03, 0.)) * fbm(v*vec2(2.,1.5) - vec2(t*.02, t*.01));
  float edge = smoothstep(0.,.35,v.y) * smoothstep(1.,.45,v.y) * smoothstep(0.,.15,v.x) * smoothstep(1.,.85,v.x);
  gl_FragColor = vec4(vec3(.42,.40,.62) * f * edge * .14, 1.); }`;

export class Night {
  readonly group = new THREE.Group();
  private readonly bokeh = new THREE.Group();
  private readonly dust: THREE.Points;
  private readonly mist: THREE.Mesh | null = null;
  private readonly mistMat: THREE.ShaderMaterial | null = null;
  private readonly owned: { dispose: () => void }[] = [];

  constructor(full: boolean, now = Date.now()) {
    const rnd = seeded(11);
    const moonMat = new THREE.SpriteMaterial({ map: moonTexture(moonPhase(now)), transparent: true, opacity: 0.2 + 0.25 * moonLit(moonPhase(now)), depthWrite: false });
    const moon = new THREE.Sprite(moonMat);
    moon.position.set(10, 6, -16);
    moon.scale.setScalar(3.6);
    this.group.add(moon, this.bokeh);
    const ringTex = discTexture(true);
    const tints = ["#5CF3FF", "#3D8BFF", "#FFC4E1", "#B79CFF"];
    for (let i = 0; i < (full ? 14 : 8); i += 1) {
      const mat = new THREE.SpriteMaterial({ map: ringTex, color: tints[i % 4], transparent: true, opacity: 0.05 + rnd() * 0.08, depthWrite: false, ...ADD_LIGHT });
      const s = new THREE.Sprite(mat);
      s.position.set((rnd() - 0.5) * 34, (rnd() - 0.5) * 20, -10 - rnd() * 18);
      s.scale.setScalar(0.6 + rnd() * 2.4);
      s.userData.v = 0.05 + rnd() * 0.12;
      this.bokeh.add(s);
      this.owned.push(mat);
    }
    const n = full ? 500 : 220;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      pos[i * 3] = (rnd() - 0.5) * 30;
      pos[i * 3 + 1] = (rnd() - 0.5) * 18;
      pos[i * 3 + 2] = (rnd() - 0.5) * 12 - 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const dustTex = discTexture(false);
    const dustMat = new THREE.PointsMaterial({ size: 0.045, map: dustTex, color: "#9FEFFF", transparent: true, opacity: 0.55, depthWrite: false, ...ADD_LIGHT });
    this.dust = new THREE.Points(geo, dustMat);
    this.group.add(this.dust);
    this.owned.push(moonMat, geo, dustMat, ringTex, dustTex, moonMat.map as THREE.Texture);
    if (full) {
      this.mistMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        ...ADD_LIGHT,
        uniforms: { t: { value: 0 } },
        vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
        fragmentShader: MIST_FRAGMENT,
      });
      const plane = new THREE.PlaneGeometry(36, 5.5);
      this.mist = new THREE.Mesh(plane, this.mistMat);
      this.mist.position.set(0, -4.2, -1);
      this.group.add(this.mist);
      this.owned.push(plane, this.mistMat);
    }
  }

  update(dt: number, t: number, calm: boolean) {
    if (!calm) return;
    for (const s of this.bokeh.children) {
      s.position.y += (s.userData.v as number) * dt;
      if (s.position.y > 11) s.position.y = -11;
    }
    this.dust.rotation.y = t * 0.01;
    if (this.mistMat) this.mistMat.uniforms.t.value = t;
  }

  /** The light theme has no night. */
  setVisible(v: boolean) {
    this.group.visible = v;
  }

  dispose() {
    for (const o of this.owned) o.dispose();
    this.group.removeFromParent();
  }
}
