import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage } from "../landing/PublicPage";
import { ScanHeader } from "../../components/scan/Layout";
import { Panel } from "../../components/scan/Surfaces";
import { LEARN_NOTE, TOPICS, learnRobots, reviewedSlugs } from "./topics";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const reviewed = await reviewedSlugs();
  return {
    title: "Learn | Bubbles",
    description: "Short, plain pages on sleep, water, iron, vitamins, blood pressure, the cycle and stress, each written from a trusted health source with the sources listed.",
    alternates: { canonical: "/learn" },
    robots: learnRobots(reviewed.length > 0),
  };
}

export default function LearnPage() {
  return (
    <PublicPage>
      <ScanHeader eyebrow="Learn" title="Plain pages from trusted sources." neon dot lede="Each page is written only from the health sources it lists. None of it is a diagnosis." />
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {TOPICS.map((t) => (
          <li key={t.slug}>
            <Panel label={t.title}>
              <h2 className="sc-disp text-xl"><Link href={`/learn/${t.slug}`} className="inline-flex min-h-[44px] items-center">{t.title}</Link></h2>
              <p className="m-0" style={{ color: "var(--scan-muted)" }}>{t.lead}</p>
            </Panel>
          </li>
        ))}
      </ul>
      <p className="mt-8" style={{ color: "var(--scan-muted)" }}>{LEARN_NOTE}</p>
    </PublicPage>
  );
}
