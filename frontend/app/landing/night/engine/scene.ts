// The one 3D scene of the landing: the x-ray body on a fixed canvas behind the page. Nothing here knows about React: the page writes
// what it wants into `stage`, and this reads it. It draws only when the picture would change (a camera move, a scan, the lens, the slow
// turn), so a still page costs nothing and scrolling is left to the compositor.
import * as THREE from "three";
import { loadBody, type Body } from "./body";
import { stage } from "./stage";
import { damp } from "../scroll";
import { worldDprCap, type Tier } from "../perf/tier";

export type SceneTier = Exclude<Tier, "static">;

/** Anything closer to its target than this is there: no more frames are drawn for it. */
const SETTLED = 0.002;
/** The slow turn on its own, with nobody touching the page, is drawn at half rate. */
const IDLE_MS = 2000;

export class LandingScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
  private body: Body | null = null;
  private tier: SceneTier;
  private W = 1;
  private H = 1;
  private readonly cur = { bx: 1.55, cy: 0, z: 6.4, alpha: 0, ry: 0, lens: 0 };
  private readonly last = new Float64Array(9);
  private dirty = true;
  private frames = 0;
  private disposed = false;
  private readonly v = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement, tier: SceneTier, private readonly narrow: boolean) {
    this.tier = tier;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !narrow, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.resize();
  }

  /** Load the body. Resolves when it is on screen; rejects if the model cannot load (the page stays complete without it). */
  async loadBody(onProgress: (p: number) => void) {
    const body = await loadBody(onProgress);
    if (this.disposed) return body.dispose();
    this.body = body;
    this.scene.add(body.group);
    this.dirty = true;
    stage.api = {
      project: (organ) => {
        const mesh = body.mesh.get(organ);
        if (!mesh) return null;
        this.v.copy(mesh.userData.c as THREE.Vector3);
        mesh.localToWorld(this.v);
        const wy = this.v.y;
        this.v.project(this.camera);
        return { x: (this.v.x * 0.5 + 0.5) * this.W, y: (-this.v.y * 0.5 + 0.5) * this.H, wy };
      },
      organ: (organ) => {
        const c = body.centre.get(organ);
        return c ? { x: c.x, y: c.y, z: c.z } : null;
      },
      loaded: () => this.body !== null,
    };
    stage.ready = true;
  }

  setTier(tier: SceneTier) {
    this.tier = tier;
    this.resize();
  }

  resize() {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    // A full-screen canvas at a phone's or a Windows laptop's own pixel ratio is what made the old page stutter.
    const dpr = Math.min(window.devicePixelRatio || 1, worldDprCap(this.tier, this.narrow));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.W, this.H, false);
    this.camera.aspect = this.W / this.H;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  /** One frame: move towards what the page asks for, and draw only if the picture changed. */
  frame(dt: number, idleMs: number) {
    const body = this.body;
    if (this.disposed || !body) return;
    this.frames += 1;
    const calm = !stage.paused;
    const pose = stage.pose;
    const c = this.cur;
    const k = 1 - Math.pow(0.015, dt);
    c.bx += (pose.bx - c.bx) * k;
    c.cy += (pose.cy - c.cy) * k;
    c.z += (pose.z - c.z) * k;
    c.alpha += (pose.alpha - c.alpha) * k * 0.8;
    c.lens = damp(c.lens, stage.lens.r, 8, dt);
    if (pose.auto && calm) c.ry += dt * 0.22;
    else c.ry += (Math.round(c.ry / (Math.PI * 2)) * Math.PI * 2 - c.ry) * k;

    let glow = 0;
    for (const o of body.organs) {
      const key = o.userData.k as string;
      const want = stage.focus === key || (stage.focus === "uterus" && key === "ovaries") ? 1.1 : stage.active === "hero" ? 0.05 : 0;
      const u = (o.material as THREE.ShaderMaterial).uniforms.uGlow;
      glow += Math.abs(want - u.value);
      u.value += (want - u.value) * k;
    }

    const visible = c.alpha > 0.01;
    this.canvas.style.visibility = visible ? "visible" : "hidden";
    const now = [c.bx, c.cy, c.z, c.alpha, c.ry, c.lens, stage.scan, c.lens > 0.5 ? stage.lens.x : 0, c.lens > 0.5 ? stage.lens.y : 0];
    const moved = now.some((value, i) => Math.abs(value - this.last[i]) > SETTLED) || glow > 0.01;
    if (!visible || (!moved && !this.dirty)) return;
    if (!this.dirty && (idleMs > IDLE_MS || this.tier === "low") && this.frames % 2) return;
    this.last.set(now);
    this.dirty = false;

    body.group.rotation.y = c.ry;
    body.group.position.x = c.bx;
    const pr = this.renderer.getPixelRatio();
    for (const m of body.materials) {
      const u = m.uniforms;
      u.uScan.value = stage.scan;
      u.uAlpha.value = c.alpha;
      u.uLens.value.set(stage.lens.x * pr, (this.H - stage.lens.y) * pr);
      u.uLensR.value = c.lens * pr;
    }
    this.camera.position.set(0, c.cy, c.z);
    this.camera.lookAt(0, c.cy, 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.body?.dispose();
    this.renderer.dispose();
    stage.api = null;
    stage.ready = false;
  }
}
