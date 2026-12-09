"use client";

import { motion, useReducedMotion } from "motion/react";
import { DURATION, EASE_SCAN } from "../lib/scan-motion";
import type { Attention } from "../lib/family";

/** The server's words, shown as they came. An urgent card says what to do first; a "soon" card is one calm line. It arrives with a short fade and never pulses. */
export function AttentionCard({ item }: { item: Attention }) {
  const reduced = useReducedMotion();
  return (
    <motion.section
      className="fam-alert"
      data-level={item.level}
      role={item.level === "urgent" ? "alert" : "status"}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.tap * 2, ease: EASE_SCAN }}
    >
      <h3>{item.title}</h3>
      {item.what && <p className="fam-why" style={{ marginTop: 6 }}>{item.what}{item.date ? `, ${item.date}${item.time ? ` ${item.time}` : ""}` : ""}</p>}
      <p className="fam-do">{item.action}</p>
      {item.lines.length > 0 && (
        <ul>
          {item.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {item.reason && <p className="fam-why">{item.reason}</p>}
    </motion.section>
  );
}
