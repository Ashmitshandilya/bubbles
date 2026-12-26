// node --test scripts/tokens.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { composeLiteral, contrast, problems, renderLooks, webLooks } from "./tokens.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const tokens = JSON.parse(read("design/tokens.json"));
const css = read("frontend/app/tokens.css");
const colorKt = read("native/app/src/main/java/in/heybubbles/app/ui/theme/Color.kt");
const looksKt = read("native/app/src/main/java/in/heybubbles/app/ui/theme/Looks.kt");
const copy = () => JSON.parse(JSON.stringify(tokens));

test("the repository as it stands has no problems", () => {
  assert.deepEqual(problems(tokens, css, colorKt, looksKt), []);
});

test("Compose literals put alpha first", () => {
  assert.equal(composeLiteral("#050A12"), "0xFF050A12");
  assert.equal(composeLiteral("#8cdcff24"), "0x248CDCFF");
  assert.throws(() => composeLiteral("pink"));
});

test("night is the dark block laid over day", () => {
  const web = webLooks(css);
  assert.equal(web.day["bubbles-blush"], "#FFF5F9");
  assert.equal(web.night["bubbles-blush"], "#050A12");
  assert.equal(web.night["bubbles-mint-deep"] !== undefined, true);
});

test("a colour that drifts from the website is caught", () => {
  const t = copy();
  t.colors.ink.day.value = "#2B1A40";
  const found = problems(t, css, colorKt, renderLooks(t));
  assert.ok(found.some((p) => p.includes("ink (day)") && p.includes("--bubbles-ink")));
});

test("an Android-only colour needs a why", () => {
  const t = copy();
  delete t.colors.raised.night.why;
  assert.ok(problems(t, css, colorKt, renderLooks(t)).some((p) => p.includes("raised (night)") && p.includes("no why")));
});

test("weak contrast is caught", () => {
  const t = copy();
  t.colors.muted.day = { value: "#C9BBD6", web: null, why: "test" };
  assert.ok(problems(t, css, colorKt, renderLooks(t)).some((p) => p.startsWith("day: muted on")));
});

test("a hand-edited Looks.kt is caught", () => {
  const edited = looksKt.replace("0xFF050A12", "0xFF000000");
  assert.ok(problems(tokens, css, colorKt, edited).some((p) => p.includes("run `node scripts/tokens.mjs`")));
});

test("a new Android role without a token is caught", () => {
  const kt = colorKt.replace("val gap: Color,", "val gap: Color, val glow: Color,");
  assert.ok(problems(tokens, css, kt, looksKt).some((p) => p.includes('"glow"')));
});

test("contrast maths matches WCAG", () => {
  assert.equal(contrast("#000000", "#FFFFFF").toFixed(1), "21.0");
});
