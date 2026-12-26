// A bubble is a shell around the person's data (plan 3.11): a soap-film shell, and inside it a light that is the data (its size is how much
// was logged lately). A gap has no film and no light, only a dashed ring. Three.js objects only; the scene that owns them draws them.
import * as THREE from "three";
import { ADD_LIGHT, blendFor } from "./blend";
import { FILM_FRAGMENT, FILM_VERTEX } from "./soapFilm.glsl";

export type SoapTier = "lite" | "full";

let glow: THREE.CanvasTexture | null = null;
/** A soft round glow, drawn once in code and shared. */
function glowTexture(): THREE.CanvasTexture {
  if (glow) return glow;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.25, "rgba(255,255,255,.35)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  }
  glow = new THREE.CanvasTexture(c);
  glow.colorSpace = THREE.SRGBColorSpace;
  return glow;
}

export type SoapOptions = {
  radius: number;
  /** the pastel colour of the data light; leave out for a gap */
  color?: string;
  /** 0 to 1: how much was logged lately */
  amount?: number;
  seed?: number;
  /** how strong the rainbow film is: 1 is the reference look; big bubbles that carry a label want less */
  film?: number;
  tier: SoapTier;
  env: THREE.CubeTexture;
};

export class SoapBubble {
  readonly group = new THREE.Group();
  readonly radius: number;
  readonly gap: boolean;
  readonly amount: number;
  /** where the bubble is, set by the scene each frame; chains clasp to this */
  readonly pos = new THREE.Vector3();
  readonly phase = Math.random() * 6;
  private film: THREE.ShaderMaterial | null = null;
  private shell: THREE.Mesh | null = null;
  private heart: THREE.Sprite | null = null;
  private owned: { dispose: () => void }[] = [];

  constructor(o: SoapOptions) {
    this.radius = o.radius;
    this.amount = o.amount ?? 0;
    this.gap = !o.color;
    if (o.color) {
      const col = new THREE.Color(o.color);
      const waves = o.tier === "full" ? 8 : 4;
      this.film = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        ...ADD_LIGHT,
        side: THREE.DoubleSide,
        defines: { WAVES: waves },
        uniforms: { t: { value: 0 }, seed: { value: o.seed ?? 0 }, env: { value: o.env }, rad: { value: o.radius }, uDay: { value: 0 }, uAlpha: { value: o.film ?? 1 } },
        vertexShader: FILM_VERTEX,
        fragmentShader: FILM_FRAGMENT,
      });
      const [ws, hs] = o.tier === "full" ? [96, 72] : [48, 36];
      const geo = new THREE.SphereGeometry(o.radius, ws, hs);
      this.shell = new THREE.Mesh(geo, this.film);
      this.group.add(this.shell);
      const mk = (c: THREE.Color, opacity: number) =>
        new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, opacity, depthWrite: false, ...ADD_LIGHT });
      const halo = new THREE.Sprite(mk(col, 0.5));
      halo.scale.setScalar(o.radius * (0.9 + this.amount * 0.6));
      this.heart = new THREE.Sprite(mk(col.clone().lerp(new THREE.Color("#ffffff"), 0.3), 0.95));
      this.heart.scale.setScalar(o.radius * (0.35 + this.amount * 0.35));
      this.group.add(halo, this.heart);
      this.owned.push(geo, this.film, halo.material, this.heart.material);
    } else {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 96; i += 1) {
        const a = (i / 96) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * o.radius, Math.sin(a) * o.radius, 0));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineDashedMaterial({ color: "#6B7C90", dashSize: o.radius * 0.1, gapSize: o.radius * 0.12, transparent: true, opacity: 0.8 });
      const ring = new THREE.Line(geo, mat);
      ring.computeLineDistances();
      this.group.add(ring);
      this.owned.push(geo, mat);
    }
  }

  /** `calm` false freezes the drift and the pulse (reduced motion, Pause motion). */
  update(t: number, calm = true) {
    this.group.position.copy(this.pos);
    if (!this.film || !this.shell || !this.heart) return;
    const clock = calm ? t : 0;
    this.film.uniforms.t.value = clock;
    this.shell.rotation.y = clock * 0.08;
    const pulse = 1 + Math.sin(clock * 1.9 + this.phase) * 0.03;
    this.heart.scale.setScalar(this.radius * (0.28 + 0.2 * this.amount) * pulse);
  }

  /** The light theme draws the film with normal blending and darker colours. */
  setDay(day: boolean) {
    if (!this.film) return;
    this.film.uniforms.uDay.value = day ? 1 : 0;
    blendFor(this.film, day);
  }

  dispose() {
    for (const o of this.owned) o.dispose();
    this.group.removeFromParent();
  }
}
