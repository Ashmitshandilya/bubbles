// Makes a phone photo of a report easier to read: grey, flatten shadows, straighten, sharpen. Pure arrays in and out, so it runs the
// same in the browser and in the eval, and the picture itself is never sent anywhere (see ocr.ts).

export type Grey = { data: Uint8ClampedArray; width: number; height: number };

/** The grey picture of RGBA pixels (a canvas's getImageData). */
export function greyFromRgba(rgba: ArrayLike<number>, width: number, height: number): Grey {
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) data[i] = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000;
  return { data, width, height };
}

/** RGBA pixels of a grey picture, to draw it back on a canvas. */
export function rgbaFromGrey(g: Grey): Uint8ClampedArray {
  const out = new Uint8ClampedArray(g.width * g.height * 4);
  for (let i = 0, p = 0; i < g.data.length; i++, p += 4) {
    out[p] = out[p + 1] = out[p + 2] = g.data[i];
    out[p + 3] = 255;
  }
  return out;
}

/** Otsu's threshold: the grey level that best splits dark ink from light paper. */
export function otsu(g: Grey): number {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < g.data.length; i++) hist[g.data[i]]++;
  const total = g.data.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

/** Removes specks (sensor noise, dust): each pixel becomes the middle value of itself and its eight neighbours. */
export function denoise(g: Grey): Grey {
  const { width: w, height: h } = g;
  const out = new Uint8ClampedArray(g.data.length);
  const box = new Uint8Array(9);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy)) * w;
        for (let dx = -1; dx <= 1; dx++) box[n++] = g.data[yy + Math.min(w - 1, Math.max(0, x + dx))];
      }
      // the median of nine by a short insertion sort
      for (let i = 1; i < 9; i++) {
        const v = box[i];
        let j = i - 1;
        while (j >= 0 && box[j] > v) {
          box[j + 1] = box[j];
          j--;
        }
        box[j + 1] = v;
      }
      out[y * w + x] = box[4];
    }
  }
  return { data: out, width: w, height: h };
}

/** Divides out the slowly changing brightness (a shadow, a fold, uneven light) so the paper is one even white. */
export function flatten(g: Grey): Grey {
  const { width: w, height: h } = g;
  const radius = Math.max(12, Math.round(Math.max(w, h) / 40));
  const sat = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g.data[y * w + x];
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w, x + radius + 1);
      const area = (x1 - x0) * (y1 - y0);
      const mean = (sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0]) / area;
      // paper is brighter than ink, so the local mean over-reads a little near text: lift it so a text pixel stays dark
      const paper = Math.max(40, Math.min(255, mean * 1.08));
      out[y * w + x] = (g.data[y * w + x] * 255) / paper;
    }
  }
  return { data: out, width: w, height: h };
}

/** Stretches the grey levels so the darkest 1% is black and the lightest 30% is white. */
export function stretch(g: Grey): Grey {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < g.data.length; i++) hist[g.data[i]]++;
  const find = (share: number) => {
    let acc = 0;
    for (let t = 0; t < 256; t++) {
      acc += hist[t];
      if (acc >= share * g.data.length) return t;
    }
    return 255;
  };
  const low = find(0.01);
  const high = Math.max(low + 20, find(0.7));
  const out = new Uint8ClampedArray(g.data.length);
  for (let i = 0; i < out.length; i++) out[i] = ((g.data[i] - low) * 255) / (high - low);
  return { data: out, width: g.width, height: g.height };
}

/** A gentle unsharp mask: edges of letters get a little crisper. */
export function sharpen(g: Grey, amount = 0.8): Grey {
  const { width: w, height: h } = g;
  const out = new Uint8ClampedArray(g.data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = g.data[y * w + x];
      const n = g.data[Math.max(0, y - 1) * w + x];
      const s = g.data[Math.min(h - 1, y + 1) * w + x];
      const e = g.data[y * w + Math.min(w - 1, x + 1)];
      const o = g.data[y * w + Math.max(0, x - 1)];
      out[y * w + x] = c + amount * (4 * c - n - s - e - o) * 0.5;
    }
  }
  return { data: out, width: w, height: h };
}

/** The tilt, in degrees, that makes the rows of text level (the picture is turned by this much to straighten it). 0 when nothing is clear. */
export function skewAngle(g: Grey, limit = 10): number {
  const threshold = otsu(g);
  const step = Math.max(1, Math.floor(Math.max(g.width, g.height) / 700));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < g.height; y += step) {
    for (let x = 0; x < g.width; x += step) {
      if (g.data[y * g.width + x] <= threshold) {
        xs.push((x - g.width / 2) / step);
        ys.push((y - g.height / 2) / step);
      }
    }
  }
  if (xs.length < 200) return 0;
  const reach = Math.hypot(g.width, g.height) / step;
  const score = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const bins = new Float64Array(Math.ceil(reach) + 4);
    const mid = bins.length / 2;
    for (let i = 0; i < xs.length; i++) bins[Math.max(0, Math.min(bins.length - 1, Math.floor(-xs[i] * s + ys[i] * c + mid)))]++;
    let sum = 0;
    for (let i = 0; i < bins.length; i++) sum += bins[i] * bins[i];
    return sum;
  };
  let best = 0;
  let bestScore = score(0);
  for (let deg = -limit; deg <= limit; deg += 0.5) {
    const sc = score(deg);
    if (sc > bestScore) [best, bestScore] = [deg, sc];
  }
  const center = best;
  for (let deg = center - 0.5; deg <= center + 0.5; deg += 0.1) {
    const sc = score(deg);
    if (sc > bestScore) [best, bestScore] = [deg, sc];
  }
  // a tiny tilt is not worth blurring the picture for
  return Math.abs(best) < 0.3 ? 0 : Number(best.toFixed(1));
}

/** Turns the picture by `deg` degrees about its centre, white where the corners come in. */
export function rotate(g: Grey, deg: number): Grey {
  if (deg === 0) return g;
  const t = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const { width: w, height: h } = g;
  const out = new Uint8ClampedArray(w * h).fill(255);
  const [cx, cy] = [w / 2, h / 2];
  for (let v = 0; v < h; v++) {
    for (let u = 0; u < w; u++) {
      const dx = u - cx;
      const dy = v - cy;
      const sx = dx * c - dy * s + cx;
      const sy = dx * s + dy * c + cy;
      if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) continue;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const [fx, fy] = [sx - x0, sy - y0];
      const i = y0 * w + x0;
      out[v * w + u] = g.data[i] * (1 - fx) * (1 - fy) + g.data[i + 1] * fx * (1 - fy) + g.data[i + w] * (1 - fx) * fy + g.data[i + w + 1] * fx * fy;
    }
  }
  return { data: out, width: w, height: h };
}

/** The whole preparation: remove specks, flatten the light, straighten, stretch, sharpen. */
export function prepare(g: Grey): { grey: Grey; angle: number } {
  const flat = flatten(denoise(g));
  const angle = skewAngle(flat);
  const level = rotate(flat, angle);
  return { grey: sharpen(stretch(level)), angle };
}
