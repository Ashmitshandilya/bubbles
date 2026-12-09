import { ImageResponse } from "next/og";

// The picture shown when a link to Bubbles is shared (chat apps, social posts, search results): the Night Scan look, a soap bubble
// joined to another by a steel chain, no mascot. Built once at deploy time.
export const alt = "Bubbles: your personal health companion that remembers your story";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CYAN = "#5CF3FF";
const PINK = "#FFC4E1";

const bubble = (left: number, top: number, d: number, tint: string) => (
  <div
    style={{
      position: "absolute",
      left,
      top,
      width: d,
      height: d,
      borderRadius: 9999,
      border: `2px solid ${tint}`,
      background: `radial-gradient(circle at 50% 50%, ${tint}66 0%, ${tint}22 34%, transparent 52%)`,
      display: "flex",
    }}
  />
);

const link = (left: number, top: number, angle: number) => (
  <div
    style={{
      position: "absolute",
      left,
      top,
      width: 44,
      height: 20,
      borderRadius: 10,
      border: "4px solid #B4BBC8",
      transform: `rotate(${angle}deg)`,
      display: "flex",
    }}
  />
);

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "linear-gradient(160deg, #04101C 0%, #081A2C 60%, #0B2438 100%)",
          fontFamily: "sans-serif",
          color: "#E6F3FF",
        }}
      >
        {bubble(800, 60, 220, CYAN)}
        {bubble(1000, 360, 130, PINK)}
        {link(932, 292, 55)}
        {link(962, 322, 55)}
        {link(990, 352, 55)}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 80px", width: 820 }}>
          <div style={{ display: "flex", fontSize: 54, fontWeight: 800, letterSpacing: -2, color: CYAN }}>bubbles</div>
          <div style={{ marginTop: 40, fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, display: "flex", flexDirection: "column" }}>
            <span>Your body keeps</span>
            <span>a story.</span>
          </div>
          <div style={{ marginTop: 34, fontSize: 30, lineHeight: 1.35, color: "#A5B8CC", display: "flex" }}>
            A health companion that listens and connects the dots over time. Not a diagnosis.
          </div>
        </div>
      </div>
    ),
    size,
  );
}

// Generated once at build time (also required by the Android app's static export).
export const dynamic = "force-static";
