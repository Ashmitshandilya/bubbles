import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage } from "../landing/PublicPage";
import { TRUST } from "../landing/data";
import { ScanHeader } from "../../components/scan/Layout";
import { Panel } from "../../components/scan/Surfaces";
import { ScanLink } from "../../components/scan/Controls";
import { publicRobots } from "../../lib/seo";

export const metadata: Metadata = {
  title: "Privacy and safety | Bubbles",
  description:
    "How Bubbles stays calm and careful: it never diagnoses, shows missing data as missing, keeps what you write yours, and checks anything urgent with fixed rules before any AI sees it.",
  alternates: { canonical: "/safety" },
  robots: publicRobots(),
};

export default function SafetyPage() {
  return (
    <PublicPage>
      <ScanHeader eyebrow="Promises" title="Calm, careful and yours." neon dot lede="Four things Bubbles holds to, in plain words. The full detail is in the privacy notice." />
      <div className="flex flex-col gap-4">
        {TRUST.map((t) => (
          <Panel key={t.title} label={t.title}>
            <h2 className="sc-disp m-0 text-2xl">{t.title}</h2>
            <p className="mt-2" style={{ color: "var(--scan-muted)" }}>{t.body}</p>
          </Panel>
        ))}
      </div>
      <p className="mt-8" style={{ color: "var(--scan-muted)" }}>
        Bubbles is a wellness companion, not a medical device. It can be wrong, and it is not a substitute for a clinician. Read the{" "}
        <Link href="/privacy" className="underline">privacy notice</Link> for what is kept, where, and how to remove it.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <ScanLink href="/login?mode=signup" variant="primary">Start with Bubbles</ScanLink>
        <ScanLink href="/features">What Bubbles does</ScanLink>
      </div>
    </PublicPage>
  );
}
