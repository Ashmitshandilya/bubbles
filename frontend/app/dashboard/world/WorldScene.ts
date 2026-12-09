// The one 3D scene of the home world (plan section 4): the x-ray body in the middle, one soap-film bubble per place around it, and at most
// three chains between places that move together. It reuses the landing's night ground, studio and body, and the kit's bubble and chain, so
// the app and the front door look like one thing. Nothing here knows about React: the page hands it the places and a frame, and it writes
// where each label belongs into plain elements.
import * as THREE from "three";
import { loadBody, type Body } from "../../landing/engine/body";
import { Night } from "../../landing/engine/night";
import { worldDprCap } from "../../landing/perf/tier";
import { ChainSet, type ChainHandle } from "../../../components/scan/world/ChainLinks";
import { SoapBubble } from "../../../components/scan/world/SoapBubble";
import { buildStudio, type Studio } from "../../../components/scan/world/studio";
import type { ChainSpec } from "../../../components/scan/world/chainState";
import { layoutAreas, type WorldArea } from "./areas";

export type SceneTier = "lite" | "full";
type Placed = { area: WorldArea; bubble: SoapBubble; home: THREE.Vector3 };

const radiusOf = (a: WorldArea) => (a.state === "gap" ? 0.24 : 0.27 + a.amount * 0.13);

export class WorldScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
  private readonly studio: Studio;
  private readonly night: Night;
  private readonly chains: ChainSet;
  private body: Body | null = null;
  private core: SoapBubble | null = null;
  private placed: Placed[] = [];
  private handles: ChainHandle[] = [];
  private tier: SceneTier;
  private W = 1;
  private H = 1;
  private t = 0;
  private day = false;
  private disposed = false;
  private focusId: string | null = null;
  private readonly cam = { x: 0, y: 0, z: 9 };
  private readonly v = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement, tier: SceneTier, private readonly narrow: boolean) {
    this.tier = tier;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !narrow, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.studio = buildStudio(this.renderer, tier === "full" ? 256 : 128);
    this.night = new Night(tier === "full");
    this.chains = new ChainSet(this.studio.pmrem, tier);
    this.scene.add(this.night.group, this.chains.root);
    this.resize();
  }

  /** The body, or a calm core of light when the person has no body model (setup rules). Rejects if the model cannot load; the bubbles stay. */
  async showBody(withBody: boolean) {
    if (!withBody) {
      this.core = new SoapBubble({ radius: 0.55, color: "#5CF3FF", amount: 0.9, seed: 2, film: 0.5, tier: this.tier, env: this.studio.cube });
      this.core.setDay(this.day);
      this.scene.add(this.core.group);
      return;
    }
    const body = await loadBody();
    if (this.disposed) return body.dispose();
    this.body = body;
    body.setDay(this.day);
    for (const m of body.materials) m.uniforms.uBase.value *= 0.8;
    this.scene.add(body.group);
  }

  /** (Re)build the bubbles and their chains. Called whenever the data changes; the camera and the body stay as they are. */
  setPlaces(areas: WorldArea[], chains: ChainSpec[]) {
    for (const h of this.handles) this.chains.remove(h);
    this.handles = [];
    for (const p of this.placed) p.bubble.dispose();
    const spots = layoutAreas(areas.length, this.W / this.H);
    this.placed = areas.map((area, i) => {
      const bubble = new SoapBubble({
        radius: radiusOf(area),
        color: area.state === "gap" ? undefined : area.hex,
        amount: area.amount,
        seed: i * 1.7,
        film: 1.1,
        tier: this.tier,
        env: this.studio.cube,
      });
      const home = new THREE.Vector3(spots[i].x, spots[i].y, spots[i].z);
      bubble.pos.copy(home);
      bubble.setDay(this.day);
      this.scene.add(bubble.group);
      return { area, bubble, home };
    });
    const by = new Map(this.placed.map((p) => [p.area.id, p]));
    for (const c of chains) {
      const a = by.get(c.a as WorldArea["id"]);
      const b = by.get(c.b as WorldArea["id"]);
      if (!a || !b) continue;
      const total = ChainSet.linksBetween({ pos: a.home, radius: a.bubble.radius }, { pos: b.home, radius: b.bubble.radius });
      this.handles.push(this.chains.add({ ...c, total, forged: Math.min(c.forged, total) }, a.bubble, b.bubble, true));
    }
  }

  /** Where each chain sits on screen (its middle), for the tap target. */
  chainMiddles(): { a: string; b: string; x: number; y: number }[] {
    return this.handles.map((h) => {
      const pa = this.placed.find((p) => p.bubble === h.a);
      const pb = this.placed.find((p) => p.bubble === h.b);
      this.v.copy(h.a.pos).add(h.b.pos).multiplyScalar(0.5).project(this.camera);
      return { a: pa?.area.id ?? "", b: pb?.area.id ?? "", x: (this.v.x * 0.5 + 0.5) * this.W, y: (-this.v.y * 0.5 + 0.5) * this.H };
    });
  }

  /** The camera flies towards a place (or back home when null). */
  focus(id: string | null) {
    this.focusId = id;
  }

  setTier(tier: SceneTier) {
    this.tier = tier;
    this.resize();
  }

  setDay(day: boolean) {
    this.day = day;
    this.body?.setDay(day);
    this.core?.setDay(day);
    this.night.setVisible(!day);
    this.chains.setDay(day);
    for (const p of this.placed) p.bubble.setDay(day);
  }

  resize() {
    const r = this.canvas.parentElement?.getBoundingClientRect();
    this.W = Math.max(1, Math.round(r?.width ?? window.innerWidth));
    this.H = Math.max(1, Math.round(r?.height ?? window.innerHeight));
    const cap = worldDprCap(this.tier);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.narrow ? Math.min(1.5, cap) : cap));
    this.renderer.setSize(this.W, this.H, false);
    this.camera.aspect = this.W / this.H;
    this.camera.updateProjectionMatrix();
  }

  /**
   * One frame. `draw` false keeps the physics going but skips the GPU work (idle throttle). `labels` get their screen position written
   * straight into a CSS transform, so React does not re-render per frame. `calm` false (reduced motion, Pause motion): nothing drifts or
   * flies; the camera jumps.
   */
  frame(dt: number, draw: boolean, calm: boolean, labels: ReadonlyMap<string, HTMLElement>) {
    if (this.disposed) return;
    if (calm) this.t += dt;
    const wide = this.W / this.H >= 1;
    const homeZ = wide ? 8.4 : 11.2;
    const target = { x: 0, y: 0, z: homeZ };
    const hit = this.focusId ? this.placed.find((p) => p.area.id === this.focusId) : null;
    if (hit) Object.assign(target, { x: hit.home.x * 0.25, y: hit.home.y * 0.25, z: homeZ - 2.2 });
    const k = calm ? 1 - Math.pow(0.02, dt) : 1;
    this.cam.x += (target.x - this.cam.x) * k;
    this.cam.y += (target.y - this.cam.y) * k;
    this.cam.z += (target.z - this.cam.z) * k;
    this.camera.position.set(this.cam.x, this.cam.y, this.cam.z);
    this.camera.lookAt(this.cam.x * 0.6, this.cam.y * 0.6, 0);

    this.night.update(dt, this.t, calm);
    if (this.body) this.body.group.rotation.y = calm ? this.t * 0.22 : 0;
    this.core?.update(this.t, calm);
    for (const [i, p] of this.placed.entries()) {
      const s = calm ? this.t : 0;
      p.bubble.pos.set(p.home.x + Math.sin(s * 0.31 + i) * 0.09, p.home.y + Math.cos(s * 0.27 + i * 1.3) * 0.11, p.home.z);
      p.bubble.update(this.t + i * 2, calm);
    }
    this.chains.update(dt, this.t, calm);
    this.camera.updateMatrixWorld();

    for (const p of this.placed) {
      const el = labels.get(p.area.id);
      if (!el) continue;
      this.v.copy(p.bubble.pos).project(this.camera);
      const px = (this.v.x * 0.5 + 0.5) * this.W;
      const py = (-this.v.y * 0.5 + 0.5) * this.H;
      // the bubble's size on screen, so the tap target matches what is drawn (never under 48 px)
      const edge = this.v.set(p.bubble.pos.x + p.bubble.radius, p.bubble.pos.y, p.bubble.pos.z).project(this.camera);
      const rpx = Math.abs((edge.x * 0.5 + 0.5) * this.W - px);
      const d = Math.max(48, rpx * 2);
      el.style.width = el.style.height = `${d}px`;
      el.style.transform = `translate3d(${px - d / 2}px, ${py - d / 2}px, 0)`;
    }
    if (!draw) return;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    for (const p of this.placed) p.bubble.dispose();
    this.core?.dispose();
    this.body?.dispose();
    this.chains.dispose();
    this.night.dispose();
    this.studio.dispose();
    this.renderer.dispose();
  }
}
