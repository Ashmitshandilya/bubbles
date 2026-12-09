"use client";

// What opens when a place or a chain is tapped (plan section 4): the reading in words, then the way into the real page, which keeps its own
// URL. Sheets use only the new look; the quiet panels (older components) are wrapped separately by the page.
import { ScanLink } from "../../../components/scan/Controls";
import { Panel } from "../../../components/scan/Surfaces";
import { chainRow, type ChainSpec } from "../../../components/scan/world/chainState";
import { SIGNAL_META } from "../dashboard/today";
import { type AreaId, type WorldArea } from "./areas";

const LOG_HREF: Partial<Record<AreaId, string>> = {
  sleep: SIGNAL_META.sleep.log,
  mood: SIGNAL_META.mood.log,
  water: SIGNAL_META.hydration.log,
  move: SIGNAL_META.activity.log,
  food: SIGNAL_META.nutrition.log,
};

export function AreaSheetBody({ area, chains, nameOf, onOpenChain }: { area: WorldArea; chains: ChainSpec[]; nameOf: (id: string) => string; onOpenChain: (a: AreaId, b: AreaId) => void }) {
  const mine = chains.filter((c) => c.a === area.id || c.b === area.id);
  const log = LOG_HREF[area.id];
  return (
    <div className="sc-sheetbody">
      {area.state === "gap" ? (
        <>
          <p className="sc-big">No data yet</p>
          <p className="sc-fine">{area.note}. This is a gap, not a good sign or a bad one.</p>
        </>
      ) : (
        <>
          <p className="sc-big" data-private>{area.value}</p>
          <p className="sc-fine" data-private>{area.note}</p>
        </>
      )}
      <div className="sc-actions">
        <ScanLink href={area.href} variant="primary">Open {area.label}</ScanLink>
        {log && <ScanLink href={log}>Log {area.label.toLowerCase()}</ScanLink>}
      </div>
      {mine.length > 0 && (
        <Panel label="Moves with">
          <ul className="sc-wlist" style={{ padding: 0 }}>
            {mine.map((c) => (
              <li key={`${c.a}-${c.b}`}>
                <button type="button" className="sc-wrow" onClick={() => onOpenChain(c.a as AreaId, c.b as AreaId)}>
                  <span className="sc-wrow-main"><span className="sc-wrow-note">{chainRow(nameOf, c)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

const LEARNING = "How sure: from your own logs, not a cause.";

export function ChainSheetBody({ chain, nameOf }: { chain: ChainSpec; nameOf: (id: string) => string }) {
  const sure =
    chain.form === "full" ? "Fairly sure: it has held up often enough to trust."
    : chain.form === "forming" ? "Still being tested: Bubbles is checking its guesses against what you log."
    : chain.form === "fading" ? "Less sure than before: it has not held up as well lately."
    : "Not tested yet: the two move together in your logs.";
  return (
    <div className="sc-sheetbody">
      <p className="sc-big">{nameOf(chain.a)} and {nameOf(chain.b)}</p>
      <p className="sc-fine" role="status">{chainRow(nameOf, chain)}</p>
      <p>{sure}</p>
      {chain.guesses > 0 && <p className="sc-fine">Held {chain.held} of {chain.guesses} times.</p>}
      <p className="sc-fine">{LEARNING} Moving together does not mean one causes the other.</p>
      <div className="sc-actions">
        <ScanLink href="/insights" variant="primary">See all patterns</ScanLink>
      </div>
    </div>
  );
}

