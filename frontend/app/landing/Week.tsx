// "Your week, read together": sleep, mood and water on the same seven days, as one small chart. A day with no log is a gap, drawn as
// a gap. Server-rendered SVG: no script, no canvas.
import { WEEK_DAYS, WEEK_LINK, WEEK_MOOD, WEEK_SLEEP, WEEK_WATER } from "./data";

const COL = 80;
const x = (i: number) => i * COL + COL / 2;
const moodY = (v: number) => 150 - v * 13;

export function Week() {
  const mood = WEEK_MOOD.map((v, i) => (v === null ? null : { x: x(i), y: moodY(v), v }));
  // The mood line breaks at a missing day instead of drawing across it.
  const line = mood.map((p, i) => (p ? `${i === 0 || !mood[i - 1] ? "M" : "L"}${p.x} ${p.y}` : "")).join(" ");
  return (
    <figure className="lp-card lp-week">
      <figcaption className="lp-eyebrow">One week, three signals · sample data</figcaption>
      <svg viewBox="0 0 560 250" role="img" aria-label="Seven days of sleep, mood and water. Longer nights sit beside better moods. Thursday has no log.">
        {WEEK_DAYS.map((d, i) => {
          const sleep = WEEK_SLEEP[i];
          const water = WEEK_WATER[i];
          return (
            <g key={d}>
              {sleep === null ? (
                <>
                  <rect className="lp-w-gap" x={x(i) - 22} y={40} width={44} height={150} rx={14} />
                  <text className="lp-w-nolog" x={x(i)} y={120} textAnchor="middle">no log</text>
                </>
              ) : (
                <rect className="lp-w-sleep" x={x(i) - 22} y={190 - sleep * 17} width={44} height={sleep * 17} rx={14} />
              )}
              {water !== null && Array.from({ length: water }, (_, n) => <circle key={n} className="lp-w-water" cx={x(i) - 21 + n * 7} cy={204} r={2.6} />)}
              <text className="lp-w-day" x={x(i)} y={232} textAnchor="middle">{d}</text>
            </g>
          );
        })}
        <path className="lp-w-mood" d={line} />
        {mood.map((p) => p && <circle key={p.x} className="lp-w-dot" cx={p.x} cy={p.y} r={6} />)}
      </svg>
      <ul className="lp-legend">
        <li data-k="sleep">Sleep hours</li>
        <li data-k="mood">Mood</li>
        <li data-k="water">Glasses of water</li>
      </ul>
      <p className="lp-week-link">{WEEK_LINK}</p>
    </figure>
  );
}
