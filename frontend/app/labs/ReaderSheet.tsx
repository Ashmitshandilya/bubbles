"use client";

// The sheet behind "Read a report" (loaded only once the button is tapped, so the Labs page does not pay for the animation library and the reader's code).
// Pick a lab PDF or photograph the paper, and the results are read on this phone. The file and its text are never uploaded or
// kept. Every result is shown to be ticked, edited or removed; only the ticked ones are saved, through the same /health/labs path the
// "Add a lab result" form uses, so Care, insights and the doctor summary see them like any result typed by hand.

import { useCallback, useRef, useState, type ChangeEvent } from "react";
import { useApi } from "../../components/Providers";
import { ScanButton } from "../../components/scan/Controls";
import { ScanRoot } from "../../components/scan/Root";
import { ScanSheet } from "../../components/scan/Surfaces";
import { responseFailure } from "../../lib/api";
import { checkRow, indexCatalog, isBlocked, isReady, parseReport, readNumber, type Catalog, type Index, type ParsedRow, type RowReason } from "./labParse";
import { alreadySaved, rowBody, type SavedLab } from "./labSave";
import "./reader.css";

type Stage = { kind: "idle" } | { kind: "reading"; text: string; progress: number } | { kind: "confirm" } | { kind: "saving"; done: number; total: number } | { kind: "done"; saved: number } | { kind: "problem"; message: string };

const REASON_TEXT: Record<RowReason, (row: ParsedRow, usual: string) => string> = {
  unknown_test: () => "Bubbles does not have this test on its list yet. Check the name against your report, then tick it to save.",
  unit_missing: (_r, usual) => `No unit was found on this line.${usual ? ` Most labs print ${usual}.` : ""}`,
  unit_unknown: () => "I could not match this unit. Check it against your report.",
  unit_mismatch: (row) => `This unit does not usually go with ${row.name}. Check it against your report.`,
  out_of_bounds: () => "This number does not look like a real result in this unit, so it may have been misread. Check your report and fix the number to save it.",
  qualifier: () => "Your report prints this with a sign. It is saved as printed, as text.",
  repeated: () => "This test appears twice with different numbers. Tick the one that is right.",
};

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function ReaderSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { fetchBubbles } = useApi();
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [savedIds, setSavedIds] = useState<ReadonlySet<string>>(new Set());
  const [date, setDate] = useState("");
  const [dateFound, setDateFound] = useState(true);
  const [lab, setLab] = useState("");
  const [failed, setFailed] = useState("");
  const catalog = useRef<{ data: Catalog; idx: Index } | null>(null);
  const run = useRef(0);
  const pdfInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    run.current++;
    setStage({ kind: "idle" });
    setRows([]);
    setTicked(new Set());
    setSavedIds(new Set());
    setFailed("");
  }, []);
  const close = () => {
    onClose();
    reset();
  };

  async function loadCatalog() {
    if (catalog.current) return catalog.current;
    const response = await fetchBubbles("/labs/catalog");
    if (!response.ok) throw new Error("catalog");
    const data = (await response.json()) as Catalog;
    catalog.current = { data, idx: indexCatalog(data) };
    return catalog.current;
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const mine = ++run.current;
    const live = () => run.current === mine;
    setStage({ kind: "reading", text: "Getting ready", progress: 0 });
    try {
      const { data, idx } = await loadCatalog();
      let lines: string[];
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
        setStage({ kind: "reading", text: "Reading the PDF", progress: 0.1 });
        const { readPdf } = await import("./pdfText");
        const pdf = await readPdf(file, (done, total) => live() && setStage({ kind: "reading", text: `Reading page ${done} of ${total}`, progress: done / total }));
        if (pdf.kind === "text") lines = pdf.lines;
        else {
          const { readPictures } = await import("./ocr");
          lines = await readPictures(pdf.pages, (text, progress) => live() && setStage({ kind: "reading", text, progress }));
        }
      } else {
        const { readPictures } = await import("./ocr");
        lines = await readPictures([file], (text, progress) => live() && setStage({ kind: "reading", text, progress }));
      }
      if (!live()) return;
      const report = parseReport(lines, idx);
      lines = []; // the words of the report are not kept: from here only the rows below exist
      if (report.rows.length === 0) {
        setStage({ kind: "problem", message: "I could not find any results in that file. Try a clearer photo, with the whole page in view and good light, or pick the PDF your lab sent." });
        return;
      }
      const day = report.date ?? todayIso();
      let saved: SavedLab[] = [];
      try {
        const response = await fetchBubbles("/health/labs?days=730");
        if (response.ok) saved = ((await response.json()) as { entries?: SavedLab[] }).entries ?? [];
      } catch {
        saved = [];
      }
      if (!live()) return;
      const already = new Set(report.rows.filter((r) => alreadySaved(r, day, saved, data)).map((r) => r.id));
      setRows(report.rows);
      setSavedIds(already);
      setTicked(new Set(report.rows.filter((r) => isReady(r) && !already.has(r.id)).map((r) => r.id)));
      setDate(day);
      setDateFound(report.date !== null);
      setLab(report.lab ?? "");
      setFailed("");
      setStage({ kind: "confirm" });
    } catch {
      if (live()) setStage({ kind: "problem", message: "I could not read that file on this phone. Try the PDF your lab sent, or a clearer photo." });
    }
  }

  const edit = (id: string, patch: Partial<Pick<ParsedRow, "name" | "value" | "unit">>) => {
    const idx = catalog.current?.idx;
    if (!idx) return;
    setRows((all) => all.map((r) => (r.id === id ? checkRow({ ...r, ...patch }, idx) : r)));
    setTicked((t) => {
      const next = new Set(t);
      const row = rows.find((r) => r.id === id);
      if (row && isBlocked(checkRow({ ...row, ...patch }, idx))) next.delete(id);
      return next;
    });
  };
  const toggle = (id: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const remove = (id: string) => {
    setRows((all) => all.filter((r) => r.id !== id));
    setTicked((t) => {
      const next = new Set(t);
      next.delete(id);
      return next;
    });
  };

  const chosen = rows.filter((r) => ticked.has(r.id) && !isBlocked(r) && !savedIds.has(r.id));

  async function save() {
    if (!date || chosen.length === 0) return;
    let done = 0;
    const kept = new Set<string>();
    setFailed("");
    for (const row of chosen) {
      setStage({ kind: "saving", done, total: chosen.length });
      try {
        const response = await fetchBubbles("/health/labs", { method: "POST", body: JSON.stringify({ date: new Date().toISOString(), ...rowBody(row, date, lab) }) });
        if (!response.ok) {
          setFailed((await responseFailure(response)).message);
          kept.add(row.id);
          break;
        }
        done++;
      } catch {
        setFailed("Bubbles could not be reached.");
        kept.add(row.id);
        break;
      }
    }
    if (kept.size === 0) {
      setStage({ kind: "done", saved: done });
      setRows([]);
      return;
    }
    // some were saved: they leave the list, the rest stay to try again
    const savedNow = new Set(chosen.slice(0, done).map((r) => r.id));
    setRows((all) => all.filter((r) => !savedNow.has(r.id)));
    setTicked((t) => new Set([...t].filter((id) => !savedNow.has(id))));
    setStage({ kind: "confirm" });
  }

  const usualOf = (row: ParsedRow) => (row.testId ? (catalog.current?.idx.byId.get(row.testId)?.unit ?? "") : "");

  return (
    <>
      <ScanRoot aurora={false}>
        <ScanSheet open={open} onClose={close} title="Read a lab report">
          {stage.kind === "idle" && (
            <>
              <p className="lr-intro">Pick the PDF your lab sent, or take a photo of the paper report. Bubbles reads it on this phone. The file and its words are not uploaded and not kept, and nothing is saved until you check each result.</p>
              <div className="lr-actions">
                <ScanButton onClick={() => pdfInput.current?.click()}>Pick a PDF or photo</ScanButton>
                <ScanButton variant="secondary" onClick={() => cameraInput.current?.click()}>Take a photo</ScanButton>
              </div>
              <p className="lr-note">The first time can take a little while, because the reader is loaded onto your phone.</p>
              <input ref={pdfInput} type="file" accept="application/pdf,image/*" hidden aria-label="Choose a report file" onChange={pick} />
              <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden aria-label="Take a photo of a report" onChange={pick} />
            </>
          )}

          {stage.kind === "reading" && (
            <div role="status" aria-live="polite">
              <p className="lr-intro">{stage.text}</p>
              <progress className="lr-bar" max={1} value={Math.max(0.03, stage.progress)} aria-label="Reading progress" />
              <div className="lr-actions" style={{ marginTop: "1rem" }}>
                <ScanButton variant="quiet" onClick={reset}>Stop</ScanButton>
              </div>
            </div>
          )}

          {stage.kind === "problem" && (
            <>
              <p className="lr-ask" role="alert">{stage.message}</p>
              <div className="lr-actions" style={{ marginTop: "1rem" }}>
                <ScanButton onClick={reset}>Try again</ScanButton>
              </div>
            </>
          )}

          {(stage.kind === "confirm" || stage.kind === "saving") && (
            <>
              <p className="lr-intro">
                I found {rows.length} {rows.length === 1 ? "result" : "results"}. Tick the ones to save, and fix anything that was misread. The range shown is the one printed on your report.
              </p>
              <div className="lr-meta">
                <label className="lr-field">
                  Date of the test
                  <input className="lr-input" type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
                </label>
                {!dateFound && <p className="lr-note">I could not find a date on the report, so today is filled in. Change it if the sample was taken earlier.</p>}
                <label className="lr-field">
                  Lab
                  <input className="lr-input" type="text" value={lab} maxLength={60} onChange={(e) => setLab(e.target.value)} placeholder="Optional" />
                </label>
              </div>
              {failed && <p className="lr-ask" role="alert">{failed} The ones that were saved are gone from this list; the rest are still here.</p>}
              <ul className="lr-list" data-private>
                {rows.map((row) => {
                  const done = savedIds.has(row.id);
                  const blocked = isBlocked(row);
                  const usual = usualOf(row);
                  return (
                    <li key={row.id} className="lr-row">
                      <div className="lr-head">
                        <input id={`lr-${row.id}`} type="checkbox" checked={ticked.has(row.id) && !done && !blocked} disabled={done || blocked || stage.kind === "saving"} onChange={() => toggle(row.id)} aria-label={`Save ${row.name}`} />
                        {row.testId ? <label htmlFor={`lr-${row.id}`} className="lr-name">{row.name}</label> : <input className="lr-input" aria-label="Test name" value={row.name} maxLength={80} onChange={(e) => edit(row.id, { name: e.target.value })} />}
                      </div>
                      {done ? (
                        <p className="lr-saved">Already saved for this date: {row.value} {row.unit}</p>
                      ) : (
                        <>
                          <div className="lr-pair">
                            <label className="lr-field">
                              Result
                              <input className="lr-input" inputMode="decimal" value={row.value} onChange={(e) => edit(row.id, { value: e.target.value })} />
                            </label>
                            <label className="lr-field">
                              Unit
                              <input className="lr-input" value={row.unit} placeholder={usual || "none"} onChange={(e) => edit(row.id, { unit: e.target.value })} />
                            </label>
                          </div>
                          <p className="lr-range">{row.printedRange ? `Range printed on your report: ${row.printedRange}` : "No range was found on this line."}</p>
                          {row.reasons.map((reason) => (
                            <p key={reason} className="lr-ask">{REASON_TEXT[reason](row, usual)}</p>
                          ))}
                          <div className="lr-inline">
                            {row.reasons.includes("unit_missing") && usual && (
                              <ScanButton variant="secondary" onClick={() => edit(row.id, { unit: usual })}>Use {usual}</ScanButton>
                            )}
                            {row.suggestion && readNumber(row.value) && (
                              <ScanButton variant="secondary" onClick={() => edit(row.id, { value: row.suggestion ?? row.value })}>Use {row.suggestion}</ScanButton>
                            )}
                            <ScanButton variant="quiet" onClick={() => remove(row.id)} aria-label={`Remove ${row.name}`}>Remove</ScanButton>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="lr-foot">
                <ScanButton disabled={chosen.length === 0 || !date || stage.kind === "saving"} onClick={save}>
                  {stage.kind === "saving" ? `Saving ${stage.done + 1} of ${stage.total}` : `Save ${chosen.length} ${chosen.length === 1 ? "result" : "results"}`}
                </ScanButton>
                <p className="lr-note" style={{ marginTop: 0 }}>Nothing is saved until you tap Save. Bubbles shows your numbers and your lab&apos;s printed ranges; it does not say what they mean. Ask your clinician.</p>
              </div>
            </>
          )}

          {stage.kind === "done" && (
            <>
              <p className="lr-intro" role="status">Saved {stage.saved} {stage.saved === 1 ? "result" : "results"}. They are in your lab results now, and Care and your doctor summary can use them.</p>
              <div className="lr-actions">
                <ScanButton onClick={close}>Done</ScanButton>
                <ScanButton variant="secondary" onClick={reset}>Read another report</ScanButton>
              </div>
            </>
          )}
        </ScanSheet>
      </ScanRoot>
    </>
  );
}
