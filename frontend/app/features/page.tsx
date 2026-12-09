import type { Metadata } from "next";
import { PublicPage } from "../landing/PublicPage";
import { FEATURES } from "../landing/data";
import { ScanHeader } from "../../components/scan/Layout";
import { Panel } from "../../components/scan/Surfaces";
import { ScanLink } from "../../components/scan/Controls";
import { publicRobots } from "../../lib/seo";

export const metadata: Metadata = {
  title: "What Bubbles does | Bubbles",
  description:
    "Six things Bubbles does for you: answer from your own logs, log a day from one sentence, show what moves together, learn your cycle, read your readiness in words and prepare your doctor visit.",
  alternates: { canonical: "/features" },
  robots: publicRobots(),
};

export default function FeaturesPage() {
  return (
    <PublicPage>
      <ScanHeader eyebrow="What Bubbles does" title="Six things it does for you." neon dot lede="Each one starts from what you log. Nothing is guessed about days you did not log, and none of it is a diagnosis." />
      <div className="flex flex-col gap-4">
        {FEATURES.map((f, i) => (
          <Panel key={f.key} label={f.name}>
            <p className="sc-label sc-mono m-0">
              {String(i + 1).padStart(2, "0")} · {f.name}
            </p>
            <h2 className="sc-disp mt-2 text-2xl">{f.title}</h2>
            <p className="mt-2" style={{ color: "var(--scan-muted)" }}>{f.body}</p>
          </Panel>
        ))}
      </div>
      <p className="mt-8" style={{ color: "var(--scan-muted)" }}>
        Beyond these, you can track sleep, mood, food, drinks, movement, weight, vitals, medicines and lab results on their own pages, and Bubbles remembers what you choose to keep.
        A day with no log is shown as missing, never as healthy.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <ScanLink href="/login?mode=signup" variant="primary">Start with Bubbles</ScanLink>
        <ScanLink href="/safety">How it stays safe</ScanLink>
      </div>
    </PublicPage>
  );
}
