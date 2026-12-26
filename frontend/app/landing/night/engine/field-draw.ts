// Draws the playground on a 2D canvas: each light is one pre-painted sprite, so a frame is a handful of image copies and lines.
// The loop runs only while the section is on screen, the tab is visible and motion is not paused.
import { PLAY_LINKS, PLAY_SIGNALS } from "../data";
import { seeded } from "../scroll";
import { hit, step, type Orb } from "./field";

const COLOUR = { sleep: "#A39AFF", mood: "#FFB48F", water: "#6EC1FF", move: "#86F0BE", cycle: "#F58EAA", fitness: "#C9F06A", accent: "#5CF3FF" } as const;

export type Field = { pop: (i: number) => void; stop: () => void };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; colour: string };

/** A glow, a glassy disc and a bright rim, painted once. The sprite is twice the light's radius wide on each side. */
function sprite(colour: string, r: number, dpr: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  const size = r * 4;
  c.width = c.height = Math.ceil(size * dpr);
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.scale(dpr, dpr);
  const m = size / 2;
  const glow = g.createRadialGradient(m, m, r * 0.7, m, m, r * 2);
  glow.addColorStop(0, `${colour}55`);
  glow.addColorStop(1, `${colour}00`);
  g.fillStyle = glow;
  g.fillRect(0, 0, size, size);
  const body = g.createRadialGradient(m - r * 0.35, m - r * 0.45, r * 0.1, m, m, r);
  body.addColorStop(0, `${colour}66`);
  body.addColorStop(0.55, "rgba(10,20,34,.92)");
  body.addColorStop(1, `${colour}3d`);
  g.fillStyle = body;
  g.beginPath();
  g.arc(m, m, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = colour;
  g.lineWidth = 1.5;
  g.stroke();
  return c;
}

export function startField(canvas: HTMLCanvasElement, section: HTMLElement, header: HTMLElement, footer: HTMLElement, onPop: (i: number) => void): Field {
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const rnd = seeded(5);
  const links = PLAY_LINKS.map((l) => [l.a, l.b] as const);
  const family = getComputedStyle(section).fontFamily;
  let W = 1;
  let H = 1;
  let top = 0;
  let bottom = 0;
  let dpr = 1;
  let sprites: HTMLCanvasElement[] = [];
  const orbs: Orb[] = PLAY_SIGNALS.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, r: 46 }));
  const born = PLAY_SIGNALS.map(() => 1);
  const sparks: Spark[] = [];
  let placed = false;

  const size = () => {
    W = section.clientWidth;
    H = section.clientHeight;
    const narrow = W < 760;
    top = header.offsetTop + header.offsetHeight + 8;
    bottom = footer.offsetTop - 8;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const r = narrow ? 34 : 52;
    orbs.forEach((o, i) => {
      o.r = r * (i % 3 === 0 ? 1.12 : i % 3 === 1 ? 1 : 0.9);
      if (!placed) {
        o.x = o.r + ((i % 4) + 0.2 + rnd() * 0.6) * ((W - o.r * 2) / 4);
        o.y = top + o.r + (Math.floor(i / 4) + 0.15 + rnd() * 0.5) * ((bottom - top - o.r * 2) / 2);
      }
    });
    sprites = orbs.map((o, i) => sprite(COLOUR[PLAY_SIGNALS[i][3]], o.r, dpr));
    placed = true;
    draw(0);
  };

  let held = -1;
  const finger = { x: 0, y: 0, ox: 0, oy: 0, moved: 0 };
  const at = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };

  const pop = (i: number) => {
    const o = orbs[i];
    for (let k = 0; k < 18; k += 1) {
      const a = (k / 18) * Math.PI * 2;
      const v = 90 + rnd() * 160;
      sparks.push({ x: o.x + Math.cos(a) * o.r * 0.6, y: o.y + Math.sin(a) * o.r * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, colour: COLOUR[PLAY_SIGNALS[i][3]] });
    }
    born[i] = 0;
    o.vy -= 120;
    onPop(i);
    wake();
  };

  const down = (e: PointerEvent) => {
    const p = at(e);
    held = hit(orbs, p.x, p.y);
    if (held < 0) return;
    canvas.setPointerCapture(e.pointerId);
    finger.x = p.x;
    finger.y = p.y;
    finger.ox = orbs[held].x - p.x;
    finger.oy = orbs[held].y - p.y;
    finger.moved = 0;
    wake();
  };
  const move = (e: PointerEvent) => {
    const p = at(e);
    if (held < 0) {
      canvas.style.cursor = hit(orbs, p.x, p.y) >= 0 ? "grab" : "";
      return;
    }
    const o = orbs[held];
    finger.moved += Math.hypot(p.x - finger.x, p.y - finger.y);
    o.vx = (p.x - finger.x) * 30;
    o.vy = (p.y - finger.y) * 30;
    finger.x = p.x;
    finger.y = p.y;
    o.x = p.x + finger.ox;
    o.y = p.y + finger.oy;
  };
  const up = () => {
    if (held < 0) return;
    const i = held;
    held = -1;
    if (finger.moved < 6) pop(i);
  };
  // a finger that lands on a light drags it; anywhere else the page scrolls as usual
  const touch = (e: TouchEvent) => {
    const t = e.touches[0];
    const b = canvas.getBoundingClientRect();
    if (t && hit(orbs, t.clientX - b.left, t.clientY - b.top) >= 0) e.preventDefault();
  };

  function draw(t: number) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    for (const [n, l] of PLAY_LINKS.entries()) {
      const a = orbs[l.a];
      const b = orbs[l.b];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 + 36;
      g.strokeStyle = "rgba(92,243,255,.16)";
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.quadraticCurveTo(mx, my, b.x, b.y);
      g.stroke();
      g.strokeStyle = "rgba(170,240,255,.8)";
      g.lineWidth = 1.4;
      g.stroke();
      // a bright point runs along the thread
      const q = (t * 0.35 + n * 0.5) % 1;
      const u = 1 - q;
      g.fillStyle = "#FFC4E1";
      g.beginPath();
      g.arc(u * u * a.x + 2 * u * q * mx + q * q * b.x, u * u * a.y + 2 * u * q * my + q * q * b.y, 4, 0, Math.PI * 2);
      g.fill();
    }
    g.textAlign = "center";
    orbs.forEach((o, i) => {
      const grow = born[i] < 1 ? 1 - Math.pow(1 - born[i], 3) : 1;
      const s = o.r * 4 * grow * (i === held ? 1.08 : 1);
      g.drawImage(sprites[i], o.x - s / 2, o.y - s / 2, s, s);
      g.globalAlpha = grow;
      g.fillStyle = "#E6F3FF";
      g.font = `650 ${o.r < 42 ? 13 : 17}px ${family}`;
      g.fillText(PLAY_SIGNALS[i][0], o.x, o.y + 1);
      g.fillStyle = "#A5B8CC";
      g.font = `${o.r < 42 ? 10 : 12}px ${family}`;
      g.fillText(PLAY_SIGNALS[i][1], o.x, o.y + (o.r < 42 ? 15 : 19));
      g.globalAlpha = 1;
    });
    for (const s of sparks) {
      g.globalAlpha = Math.max(0, s.life);
      g.fillStyle = s.colour;
      g.beginPath();
      g.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  let raf = 0;
  let last = 0;
  let seen = false;
  const root = document.documentElement;
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(orbs, links, { left: 0, top, right: W, bottom }, dt, now / 1000, held);
    born.forEach((b, i) => (born[i] = Math.min(1, b + dt * 1.4)));
    for (let k = sparks.length - 1; k >= 0; k -= 1) {
      const s = sparks[k];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 220 * dt;
      s.life -= dt * 1.3;
      if (s.life <= 0) sparks.splice(k, 1);
    }
    draw(now / 1000);
    raf = requestAnimationFrame(tick);
  };
  function wake() {
    const run = seen && !document.hidden && !root.hasAttribute("data-paused");
    if (run && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    } else if (!run) {
      cancelAnimationFrame(raf);
      raf = 0;
      born.fill(1);
      sparks.length = 0;
      draw(0);
    }
  }

  const io = new IntersectionObserver((entries) => {
    seen = entries[entries.length - 1].isIntersecting;
    wake();
  });
  io.observe(section);
  const ro = new ResizeObserver(size);
  ro.observe(section);
  const paused = new MutationObserver(wake);
  paused.observe(root, { attributes: true, attributeFilter: ["data-paused"] });
  document.addEventListener("visibilitychange", wake);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("touchstart", touch, { passive: false });
  size();

  return {
    pop,
    stop: () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      paused.disconnect();
      document.removeEventListener("visibilitychange", wake);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("touchstart", touch);
    },
  };
}
