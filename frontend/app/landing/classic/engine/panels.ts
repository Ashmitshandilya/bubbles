// Two small 3D panels drawn into the page's one fixed canvas, each in the rectangle of a DOM element (a scissored viewport):
// the bubble playground (soap-film bubbles you can drag, throw and pop, joined by steel chains) and the learning-loop chain
// (one steel link forged for every guess that held). Bubbles and chains are the same pieces the home world will use (plan 3.11).
import * as THREE from "three";
import { ADD_LIGHT } from "../../../../components/scan/world/blend";
import { ChainSet, type ChainHandle } from "../../../../components/scan/world/ChainLinks";
import { chainFor } from "../../../../components/scan/world/chainState";
import { SoapBubble, type SoapTier } from "../../../../components/scan/world/SoapBubble";
import type { Studio } from "../../../../components/scan/world/studio";
import { PLAY_CHAINS, PLAY_SIGNALS } from "../data";
import { clamp, seeded } from "../scroll";

const SIGNAL_COLOUR = { sleep: "#A39AFF", mood: "#FFB48F", water: "#6EC1FF", move: "#86F0BE", cycle: "#F58EAA", fitness: "#C9F06A", accent: "#5CF3FF" } as const;

export type PanelCtx = { renderer: THREE.WebGLRenderer; studio: Studio; tier: SoapTier; narrow: boolean };

export interface Panel {
  el: HTMLElement;
  /** advance the physics and keep DOM labels in step; called every frame while the panel is on screen */
  update(dt: number, t: number, calm: boolean, rect: DOMRect): void;
  render(renderer: THREE.WebGLRenderer, rect: DOMRect): void;
  setDay(day: boolean): void;
  dispose(): void;
}

function viewport(renderer: THREE.WebGLRenderer, rect: DOMRect) {
  const h = renderer.domElement.clientHeight;
  renderer.setViewport(rect.left, h - rect.bottom, rect.width, rect.height);
  renderer.setScissor(rect.left, h - rect.bottom, rect.width, rect.height);
  renderer.setScissorTest(true);
  renderer.clearDepth();
}

/* ---------- the playground ---------- */

type Ball = {
  i: number;
  bubble: SoapBubble;
  vel: THREE.Vector2;
  /** 1 once settled; a respawned bubble grows from 0.2 */
  grow: number;
  label: HTMLElement | null;
};

const PARTICLES = 80;

export type PlayHooks = {
  /** the labels are DOM elements (crisp, readable text) positioned over the bubbles */
  labels: HTMLElement[];
  onPop: (index: number, total: number) => void;
};

export class PlayPanel implements Panel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-10, 10, 6, -6, -50, 50);
  readonly chains: ChainSet;
  private readonly balls: Ball[] = [];
  private readonly handles = new Map<string, ChainHandle>();
  private readonly points: THREE.Points;
  private readonly parts = new Float32Array(PARTICLES * 3);
  private readonly partVel = new Float32Array(PARTICLES * 2);
  private readonly partLife = new Float32Array(PARTICLES);
  private readonly partCol = new Float32Array(PARTICLES * 3);
  private nextPart = 0;
  private pops = 0;
  private unit = 40;
  private w = 1;
  private h = 1;
  private drag: { ball: Ball; x: number; y: number; t: number; lx: number; ly: number } | null = null;
  private pointer = new THREE.Vector2(-999, -999);
  private readonly rnd = seeded(3);
  private readonly cleanup: (() => void)[] = [];
  private day = false;

  constructor(readonly el: HTMLElement, private readonly ctx: PanelCtx, private readonly hooks: PlayHooks) {
    this.chains = new ChainSet(ctx.studio.pmrem, ctx.tier);
    this.scene.add(this.chains.root);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.parts, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.partCol, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, depthWrite: false, ...ADD_LIGHT }));
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    for (let k = 0; k < PARTICLES; k += 1) this.parts[k * 3 + 2] = 1000;
    this.unit = ctx.narrow ? 30 : 40;
    const rect = el.getBoundingClientRect();
    this.resize(rect.width, rect.height);
    PLAY_SIGNALS.forEach((_, i) => this.spawn(i, true));
    this.link(true);
    this.wire();
  }

  private resize(w: number, h: number) {
    this.w = w / this.unit;
    this.h = h / this.unit;
    this.camera.left = -this.w / 2;
    this.camera.right = this.w / 2;
    this.camera.top = this.h / 2;
    this.camera.bottom = -this.h / 2;
    this.camera.updateProjectionMatrix();
  }

  private spawn(i: number, first: boolean) {
    const r = (this.ctx.narrow ? 1.2 : 1.2) + this.rnd() * 0.6;
    const col = SIGNAL_COLOUR[PLAY_SIGNALS[i][3]];
    const bubble = new SoapBubble({ radius: r, color: col, amount: 0.5 + this.rnd() * 0.4, seed: i * 3.7, film: 0.5, tier: this.ctx.tier, env: this.ctx.studio.cube });
    bubble.setDay(this.day);
    const x = first ? (this.rnd() - 0.5) * (this.w - 2 * r) : (this.rnd() - 0.5) * (this.w - 2 * r);
    const y = first ? -this.h * 0.12 + (this.rnd() - 0.5) * this.h * 0.5 : -this.h / 2 - r - 1;
    bubble.pos.set(x, y, 0);
    this.scene.add(bubble.group);
    const ball: Ball = { i, bubble, vel: new THREE.Vector2((this.rnd() - 0.5) * 0.4, first ? (this.rnd() - 0.5) * 0.4 : 2.2), grow: first ? 1 : 0.2, label: this.hooks.labels[i] ?? null };
    this.balls.push(ball);
    return ball;
  }

  private ballOf(i: number) {
    return this.balls.find((b) => b.i === i);
  }

  /** (Re)attach the chains between the pairs whose bubbles are both there. */
  private link(settled: boolean) {
    for (const c of PLAY_CHAINS) {
      const key = `${c.a}-${c.b}`;
      const a = this.ballOf(c.a);
      const b = this.ballOf(c.b);
      if (this.handles.has(key) || !a || !b) continue;
      const total = ChainSet.linksBetween({ pos: a.bubble.pos, radius: a.bubble.radius }, { pos: b.bubble.pos, radius: b.bubble.radius });
      const spec = chainFor({ a: String(c.a), b: String(c.b), association: true, ledger: { held: c.held, guesses: c.guesses } }, total);
      if (spec) this.handles.set(key, this.chains.add(spec, a.bubble, b.bubble, settled));
    }
  }

  private unlink(i: number) {
    for (const [key, h] of this.handles) {
      const [a, b] = key.split("-").map(Number);
      if (a === i || b === i) {
        this.chains.remove(h);
        this.handles.delete(key);
      }
    }
  }

  /** Pop by index: from a tap, or from the keyboard list. */
  popIndex(i: number) {
    const b = this.ballOf(i);
    if (b) this.pop(b);
  }

  private pop(b: Ball) {
    this.pops += 1;
    this.hooks.onPop(b.i, this.pops);
    for (let k = 0; k < 12; k += 1) {
      const j = this.nextPart;
      this.nextPart = (this.nextPart + 1) % PARTICLES;
      const a = this.rnd() * Math.PI * 2;
      const sp = 1.2 + this.rnd() * 3;
      this.parts[j * 3] = b.bubble.pos.x;
      this.parts[j * 3 + 1] = b.bubble.pos.y;
      this.parts[j * 3 + 2] = 1;
      this.partVel[j * 2] = Math.cos(a) * sp;
      this.partVel[j * 2 + 1] = Math.sin(a) * sp;
      this.partLife[j] = 1;
      const pink = this.rnd() < 0.3;
      this.partCol.set(pink ? [1, 0.77, 0.88] : [0.36, 0.95, 1], j * 3);
    }
    this.unlink(b.i);
    b.bubble.dispose();
    this.balls.splice(this.balls.indexOf(b), 1);
    if (this.drag?.ball === b) this.drag = null;
    const i = b.i;
    const timer = window.setTimeout(() => {
      this.spawn(i, false);
      this.link(false);
    }, 1400);
    this.cleanup.push(() => window.clearTimeout(timer));
  }

  private toWorld(e: PointerEvent): THREE.Vector2 {
    const r = this.el.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width - 0.5) * this.w, (0.5 - (e.clientY - r.top) / r.height) * this.h);
  }

  private wire() {
    const el = this.el;
    const down = (e: PointerEvent) => {
      const p = this.toWorld(e);
      const b = [...this.balls].reverse().find((q) => q.bubble.pos.distanceTo(new THREE.Vector3(p.x, p.y, 0)) < q.bubble.radius * q.grow);
      if (!b) return;
      this.drag = { ball: b, x: e.clientX, y: e.clientY, t: performance.now(), lx: p.x, ly: p.y };
      b.vel.set(0, 0);
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      const p = this.toWorld(e);
      if (!this.drag) {
        this.pointer.copy(p);
        return;
      }
      this.drag.ball.vel.set(p.x - this.drag.lx, p.y - this.drag.ly);
      this.drag.lx = p.x;
      this.drag.ly = p.y;
      this.drag.ball.bubble.pos.set(p.x, p.y, 0);
      this.pointer.set(-999, -999);
    };
    const up = (e: PointerEvent) => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (moved < 6 && performance.now() - d.t < 400) this.pop(d.ball);
      else d.ball.vel.set(clamp(d.ball.vel.x, -0.45, 0.45), clamp(d.ball.vel.y, -0.45, 0.45));
    };
    const leave = () => this.pointer.set(-999, -999);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    this.cleanup.push(() => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
    });
  }

  update(dt: number, t: number, calm: boolean, rect: DOMRect) {
    if (Math.abs(rect.width / this.unit - this.w) > 0.01 || Math.abs(rect.height / this.unit - this.h) > 0.01) this.resize(rect.width, rect.height);
    const k = dt * 60;
    const rest = -this.h * (this.ctx.narrow ? 0.18 : 0.14);
    const top = this.h / 2 - this.h * (this.ctx.narrow ? 0.4 : 0.28);
    for (const b of this.balls) {
      const p = b.bubble.pos;
      b.grow += (1 - b.grow) * Math.min(1, 0.08 * k);
      b.bubble.group.scale.setScalar(b.grow);
      if (this.drag?.ball === b || !calm) continue;
      b.vel.y += (rest - p.y) * 0.00005 * k;
      b.vel.x += Math.sin(t * 0.7 + b.i + b.bubble.phase) * 0.0001 * k;
      const dx = p.x - this.pointer.x;
      const dy = p.y - this.pointer.y;
      const d = Math.hypot(dx, dy);
      if (d < b.bubble.radius + 2 && d > 0.01) b.vel.addScaledVector(new THREE.Vector2(dx / d, dy / d), 0.003 * k);
      b.vel.multiplyScalar(Math.pow(0.985, k));
      p.x += b.vel.x * k;
      p.y += b.vel.y * k;
      const r = b.bubble.radius;
      if (p.x < -this.w / 2 + r) {
        p.x = -this.w / 2 + r;
        b.vel.x = Math.abs(b.vel.x) * 0.7;
      }
      if (p.x > this.w / 2 - r) {
        p.x = this.w / 2 - r;
        b.vel.x = -Math.abs(b.vel.x) * 0.7;
      }
      if (p.y > top - r) {
        p.y = top - r;
        b.vel.y = -Math.abs(b.vel.y) * 0.6;
      }
      if (p.y < -this.h / 2 + r && b.grow > 0.9) {
        p.y = -this.h / 2 + r;
        b.vel.y = Math.abs(b.vel.y) * 0.6;
      }
    }
    // bubbles do not overlap
    for (let i = 0; i < this.balls.length; i += 1) {
      for (let j = i + 1; j < this.balls.length; j += 1) {
        const a = this.balls[i];
        const b = this.balls[j];
        const dx = b.bubble.pos.x - a.bubble.pos.x;
        const dy = b.bubble.pos.y - a.bubble.pos.y;
        const dist = Math.hypot(dx, dy);
        const m = a.bubble.radius + b.bubble.radius;
        if (dist < m && dist > 0) {
          const o = (m - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          if (this.drag?.ball !== a) {
            a.bubble.pos.x -= nx * o;
            a.bubble.pos.y -= ny * o;
          }
          if (this.drag?.ball !== b) {
            b.bubble.pos.x += nx * o;
            b.bubble.pos.y += ny * o;
          }
          const rv = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny;
          if (rv < 0) {
            a.vel.x += rv * 0.9 * nx;
            a.vel.y += rv * 0.9 * ny;
            b.vel.x -= rv * 0.9 * nx;
            b.vel.y -= rv * 0.9 * ny;
          }
        }
      }
    }
    // a chain pulled taut drags the bubble at the other end (a gentle spring), so both move
    if (calm) {
      for (const [key, h] of this.handles) {
        const [ia, ib] = key.split("-").map(Number);
        const a = this.ballOf(ia);
        const b = this.ballOf(ib);
        if (!a || !b) continue;
        const maxLen = h.sim.seg * h.sim.n * 0.98 + a.bubble.radius + b.bubble.radius;
        const d = a.bubble.pos.distanceTo(b.bubble.pos);
        if (d > maxLen) {
          const pull = (d - maxLen) * 0.06;
          const dir = new THREE.Vector3().subVectors(b.bubble.pos, a.bubble.pos).normalize();
          if (this.drag?.ball !== a) a.bubble.pos.addScaledVector(dir, pull);
          if (this.drag?.ball !== b) b.bubble.pos.addScaledVector(dir, -pull);
        }
      }
    }
    for (const b of this.balls) b.bubble.update(t, calm);
    this.chains.update(dt, t, calm);
    // particles
    for (let j = 0; j < PARTICLES; j += 1) {
      if (this.partLife[j] <= 0) continue;
      this.partLife[j] -= dt * 2.4;
      this.parts[j * 3] += this.partVel[j * 2] * dt;
      this.parts[j * 3 + 1] += this.partVel[j * 2 + 1] * dt;
      this.partVel[j * 2] *= 0.96;
      this.partVel[j * 2 + 1] *= 0.96;
      if (this.partLife[j] <= 0) this.parts[j * 3 + 2] = 1000;
    }
    (this.points.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    // labels sit over their bubbles
    for (const b of this.balls) {
      if (!b.label) continue;
      const px = (b.bubble.pos.x / this.w + 0.5) * rect.width;
      const py = (0.5 - b.bubble.pos.y / this.h) * rect.height;
      b.label.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -50%) scale(${(b.grow * (b.bubble.radius / 1.5) * (this.ctx.narrow ? 0.85 : 1)).toFixed(3)})`;
      b.label.style.opacity = String(b.grow > 0.5 ? 1 : 0);
    }
    for (const [i, l] of this.hooks.labels.entries()) if (!this.ballOf(i)) l.style.opacity = "0";
  }

  render(renderer: THREE.WebGLRenderer, rect: DOMRect) {
    viewport(renderer, rect);
    renderer.render(this.scene, this.camera);
  }

  setDay(day: boolean) {
    this.day = day;
    for (const b of this.balls) b.bubble.setDay(day);
    this.chains.setDay(day);
  }

  dispose() {
    for (const c of this.cleanup) c();
    for (const b of this.balls) b.bubble.dispose();
    this.chains.dispose();
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

/* ---------- the learning-loop chain ---------- */

export class LoopPanel implements Panel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 3, 0.1, 100);
  readonly chains: ChainSet;
  private readonly a: SoapBubble;
  private readonly b: SoapBubble;
  private handle: ChainHandle;
  private total: number;

  constructor(readonly el: HTMLElement, ctx: PanelCtx) {
    this.chains = new ChainSet(ctx.studio.pmrem, ctx.tier);
    this.scene.add(this.chains.root);
    this.a = new SoapBubble({ radius: 1.0, color: SIGNAL_COLOUR.sleep, amount: 0.85, seed: 1.3, film: 1.5, tier: ctx.tier, env: ctx.studio.cube });
    this.b = new SoapBubble({ radius: 0.9, color: SIGNAL_COLOUR.mood, amount: 0.6, seed: 4.1, film: 1.5, tier: ctx.tier, env: ctx.studio.cube });
    this.a.pos.set(-3.5, 0, 0);
    this.b.pos.set(3.5, 0, 0);
    this.scene.add(this.a.group, this.b.group);
    this.camera.position.set(0, 0.2, 9);
    this.camera.lookAt(0, -0.3, 0);
    this.total = ChainSet.linksBetween({ pos: this.a.pos, radius: this.a.radius }, { pos: this.b.pos, radius: this.b.radius });
    const spec = chainFor({ a: "sleep", b: "mood", association: true, ledger: { held: 0, guesses: 1 } }, this.total) ?? { a: "sleep", b: "mood", form: "forming" as const, forged: 0, total: this.total, held: 0, guesses: 0 };
    this.handle = this.chains.add({ ...spec, forged: 0 }, this.a, this.b, true);
  }

  /** `held` guesses held so far, and whether the link is earned (the chain is whole). */
  setProgress(held: number, earned: boolean) {
    this.chains.setForged(this.handle, earned ? this.total : Math.min(this.total - 1, held));
  }

  update(dt: number, t: number, calm: boolean, rect: DOMRect) {
    this.camera.aspect = rect.width / Math.max(1, rect.height);
    this.camera.updateProjectionMatrix();
    this.a.update(t, calm);
    this.b.update(t + 2, calm);
    this.chains.update(dt, t, calm);
  }

  render(renderer: THREE.WebGLRenderer, rect: DOMRect) {
    viewport(renderer, rect);
    renderer.render(this.scene, this.camera);
  }

  setDay(day: boolean) {
    this.a.setDay(day);
    this.b.setDay(day);
    this.chains.setDay(day);
  }

  dispose() {
    this.a.dispose();
    this.b.dispose();
    this.chains.dispose();
  }
}

