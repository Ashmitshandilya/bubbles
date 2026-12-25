import { describe, expect, it } from "vitest";
import { lintSource } from "./design-lint.mjs";

describe("design lint", () => {
  it("catches a seeded bad example for every rule", () => {
    const bad = `const a = \`\${CARD} \${CARD}\`;\n<div className="grid grid-cols-3">{xs.map((x) => <b>{x}</b>)}</div>\n<p>Health score 86%</p>\n<p>Well done 🎉</p>`;
    expect(lintSource(bad).sort()).toEqual(["emoji", "nested-card", "score-percent", "tile-grid"]);
  });
  it("passes clean Pearl code", () => {
    expect(lintSource(`<Rows><Row label="Sleep" value="6h" /></Rows>`)).toEqual([]);
  });
});

describe("design lint spacing rule", () => {
  it("flags a named spacing class Tailwind cannot build, and leaves numbers, auto and px alone", () => {
    expect(lintSource(`<div className="mx-auto px-gutter py-3">`)).toEqual(["unknown-spacing"]);
    expect(lintSource(`<div className="gap-page">`)).toEqual(["unknown-spacing"]);
    expect(lintSource(`<div className="sm:px-gutter">`)).toEqual(["unknown-spacing"]);
    expect(lintSource(`<div className="mx-auto mt-auto mb-px gap-x-4 px-4 sm:px-8 -mt-7 space-y-3">`)).toEqual([]);
  });
});

describe("design lint emoji rule", () => {
  it("allows plain marks and flags real emoji", () => {
    expect(lintSource("<span>✓ ✕ ● ○</span>")).toEqual([]);
    expect(lintSource("<p>Great ☀️ day</p>")).toEqual(["emoji"]);
    expect(lintSource("<p>Done ✅</p>")).toEqual(["emoji"]);
  });
});

describe("design lint Night Scan rules", () => {
  const kit = "components/scan/Panel.tsx";
  it("flags a raw hex colour inside the kit, but not outside it or in comments", () => {
    expect(lintSource(`<rect fill="#5CF3FF" />`, kit)).toEqual(["scan-raw-hex"]);
    expect(lintSource(`style={{ color: "#fff" }}`, "app/dev/scan/Gallery.tsx")).toEqual(["scan-raw-hex"]);
    expect(lintSource(`<rect fill="var(--scan-accent)" href="#main" />`, kit)).toEqual([]);
    expect(lintSource(`// was #5CF3FF`, kit)).toEqual([]);
    expect(lintSource(`<rect fill="#5CF3FF" />`, "app/page.tsx")).toEqual([]);
  });
  it("flags a Pearl or hub component inside a scan screen", () => {
    expect(lintSource(`import { Row } from "../../components/pearl";`, "app/dev/scan/Gallery.tsx")).toEqual(["scan-pearl"]);
    expect(lintSource(`import { Icon } from "../hub/HubKit";`, kit)).toEqual(["scan-pearl"]);
    expect(lintSource(`import { Row } from "../../components/pearl";`, "app/dev/pearl/Gallery.tsx")).toEqual([]);
  });
  it("flags the neon glow on body text, not on a heading", () => {
    expect(lintSource(`<p className="sc-neon">Hello</p>`, kit)).toEqual(["scan-glow-body"]);
    expect(lintSource(`<h1 className="sc-disp sc-neon">Hello</h1>`, kit)).toEqual([]);
  });
  it("lets only Milestone import the confetti", () => {
    expect(lintSource(`import { Confetti } from "./Confetti";`, "components/scan/Controls.tsx")).toEqual(["confetti-import"]);
    expect(lintSource(`import { Confetti } from "../../components/scan/Confetti";`, "app/dashboard/page.tsx")).toEqual(["confetti-import"]);
    expect(lintSource(`import { Confetti } from "./Confetti";`, "components/scan/Milestone.tsx")).toEqual([]);
  });
  it("checks the kit's stylesheet for raw hex only", () => {
    expect(lintSource(`.a { color: #5CF3FF; }`, "components/scan/scan.css")).toEqual(["scan-raw-hex"]);
    expect(lintSource(`.a { color: var(--scan-ink); }`, "components/scan/scan.css")).toEqual([]);
  });
});

describe("design lint Quit rule", () => {
  it("flags a shame word in what the Quit screen says, and nothing else", () => {
    expect(lintSource(`<p>You failed today</p>`, "app/quit/PlanPanel.tsx")).toEqual(["quit-shame"]);
    expect(lintSource(`const a = "Start clean";`, "app/quit/PlanPanel.tsx")).toEqual(["quit-shame"]);
    expect(lintSource(`const [failed, setFailed] = useState(false); useEffect(() => setS(0), [reset]);`, "app/quit/QuitClient.tsx")).toEqual([]);
    expect(lintSource(`<p>You failed today</p>`, "app/sleep/page.tsx")).toEqual([]);
  });
});
