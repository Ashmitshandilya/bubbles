// The steel chain, built in code (plan 3.11). Link shape: a stadium-shaped tube (two straight sides and two half circles) made with
// TubeGeometry along a closed curve, built once. Neighbouring links are turned 90 degrees, as in a real chain. All steel links of every chain
// share one InstancedMesh, all ghost links another (two draw calls however many chains there are). Ghost links are holographic: the same
// shape in a Fresnel shader that glows cyan at the edges and pulses slowly, so they read as "not real yet" instead of as broken steel.
// A small steel ring clasps the chain to each bubble. A chain means "these move together for you", never a cause: its thickness,
// colour and sag carry no meaning.
import * as THREE from "three";
import { ADD_LIGHT, blendFor } from "./blend";
import { advanceChain, createChain, linkCount, settleChain, type ChainSim } from "./chainSim";
import type { ChainSpec } from "./chainState";

const LINK_LENGTH = 0.56;
const LINK_WIDTH = 0.33;
const WIRE = 0.062;
const PITCH = LINK_LENGTH - 2 * WIRE - 0.035;
const MAX_LINKS = 160;

/** Anything a chain can clasp to: a position and a radius. */
export type Anchor = { pos: THREE.Vector3; radius: number };

class Stadium extends THREE.Curve<THREE.Vector3> {
  constructor(private len: number, private wid: number) {
    super();
  }
  getPoint(t: number, o = new THREE.Vector3()) {
    const h = (this.len - this.wid) / 2;
    const rr = this.wid / 2;
    const L = [2 * h, Math.PI * rr, 2 * h, Math.PI * rr];
    let s = t * (L[0] + L[1] + L[2] + L[3]);
    if (s < L[0]) return o.set(-rr, -h + s, 0);
    s -= L[0];
    if (s < L[1]) {
      const a = Math.PI - s / rr;
      return o.set(Math.cos(a) * rr, h + Math.sin(a) * rr, 0);
    }
    s -= L[1];
    if (s < L[2]) return o.set(rr, h - s, 0);
    s -= L[2];
    const a = -s / rr;
    return o.set(Math.cos(a) * rr, -h + Math.sin(a) * rr, 0);
  }
}

export type ChainHandle = {
  spec: ChainSpec;
  sim: ChainSim;
  a: Anchor;
  b: Anchor;
  carry: number;
  /** links drawn as steel right now (animates towards spec.forged, one link per beat) */
  shown: number;
  /** the forge glint: 0 to 1 along the chain, or -1 */
  glint: number;
};

const FORGE_BEAT = 0.22;

export class ChainSet {
  readonly root = new THREE.Group();
  private readonly geo: THREE.TubeGeometry;
  private readonly clasp: THREE.TorusGeometry;
  private readonly steel: THREE.MeshPhysicalMaterial;
  private readonly holo: THREE.ShaderMaterial;
  private readonly steelIM: THREE.InstancedMesh;
  private readonly holoIM: THREE.InstancedMesh;
  private readonly claspIM: THREE.InstancedMesh;
  private readonly chains: ChainHandle[] = [];
  private forgeClock = 0;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly qr = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly zed = new THREE.Vector3(0, 0, 1);
  private readonly mid = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly pa = new THREE.Vector3();
  private readonly pb = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  /** `detail` is the tube resolution: phones use fewer segments. */
  constructor(env: THREE.Texture, detail: "lite" | "full" = "full") {
    this.geo = new THREE.TubeGeometry(new Stadium(LINK_LENGTH, LINK_WIDTH), detail === "full" ? 96 : 48, WIRE, detail === "full" ? 14 : 8, true);
    this.clasp = new THREE.TorusGeometry(0.13, 0.035, detail === "full" ? 12 : 8, detail === "full" ? 36 : 20);
    // cool, a little blackened silver (the faint gothic tint); the light theme uses a darker gunmetal
    this.steel = new THREE.MeshPhysicalMaterial({ color: "#B4BBC8", metalness: 1, roughness: 0.2, envMap: env, envMapIntensity: 2.6, clearcoat: 0.4, clearcoatRoughness: 0.1 });
    this.holo = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      ...ADD_LIGHT,
      uniforms: { t: { value: 0 }, uDay: { value: 0 } },
      vertexShader:
        "varying vec3 vN, vV; void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.); vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
      fragmentShader:
        "uniform float t; uniform float uDay; varying vec3 vN, vV; void main(){ float f = pow(1. - abs(dot(normalize(vN), vV)), 2.2); float pulse = .75 + .25*sin(t*2.2); vec3 c = vec3(.36,.95,1.) * (f*2.6 + .12) * pulse; if(uDay > .5) gl_FragColor = vec4(vec3(0.,.42,.58), min(.9, (f*1.6 + .1) * pulse)); else gl_FragColor = vec4(c, 1.); }",
    });
    this.steelIM = new THREE.InstancedMesh(this.geo, this.steel, MAX_LINKS);
    this.holoIM = new THREE.InstancedMesh(this.geo, this.holo, MAX_LINKS);
    this.claspIM = new THREE.InstancedMesh(this.clasp, this.steel, 12);
    for (const m of [this.steelIM, this.holoIM, this.claspIM]) {
      m.frustumCulled = false;
      m.count = 0;
      this.root.add(m);
    }
    this.steelIM.setColorAt(0, this.tint.setRGB(1, 1, 1));
  }

  /** How many links a chain between these two bubbles needs. */
  static linksBetween(a: Anchor, b: Anchor): number {
    return linkCount(a.pos.distanceTo(b.pos) - a.radius - b.radius, PITCH);
  }

  add(spec: ChainSpec, a: Anchor, b: Anchor, settled = true): ChainHandle {
    const ends = this.ends(a, b);
    const sim = createChain(ends[0], ends[1], spec.total);
    const live: ChainHandle = { spec, sim, a, b, carry: 0, shown: settled ? spec.forged : 0, glint: -1 };
    if (settled) settleChain(sim, ends[0], ends[1]);
    this.chains.push(live);
    return live;
  }

  /** Set how many links are steel (one more each time a guess holds). Once it is whole the glint runs along it, once. */
  setForged(c: ChainHandle, forged: number) {
    const was = c.spec.forged;
    c.spec = { ...c.spec, forged, form: forged >= c.spec.total ? "full" : c.spec.form };
    if (forged >= c.spec.total && was < c.spec.total) c.glint = 0;
  }

  remove(c: ChainHandle) {
    const i = this.chains.indexOf(c);
    if (i >= 0) this.chains.splice(i, 1);
  }

  /** The two clasp points: on each bubble's surface, on the line between them. */
  private ends(a: Anchor, b: Anchor) {
    this.dir.subVectors(b.pos, a.pos).normalize();
    this.pa.copy(a.pos).addScaledVector(this.dir, a.radius * 1.02);
    this.pb.copy(b.pos).addScaledVector(this.dir, -b.radius * 1.02);
    return [{ x: this.pa.x, y: this.pa.y, z: this.pa.z }, { x: this.pb.x, y: this.pb.y, z: this.pb.z }] as const;
  }

  /** `calm` false: the chain does not move (reduced motion): it stays solved in its resting curve. */
  update(dt: number, t: number, calm: boolean) {
    let si = 0;
    let hi = 0;
    let ci = 0;
    this.forgeClock += dt;
    const step = this.forgeClock >= FORGE_BEAT;
    if (step) this.forgeClock = 0;
    for (const c of this.chains) {
      const [ea, eb] = this.ends(c.a, c.b);
      if (calm) c.carry = advanceChain(c.sim, ea, eb, dt, t, c.carry);
      else settleChain(c.sim, ea, eb, 2);
      if (step && c.shown !== c.spec.forged) c.shown += Math.sign(c.spec.forged - c.shown);
      if (c.glint >= 0) c.glint = c.glint + dt / 1.1 > 1.25 ? -1 : c.glint + dt / 1.1;
      const n = c.sim.n;
      // forged links grow from both ends towards the middle; ghosts sit in the middle
      const ghostFrom = Math.ceil(c.shown / 2);
      const ghostTo = n - Math.floor(c.shown / 2);
      const pts = c.sim.pts;
      for (let i = 0; i < n; i += 1) {
        this.mid.set((pts[i * 3] + pts[i * 3 + 3]) / 2, (pts[i * 3 + 1] + pts[i * 3 + 4]) / 2, (pts[i * 3 + 2] + pts[i * 3 + 5]) / 2);
        this.dir.set(pts[i * 3 + 3] - pts[i * 3], pts[i * 3 + 4] - pts[i * 3 + 1], pts[i * 3 + 5] - pts[i * 3 + 2]).normalize();
        this.q.setFromUnitVectors(this.up, this.dir);
        this.qr.setFromAxisAngle(this.up, (i % 2 ? Math.PI / 2 : 0) + Math.sin(i * 1.7) * 0.12);
        this.q.multiply(this.qr);
        this.m4.compose(this.mid, this.q, this.one);
        const ghost = c.shown < n && i >= ghostFrom && i < ghostTo;
        if (ghost) {
          if (hi < MAX_LINKS) this.holoIM.setMatrixAt(hi++, this.m4);
        } else if (si < MAX_LINKS) {
          this.steelIM.setMatrixAt(si, this.m4);
          // the forge glint: the links it passes over catch a cyan light
          const g = c.glint >= 0 ? Math.max(0, 1 - Math.abs(c.glint * 1.25 - i / n) * 6) : 0;
          this.steelIM.setColorAt(si, this.tint.setRGB(1 - g * 0.5, 1 + g * 1.2, 1 + g * 1.5));
          si += 1;
        }
      }
      // a small ring clasps the chain to each bubble
      const d = this.dir.subVectors(c.b.pos, c.a.pos).normalize().clone();
      for (const P of [ea, eb]) {
        this.q.setFromUnitVectors(this.zed, d);
        this.qr.setFromAxisAngle(this.zed, Math.PI / 2);
        this.q.multiply(this.qr);
        this.mid.set(P.x, P.y, P.z);
        this.m4.compose(this.mid, this.q, this.one);
        if (ci < 12) this.claspIM.setMatrixAt(ci++, this.m4);
      }
    }
    this.steelIM.count = si;
    this.holoIM.count = hi;
    this.claspIM.count = ci;
    this.holo.uniforms.t.value = calm ? t : 0;
    this.steelIM.instanceMatrix.needsUpdate = true;
    if (this.steelIM.instanceColor) this.steelIM.instanceColor.needsUpdate = true;
    this.holoIM.instanceMatrix.needsUpdate = true;
    this.claspIM.instanceMatrix.needsUpdate = true;
  }

  /** Whether every chain is asleep and settled, so a scene may stop drawing for it. */
  get resting(): boolean {
    return this.chains.every((c) => c.sim.asleep && c.shown === c.spec.forged && c.glint < 0);
  }

  setDay(day: boolean) {
    this.steel.color.set(day ? "#4A5260" : "#B4BBC8");
    this.holo.uniforms.uDay.value = day ? 1 : 0;
    blendFor(this.holo, day);
  }

  dispose() {
    this.geo.dispose();
    this.clasp.dispose();
    this.steel.dispose();
    this.holo.dispose();
    this.steelIM.dispose();
    this.holoIM.dispose();
    this.claspIM.dispose();
    this.root.removeFromParent();
  }
}
