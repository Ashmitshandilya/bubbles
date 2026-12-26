// The one 3D scene of the landing: a fixed full-screen canvas behind the page. The x-ray body and the night ground live in the main scene;
// the playground and the learning-loop chain are small panels drawn into the rectangle of a DOM element. Nothing here knows about React:
// the page writes what it wants into `stage`, and this reads it every frame.
import * as THREE from "three";
import { buildStudio, type Studio } from "../../../../components/scan/world/studio";
import { loadBody, type Body } from "./body";
import { Night } from "./night";
import type { Panel } from "./panels";
import { stage } from "./stage";
import { damp } from "../scroll";
import { worldDprCap, type Tier } from "../perf/tier";

export type SceneTier = Exclude<Tier, "static">;

export class LandingScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
  readonly studio: Studio;
  private readonly night: Night;
  private body: Body | null = null;
  private readonly panels: Panel[] = [];
  private tier: SceneTier;
  private W = 1;
  private H = 1;
  private readonly cur = { bx: 1.55, cy: 0, z: 6.4, alpha: 0, ry: 0, lens: 0 };
  private t = 0;
  private disposed = false;
  private readonly v = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement, tier: SceneTier, private readonly narrow: boolean) {
    this.tier = tier;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !narrow, alpha: true, powerPreference: "high-performance" });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.studio = buildStudio(this.renderer, tier === "full" ? 256 : 128);
    this.night = new Night(tier === "full");
    this.scene.add(this.night.group);
    this.resize();
  }

  get soapTier() {
    return this.tier;
  }

  /** Load the body. Resolves when it is on screen; rejects if the model cannot load (the page stays complete without it). */
  async loadBody(onProgress: (p: number) => void) {
    const body = await loadBody(onProgress);
    if (this.disposed) return body.dispose();
    this.body = body;
    this.scene.add(body.group);
    body.setDay(stage.day);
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

  addPanel(p: Panel) {
    this.panels.push(p);
  }

  setTier(tier: SceneTier) {
    this.tier = tier;
    this.resize();
  }

  setDay(day: boolean) {
    this.body?.setDay(day);
    this.night.setVisible(!day);
    for (const p of this.panels) p.setDay(day);
  }

  resize() {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.narrow ? Math.min(1.5, worldDprCap(this.tier)) : worldDprCap(this.tier));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.W, this.H, false);
    this.camera.aspect = this.W / this.H;
    this.camera.updateProjectionMatrix();
  }

  /** One frame. `draw` false keeps the physics and the targets moving but skips the GPU work (idle throttle). */
  frame(dt: number, draw: boolean) {
    if (this.disposed) return;
    this.t += stage.paused ? 0 : dt;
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
    this.night.update(dt, this.t, calm);

    const body = this.body;
    if (body) {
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
      for (const o of body.organs) {
        const key = o.userData.k as string;
        const want = stage.focus === key || (stage.focus === "uterus" && key === "ovaries") ? 1.1 : stage.active === "hero" ? 0.05 : 0;
        const u = (o.material as THREE.ShaderMaterial).uniforms.uGlow;
        u.value += (want - u.value) * k;
      }
    }
    this.camera.position.set(0, c.cy, c.z);
    this.camera.lookAt(0, c.cy, 0);

    const rects: { p: Panel; r: DOMRect }[] = [];
    for (const p of this.panels) {
      const r = p.el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < this.H && r.width > 0) {
        p.update(dt, this.t, calm, r);
        rects.push({ p, r });
      }
    }
    if (!draw) return;
    const r = this.renderer;
    r.setScissorTest(false);
    r.setViewport(0, 0, this.W, this.H);
    r.clear();
    const mainVisible = this.night.group.visible || (body !== null && c.alpha > 0.01);
    this.canvas.style.visibility = mainVisible || rects.length ? "visible" : "hidden";
    if (mainVisible) r.render(this.scene, this.camera);
    for (const { p, r: rect } of rects) p.render(r, rect);
    r.setScissorTest(false);
  }

  dispose() {
    this.disposed = true;
    for (const p of this.panels) p.dispose();
    this.body?.dispose();
    this.night.dispose();
    this.studio.dispose();
    this.renderer.dispose();
    stage.api = null;
    stage.ready = false;
  }
}
