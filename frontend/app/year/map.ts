// Where each area sits on the focus map: around an ellipse, starting at the top, each pill as wide as its words. Kept inside the 360 by 240
// drawing so no label is cut, however many areas (up to six) are picked.

const CX = 180;
const CY = 120;
const RX = 120;
const RY = 86;
const CHAR = 7.4;   // average width of one character at the map's 13px label size
const PAD = 22;

export interface NodePlace { x: number; y: number; w: number }

export function nodePlaces(labels: readonly string[]): NodePlace[] {
  const n = labels.length;
  return labels.map((label, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(n, 1);
    const w = Math.round(label.length * CHAR + PAD);
    const x = CX + RX * Math.cos(angle);
    const y = CY + RY * Math.sin(angle);
    return { x: Math.round(Math.min(360 - w / 2 - 4, Math.max(w / 2 + 4, x))), y: Math.round(y), w };
  });
}
