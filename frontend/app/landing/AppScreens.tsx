// The product itself, at the end of both stories: real screens of the app, captured with sample data. No script: on a phone it
// is a swipe, on a wide screen the phones stand side by side, and where the browser can tie motion to the scroll they rise and
// straighten as they arrive (app-screens.css). Without that they are simply there.
import "./app-screens.css";

const SCREENS = [
  { key: "today", title: "Today", line: "Why you might feel like this, from your own logs." },
  { key: "days", title: "Days", line: "Your last 30 days, with gaps left as gaps." },
  { key: "talk", title: "Tell", line: "Say it in a sentence, or just ask." },
  { key: "spaces", title: "Spaces", line: "The tools you chose, and only those." },
] as const;

export function AppScreens({ look }: { look: "day" | "night" }) {
  return (
    <>
      <div className={`aps-row aps-row--${look}`} tabIndex={0} role="region" aria-label="Screens of the Bubbles app">
        {SCREENS.map((s, i) => (
          <figure key={s.key} className="aps-phone" style={{ "--k": i } as React.CSSProperties}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a small, pre-sized WebP that only its own look ever loads */}
            <img src={`/landing/app-${s.key}-${look}.webp`} width={585} height={1266} loading="lazy" decoding="async" alt={`The ${s.title} screen of the Bubbles app, with sample data`} />
            <figcaption>
              <b>{s.title}</b> {s.line}
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="aps-note">Real screens from the app, filled with sample data.</p>
    </>
  );
}
