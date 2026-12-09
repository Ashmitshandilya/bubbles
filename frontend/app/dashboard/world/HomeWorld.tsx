"use client";

// The home world (plan section 4): Today's data as one living scene, and the same places as a plain list.
//   - The list and the greeting render first, from data, with no WebGL. The 3D canvas loads after the first paint and only if the device can
//     run it (worldMode.ts); it drops to the list by itself when frames are slow.
//   - In the world every place is a real button (named, 48 px at least); the canvas itself is aria-hidden. The list view has the same places,
//     the same chains and the same panels, and is where reduced motion and weak devices start.
//   - A place with nothing logged lately is a dashed ring and says so. It is never drawn full or calm (plan rule 5).
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./world.css";
import { ScanChip, ScanLink } from "../../../components/scan/Controls";
import { useScan } from "../../../components/scan/Root";
import { chainRow, type ChainSpec } from "../../../components/scan/world/chainState";
import { labelSide } from "../../lib/scan-constellation";
import { readStoredTier } from "../../landing/perf/tier";
import { layoutAreas, type AreaId, type WorldArea } from "./areas";
import { pickWorld, type WorldChoice } from "./worldMode";

const WorldCanvas = dynamic(() => import("./WorldCanvas"), { ssr: false });

export type PanelDef = { id: string; label: string; hint?: string };
type View = "list" | "world";

function useMedia(query: string): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const q = window.matchMedia(query);
    const read = () => setOn(q.matches);
    read();
    q.addEventListener("change", read);
    return () => q.removeEventListener("change", read);
  }, [query]);
  return on;
}

/** The light theme follows <html data-appearance>, set before first paint by Settings > Appearance. */
function useDay(): boolean {
  const [day, setDay] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDay(root.getAttribute("data-appearance") === "light");
    read();
    const watch = new MutationObserver(read);
    watch.observe(root, { attributes: true, attributeFilter: ["data-appearance"] });
    return () => watch.disconnect();
  }, []);
  return day;
}

function readEnv(): Parameters<typeof pickWorld>[0] {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  let webgl2 = false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    webgl2 = gl !== null;
  } catch {
    webgl2 = false;
  }
  let storage: Storage | null = null;
  try {
    storage = window.sessionStorage;
  } catch {
    storage = null;
  }
  return {
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    webgl2,
    saveData: Boolean(nav.connection?.saveData),
    mobile: window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 760,
    deviceMemory: nav.deviceMemory ?? null,
    hardwareConcurrency: navigator.hardwareConcurrency ?? null,
    storedTier: readStoredTier(storage),
  };
}

type Props = {
  areas: WorldArea[];
  chains: ChainSpec[];
  /** false: the setup says no body model, so the centre is a calm core of light */
  withBody: boolean;
  /** a link to the body map, unless it is switched off or this is the Android app */
  bodyMapLink: boolean;
  /** the greeting block, as plain HTML text: date, hello, the one sentence */
  hud: ReactNode;
  panels: PanelDef[];
  /** the place or chain whose sheet is open (the camera flies there) */
  focus: AreaId | null;
  onOpenArea: (id: AreaId) => void;
  onOpenChain: (a: AreaId, b: AreaId) => void;
  onOpenPanel: (id: string) => void;
  /** top of the page: banners, the inbox, anything that must be seen before the world */
  above?: ReactNode;
  loading: boolean;
};

export function HomeWorld({ areas, chains, withBody, bodyMapLink, hud, panels, focus, onOpenArea, onOpenChain, onOpenPanel, above, loading }: Props) {
  const { paused } = useScan();
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const day = useDay();
  const [choice, setChoice] = useState<WorldChoice | null>(null);
  const [view, setView] = useState<View>("list");
  const [ready, setReady] = useState(false);
  const labels = useRef(new Map<string, HTMLElement>());
  const chainEls = useRef(new Map<string, HTMLElement>());

  // After the first paint, decide how much world this device gets. Until then (and always on the server) the page is the list.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const c = pickWorld(readEnv());
      setChoice(c);
      setView(c.start);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const name = useMemo(() => new Map(areas.map((a) => [a.id as string, a.label])), [areas]);
  const nameOf = (id: string) => name.get(id) ?? id;
  const showWorld = view === "world" && choice?.canWorld === true;

  // Label side: away from the chains, so a chain never crosses a word (plan 3.11).
  const sides = useMemo(() => {
    const spots = layoutAreas(areas.length, typeof window === "undefined" ? 1 : window.innerWidth / Math.max(1, window.innerHeight));
    const nodes = areas.map((a, i) => ({ id: a.id as string, x: spots[i].x, y: -spots[i].y }));
    const links = chains.map((c) => ({ from: c.a, to: c.b }));
    return new Map(nodes.map((n) => [n.id, labelSide(n, nodes, links)]));
  }, [areas, chains]);

  const register = (map: React.RefObject<Map<string, HTMLElement>>, key: string) => (el: HTMLElement | null) => {
    if (el) map.current.set(key, el);
    else map.current.delete(key);
  };

  const mobile = choice ? typeof window !== "undefined" && (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 760) : false;

  const list = (
    <ul className="sc-wlist" aria-label="Your places">
      {areas.map((a) => (
        <li key={a.id}>
          <button type="button" className="sc-wrow" data-state={a.state} onClick={() => onOpenArea(a.id)}>
            <span className="sc-wdot" style={{ ["--dot" as string]: `var(--scan-${a.token})` }} data-gap={a.state === "gap" ? "" : undefined} aria-hidden="true" />
            <span className="sc-wrow-main">
              <span className="sc-wrow-name">{a.label}</span>
              <span className="sc-wrow-note" data-private={a.state !== "gap" ? "" : undefined}>{a.value ?? a.note}</span>
            </span>
            {a.state === "watch" && <span className="sc-wrow-tag">Worth a look</span>}
          </button>
        </li>
      ))}
      {chains.map((c) => (
        <li key={`${c.a}-${c.b}`}>
          <button type="button" className="sc-wrow" onClick={() => onOpenChain(c.a as AreaId, c.b as AreaId)}>
            <span className="sc-wdot sc-wdot--link" aria-hidden="true" />
            <span className="sc-wrow-main"><span className="sc-wrow-note">{chainRow(nameOf, c)}</span></span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="sc-home">
      <header className="sc-home-bar">
        <Link href="/dashboard" className="sc-home-brand" aria-label="Bubbles home">
          <span className="sc-pulse" aria-hidden="true" style={{ width: 22, height: 22 }}><i /><b /></span>
          <span className="sc-disp">bubbles</span>
        </Link>
        <div className="sc-home-tools">
          {choice?.canWorld && (
            <ScanChip pressed={showWorld} onClick={() => setView(showWorld ? "list" : "world")} aria-label={showWorld ? "Show your places as a list" : "Show your places as the world"}>
              {showWorld ? "List view" : "World view"}
            </ScanChip>
          )}
          <button type="button" className="sc-icon-btn" aria-label="Ask Bubbles or find a page" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event("bubbles:ask"))}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
          </button>
          <Link href="/profile" className="sc-icon-btn" aria-label="Your profile">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5" /></svg>
          </Link>
        </div>
      </header>

      <main id="main" className={`sc-home-main${showWorld ? " sc-home-main--world" : ""}`}>
        {above}
        {showWorld ? (
          <section className="sc-stage" aria-label="Your world">
            <WorldCanvas
              areas={areas}
              chains={chains}
              withBody={withBody}
              tier={choice?.tier ?? "lite"}
              mobile={mobile}
              focus={focus}
              still={paused || reduced}
              day={day}
              labels={labels}
              onChainMiddles={(list) => {
                for (const m of list) {
                  const el = chainEls.current.get(`${m.a}-${m.b}`);
                  if (el) el.style.transform = `translate3d(${m.x - 24}px, ${m.y - 24}px, 0)`;
                }
              }}
              onGiveUp={() => setView("list")}
              onReady={() => setReady(true)}
            />
            <div className="sc-hud">{hud}</div>
            <div className="sc-wlabels" data-ready={ready ? "" : undefined}>
              {areas.map((a) => (
                <button
                  key={a.id}
                  ref={register(labels, a.id)}
                  type="button"
                  className="sc-wbub"
                  data-state={a.state}
                  data-side={sides.get(a.id) ?? "below"}
                  aria-label={`${a.label}: ${a.value ?? a.note}`}
                  onClick={() => onOpenArea(a.id)}
                >
                  <span className="sc-wlabel">
                    <b>{a.label}</b>
                    <span data-private={a.state !== "gap" ? "" : undefined}>{a.value ?? (a.state === "gap" ? "no data yet" : "")}</span>
                  </span>
                </button>
              ))}
              {chains.map((c) => (
                <button
                  key={`${c.a}-${c.b}`}
                  ref={register(chainEls, `${c.a}-${c.b}`)}
                  type="button"
                  className="sc-wchain"
                  aria-label={chainRow(nameOf, c)}
                  onClick={() => onOpenChain(c.a as AreaId, c.b as AreaId)}
                />
              ))}
            </div>
          </section>
        ) : (
          <section className="sc-listview" aria-label="Today">
            <div className="sc-hud sc-hud--flow">{hud}</div>
            {loading && areas.every((a) => a.state === "gap") ? <p className="sc-lede" role="status">Getting your places ready…</p> : list}
          </section>
        )}
        <nav className="sc-chips" aria-label="More from Today">
          {panels.map((p) => (
            <ScanChip key={p.id} onClick={() => onOpenPanel(p.id)}>
              {p.label}
              {p.hint ? <span className="sc-chip-hint"> {p.hint}</span> : null}
            </ScanChip>
          ))}
          {bodyMapLink && <ScanLink href="/body" variant="quiet">Body map</ScanLink>}
        </nav>
      </main>
    </div>
  );
}

