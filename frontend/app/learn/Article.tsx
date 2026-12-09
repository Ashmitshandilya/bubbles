import Link from "next/link";
import { PublicPage } from "../landing/PublicPage";
import { ScanHeader } from "../../components/scan/Layout";
import { Panel } from "../../components/scan/Surfaces";
import { ScanLink } from "../../components/scan/Controls";
import { LEARN_NOTE, TOPICS, type Topic } from "./topics";

/** One evidence page: the source's plain facts, when to talk to a health professional, and the citations at the end. */
export function Article({ topic }: { topic: Topic }) {
  const others = TOPICS.filter((t) => t.slug !== topic.slug).slice(0, 4);
  return (
    <PublicPage>
      <ScanHeader eyebrow="Learn" title={topic.title} neon lede={topic.lead} />
      <article className="flex flex-col gap-4">
        {topic.sections.map((s) => (
          <Panel key={s.h} label={s.h}>
            <h2 className="sc-disp text-xl">{s.h}</h2>
            <ul className="mb-0 mt-2 flex list-disc flex-col gap-2 pl-5" style={{ color: "var(--scan-muted)" }}>
              {s.items.map((i) => <li key={i}>{i}</li>)}
            </ul>
          </Panel>
        ))}
        <Panel label="When to talk to a health professional">
          <h2 className="sc-disp text-xl">When to talk to a health professional</h2>
          <ul className="mb-0 mt-2 flex list-disc flex-col gap-2 pl-5" style={{ color: "var(--scan-muted)" }}>
            {topic.see.map((i) => <li key={i}>{i}</li>)}
          </ul>
        </Panel>
        <Panel label="Sources">
          <h2 className="sc-disp text-xl">Sources</h2>
          <ol className="mb-0 mt-2 flex list-decimal flex-col gap-2 pl-5" style={{ color: "var(--scan-muted)" }}>
            {topic.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} rel="noopener noreferrer" className="underline">{s.name}</a>
              </li>
            ))}
          </ol>
          <p className="mb-0 mt-3 text-sm" style={{ color: "var(--scan-muted)" }}>
            Page written from the sources above on <time dateTime={topic.updated}>{topic.updated}</time>.
          </p>
        </Panel>
      </article>
      <p className="mt-6" style={{ color: "var(--scan-muted)" }}>{LEARN_NOTE}</p>
      <nav aria-label="More to read" className="mt-6">
        <p className="sc-label sc-mono m-0">More to read</p>
        <ul className="mt-2 flex list-none flex-col gap-1 p-0">
          {others.map((t) => (
            <li key={t.slug}><Link href={`/learn/${t.slug}`} className="inline-flex min-h-[44px] items-center underline">{t.title}</Link></li>
          ))}
          <li><Link href="/learn" className="inline-flex min-h-[44px] items-center underline">All topics</Link></li>
        </ul>
      </nav>
      <div className="mt-8 flex flex-wrap gap-3">
        <ScanLink href="/login?mode=signup" variant="primary">Start with Bubbles</ScanLink>
        <ScanLink href="/safety">How it stays safe</ScanLink>
      </div>
    </PublicPage>
  );
}
