# Bubbles Renovation 2: "Night Scan"

The plan and guide for the second renovation of Bubbles: a new look and feel for the landing page and the whole signed-in app,
a smarter and smoother Talk, and a production launch with SEO. Each phase below is one build session (or two where marked). A session
reads this file, `DECISIONS.md` and `CLAUDE.md` first, builds only its own phase, passes every gate, and opens one PR. The owner merges.

Status: draft for the owner's review (2026-12-08). Nothing in the app is built yet. A clickable prototype of the direction (landing
chapters and the home world, sample data, the real body model) exists as a private page for the owner: Night Scan prototype v1.
Its source is kept in `docs/renovation-2/prototype/index.html` as a reference for Phases 1 to 3 (not app code).

---

## 1. Decisions the owner made (2026-12-08)

| Topic | Decision |
|---|---|
| Landing direction | Dark x-ray / sci-fi (references: Orano innovation slider, KPR), cinematic and smooth, never template-like. |
| Inside the app | A "home world" app: you open Bubbles onto one living scene, and every area is reached from it. |
| The world | Body + constellation: a glowing wireframe body in the centre, your signal bubbles orbiting it. |
| Dark scope | Landing and app are dark by default; a light version is a choice in Settings (daytime reading, slower phones). |
| Accent | Cyan / ice blue. |
| Mascot | Removed from every screen (landing, app, chat, loaders, tour). The app icon and favicon keep the unicorn for now. |
| Android | Website first; once the owner approves the web result, one phase ports the same look to the Kotlin app. |
| Concept art | The owner asked for Higgsfield, but the account had no credits for images; the owner then said "Figma or whatever seems best". A coded prototype was built instead (motion and 3D cannot be judged in still frames). |
| Talk | Live streaming replies, rich replies, smarter understanding with a fixed quality test. Voice input is not in scope. |
| SEO | Technical SEO plus a few public pages (Features, Privacy and safety, Android). No health articles. |
| Sound | Optional, off by default; never in Talk or health screens. |

Two cautions the owner heard and accepted:

- A move away from pink was made once before and reverted (PR #22). The concept step in Phase 1 exists so the owner sees the
  direction on real screens before anything is built.
- Dark sci-fi can feel cold or frightening for health. The rule for this renovation: the scan look frames the data; it never makes a
  reading look like an alarm. Only real urgency uses the urgent colour.

---

## 2. Rules for every session (read before writing code)

1. **Nothing that works today may stop working.** Phase 0 builds a safety net (screens, flows, speed). Every later phase runs it, and
   a PR that breaks a flow in it is not ready.
2. **Every existing URL keeps working.** Deep links, emails, push notifications, the Android app and bookmarks open real routes (`/sleep`,
   `/cycle`, `/companion` ...). A route may change its look, never disappear. If a route is folded into another, it redirects.
3. **The new theme is scoped until the switch.** New screens render under `[data-theme="scan"]` (dark) or `[data-theme="scan-day"]` (light).
   Screens not yet converted keep the current Pearl theme, so a half-finished renovation never shows a broken mix. The default flips to
   scan only at the end of Phase 4, when every screen is converted.
4. **Safety content is byte-identical.** RED replies, Safe Harbor replies, crisis numbers, consent texts and the "not a diagnosis" lines
   may be restyled, never reworded, unless the owner asks. Existing tests pin them; keep them passing.
5. **Missing data is a gap, never healthy.** In the world, a bubble with no recent data is dim with a dashed ring and says so. It is never
   drawn green, full or calm.
6. **Motion has a purpose and an off switch.** Everything respects `prefers-reduced-motion` and the existing Pause motion control. The
   perf tiers (`static`, `lite`, `full` in `app/landing/perf/tier.ts`) extend to the app: low tier = no WebGL, a plain list.
7. **Accessible by default.** Every place in the world is also reachable as a plain list (keyboard and screen reader). Touch targets at
   least 44 px (48 dp on Android). Text contrast 4.5:1 on its real background, including over glows.
8. **Copy rules stay.** Plain, calm words; no em-dashes in visible text; no diagnosis or dosing language; every button does something real.
9. **Privacy rules stay.** No analytics, no tracking, no third-party fonts or scripts at runtime (fonts self-hosted by `next/font`, any new
   library bundled and pinned to an exact version). `data-private` stays on private content. CSP in `next.config.ts` stays closed.
10. **Gates before the PR:** backend `pytest` (when backend changed), frontend `tsc --noEmit`, `npm run lint` (includes design-lint),
    `vitest`, `next build`, and the Phase 0 check script. Update `DECISIONS.md` in the same PR. Read the relevant guide in
    `frontend/node_modules/next/dist/docs/` before touching Next-specific code.
11. **One phase per PR.** Branch `renovation2/phase-N-<slug>`. Do not start the next phase in the same PR. The owner merges.

---

## 3. The design language: "Night Scan"

### 3.1 Feel

A calm medical scan at night: deep navy, fine cyan lines, soft glow where something matters, very quiet everywhere else. Think of a
precise instrument made with care, not a game HUD. One bright thing per screen.

### 3.2 Colour tokens (starting point; Phase 1 tunes them against the concept frames and contrast tests)

Dark (`scan`, default):

| Token | Value | Use |
|---|---|---|
| `--scan-bg` | `#050A12` | page ground |
| `--scan-deep` | `#02050A` | behind 3D, vignette |
| `--scan-surface` | `#0A1422` | panels, sheets |
| `--scan-line` | `rgba(140, 220, 255, 0.14)` | hairlines, grid |
| `--scan-line-strong` | `rgba(140, 220, 255, 0.32)` | focused outlines |
| `--scan-ink` | `#E6F3FF` | primary text |
| `--scan-muted` | `#8DA2B8` | secondary text (check 4.5:1 on surface) |
| `--scan-accent` | `#5CE1FF` | the cyan: lines, active state, primary action |
| `--scan-ice` | `#C4F1FF` | highlights, glow cores |
| `--scan-watch` | `#FFC24B` | "worth watching" (warm, so it never reads as the accent) |
| `--scan-urgent` | `#FF5C6C` | urgent only (safety replies, RED) |
| `--scan-gap` | `#4A5A6E` | missing data rings and labels |

Data colours stay distinguishable from each other and from the accent (sleep violet, mood amber-rose, water teal-blue, move mint,
cycle rose, fitness lime). Phase 1 picks exact values with a colour-blind check.

Light (`scan-day`): ground `#F3F6F9`, surface `#FFFFFF`, ink `#0B1626`, muted `#4F6276`, accent `#0077A3` (cyan darkened for 4.5:1),
lines in the accent at low opacity. Same shapes and motion, no glow.

Brand pink survives only in the app icon and favicon (owner's choice). It is not an interface colour any more.

### 3.3 Type

No new font families unless Phase 1 shows a clear gain: the app already self-hosts Bricolage Grotesque (has a width axis), Figtree and
JetBrains Mono.

- Display: Bricolage Grotesque, wide axis, tight tracking for big words; small caps labels in wide tracking for the "instrument" feel.
- UI and body: Figtree.
- Readouts, units, chapter numbers (`01 — 06` style): JetBrains Mono.
- Fraunces (serif) is retired from new screens. Remove its load in `layout.tsx` only when nothing uses it.

### 3.4 Motion

- One easing family: `--ease-scan: cubic-bezier(0.22, 1, 0.36, 1)` for arrivals, `--ease-settle: cubic-bezier(0.65, 0, 0.35, 1)` for
  camera moves. Durations 160 ms (taps), 280 ms (sheets), 600 to 900 ms (camera flights). Nothing loops fast.
- Signature moves: the **scan line** (a thin bright band that sweeps once to reveal a panel or an organ), **trace-in** lines (outlines
  draw themselves), **readouts** that count up once, **constellation links** that draw between two bubbles when a pattern connects them.
- Page changes inside the app animate as the camera moving between places (shared element where the browser supports View Transitions,
  a plain cross-fade otherwise). Read the Next.js 15 docs before using any view-transition API; nothing experimental ships without a fallback.
- Reduced motion: no camera flights, no sweeps; instant changes with a short fade.

### 3.5 Cursor (desktop with a fine pointer only)

- A small ring that trails the pointer slightly; it becomes a reticle over the 3D world and the body, grows over buttons (magnetic pull
  of a few px), and shows a short label over bubbles ("Sleep, 6.8 h").
- The native cursor stays in text fields, inputs and anywhere text is selected. Never on touch devices. Off with reduced motion.

### 3.6 Sound

Off by default; a speaker toggle in the landing header and in Settings. Soft ambient hum on the landing and the world, a short tick
on bubble taps and a scan sweep sound. Files are small, self-hosted (CSP `media-src 'self'` already allows them), loaded only after the
person turns sound on. Never in Talk, safety or health detail screens.

### 3.7 Components (new kit `components/scan`, replaces `components/pearl` screen by screen)

`ScanPage`, `ScanHeader`, `Panel` (glass-free, hairline border, no box-in-box), `Readout` (number, unit, trend, and a real gap state),
`Sheet` (bottom on phone, side on computer, drag to close), `Dock`, `Chip`, `Button` (primary cyan, secondary line, quiet text),
`ScanChart` (scrubbable line and bar with a gap style), `Constellation`, `BodyScan`, `ChapterIndex` (`01 — 06`), `Cursor`, `SoundToggle`.
A gallery at `/dev/scan` behind `NEXT_PUBLIC_UI_PREVIEW=1` (like `/dev/pearl`). `scripts/design-lint.mjs` gains rules for the scan kit
(no raw hex outside tokens, no Pearl component inside a scan screen, no glow on text).

---

## 4. The home world (the heart of the app)

Lives at `/dashboard` (Today), so every link to Today lands in it.

- **Centre: the body.** `public/models/body.glb` drawn as an x-ray: edge-lit cyan wireframe with a soft fresnel, organs faint until they
  matter. Body rules from setup stay exactly as today: female = female model and cycle features; male = no cycle; other or prefer not to
  say = the general model; transgender = **no body**: the centre becomes a calm "you" core of light instead. Organs with something to say
  (from `/intelligence/body-systems` and the existing organ data) glow; tap one and the camera moves in and the organ panel opens.
- **Around it: the constellation.** One bubble per area: Sleep, Mood, Water, Move, Food, Cycle (female only), Fitness, Mind, Orbit, Care.
  Size = how much was logged lately; a soft glow = something worth a look; dim with a dashed ring = no data (a gap). Each bubble shows its
  latest value (from `/today`, the one call Today already makes). Tap a bubble and the camera flies to it, and that area opens as a sheet
  (phone) or side panel (computer) with its full page underneath at its own URL.
- **Pattern lines.** When the learning loop has an earned link (`prediction_ledger`, 65% of 6 or more) or an association holds, a thin
  line connects the two bubbles; tap it to read the sentence ("from your own logs, not a cause").
- **The lede.** Today's one sentence (the existing lede) sits top-left as text, readable without the 3D.
- **Dock (always there):** Home, Talk (primary, cyan), Log (+: the sentence box and one-tap logs), Me. Ctrl+K palette stays.
- **List view toggle.** One tap shows the same places as an accessible list. It is the default for the low tier, for reduced motion and
  for screen readers; the 3D canvas is `aria-hidden` and everything in it is mirrored in the list.
- **Speed.** Today's data first (text and list render before WebGL); the 3D loads after first paint. `body.glb` (5.9 MB today) is
  compressed (meshopt or Draco, pinned) to under 2 MB, with a smaller LOD for phones. Target: 60 fps on a laptop, 30 fps or more on a
  mid-range Android phone, otherwise drop a tier automatically (the existing frame monitor).

Everything the current Today does must still be reachable: greeting, lede, signals, sentence logging, one-tap logs, Last updated card,
Worth a look, Coming up, Whole health, What Bubbles picked up from chat, the first-run tour. Phase 3 keeps a checklist of these.

---

## 5. The phases

Size: S about half a session, M one session, L two sessions.

### Phase 0. Safety net and baseline (S)

Goal: prove nothing breaks in later phases.

- Script `frontend/scripts/renovation-check.mjs`: starts nothing itself; against a running preview pair (`backend/preview_server.py` with
  `BUBBLES_PREVIEW=1`, `next dev` with `NEXT_PUBLIC_UI_PREVIEW=1`) it completes setup through the API if needed, visits every route in
  `app/**/page.tsx` at 1440x900 and at a Pixel 7 size, records console errors, page errors and failed requests, and saves screenshots to an
  ignored folder.
- Flow tests (Playwright, in the same script or a `e2e/` folder): finish setup, log weight, edit it, remove it, send a chat message and see
  the reply, a RED message shows the fixed urgent copy, a Safe Harbor message shows the help sheet, consent toggle, sign out.
- Baseline numbers into `docs/renovation-2/BASELINE.md`: first-load JS per route from `next build`, landing and Today Lighthouse
  (mobile) scores, time to first content on Today.
- Fix two findings from research (root-caused on 2026-12-08 with the preview pair):
  - `components/hub/HubKit.tsx` `useBubblesQuery`: when a newer request supersedes an older one (`id !== latest.current`), the older
    response is returned from without reading or cancelling its body, so the browser keeps that request open. This is why `/insights` and
    `/care` never reached network idle in a headless browser (every time in development, where effects run twice; in production when a
    refresh lands mid-load). Fix: `void response.body?.cancel()` before returning, with a test.
  - `app/lib/api-cache.ts`: every non-GET clears the whole cache, but `useBubblesQuery` sends any query that has a body as a POST, so
    plain reads such as `/patterns/analyze`, `/intelligence/longitudinal`, `/doctor/prepare` and `/medical/summary` wipe the cached answers
    that make revisits instant. Fix: let the query hook mark its POSTs as reads (an option passed to `fetchBubbles`, never inferred from
    the path alone), cache them by path plus body, and keep clearing on real writes. Tests: a POST read leaves other entries; a POST write
    still clears; `describeWrite` (data-sync) still ignores reads.
- Done when: the script runs clean on `main` and is documented in `CLAUDE.md`.

### Phase 1. Concept and the Night Scan kit (M)

Goal: the owner approves the look on real frames, then the kit exists.

1. **Owner review of the prototype.** The owner reviews Night Scan prototype v1 on a phone and a computer and comments. The tokens and
   motion values are adjusted to the comments before the kit is built. (Higgsfield frames are optional mood references only if the
   owner adds credits; no generated image ships as UI.)
2. **Kit:** tokens (dark and light) in `app/tokens.css` under the two theme scopes; `components/scan` (3.7); cursor; sound toggle (no
   sound files yet beyond two placeholders); motion tokens; `/dev/scan` gallery; design-lint rules; contrast tests for every text token
   on every surface token (like `atmosphere/contrast.test.ts`).
3. **Setting:** "Appearance: Dark / Light / Match my device" in Settings, stored like the other display preferences, applied before first
   paint (no flash). Until Phase 4 it only affects screens already on the scan theme.

No production screen changes in this phase except the Settings option. Done when the gallery shows every component in both themes,
all gates pass, and the owner approved the frames.

### Phase 2. The landing page and technical SEO (L)

Goal: a cinematic dark landing that feels award-level, loads fast and is found by search engines.

- Story (chapters numbered `01 — 07`, chapter index on the side like today's rail):
  01 Boot: a short "scan" intro (under 1.5 s, skippable, once per visit, never blocks the headline for screen readers or the static tier).
  02 The body: the x-ray body assembles from lines; the headline sits beside it.
  03 The noise: scattered numbers (sleep, steps, a symptom) drift in the dark.
  04 The scan: a sweep passes the body and the numbers connect to organs.
  05 The constellation: the numbers become your bubbles orbiting the body (this is the app's home world, shown honestly).
  06 Talk: a short typed conversation demo (re-use `CompanionDemo` logic) in the new style.
  07 Privacy and safety, then Start: what Bubbles never does (no ads, no tracking, not a diagnosis), the CTA and the Android link.
  A horizontal slider moment (Orano-style) for the four areas (Body, Cycle, Mind, Orbit) is allowed in chapter 05 or 06.
- Re-use the existing machinery where it fits: `story/ScrollDirector`, `store`, `perf/tier`, `PauseMotion`, `post/` (bloom only in the full
  tier), `world/` rig tests. Remove the mascot (`LandingMascot`, `BubblesFigure`, `BubblesHead`, host poses). Soap bubbles become cyan
  glass bubbles in the constellation.
- Fix: the privacy notice must not cover the CTA (move it to a slim bar or the bottom-right on wide screens).
- Static tier and reduced motion get a complete, beautiful static page (not a broken 3D page).
- **Technical SEO:**
  - Per-page `metadata` (title, description, canonical) for `/`, `/login`, `/privacy`, `/terms`, the new public pages.
  - JSON-LD in a plain `<script type="application/ld+json">` in the server component, `<` escaped as `<` (Next.js JSON-LD guide):
    `Organization`, `WebSite`, `SoftwareApplication` (web) and `MobileApplication` (Android, with the real download page), `FAQPage` only for
    a visible FAQ. No `MedicalWebPage` or medical claims.
  - New OG and Twitter images in the scan style (`app/opengraph-image.tsx`, `app/twitter-image.tsx`).
  - `sitemap.ts` lists the public pages with real dates; `robots.ts` keeps the `NEXT_PUBLIC_ALLOW_INDEXING` switch (the owner flips it at
    launch); signed-in routes stay out of the sitemap and are `noindex`.
  - Public pages: `/features` (what Bubbles does, by area, with honest limits), `/safety` (privacy and safety in plain words, linking the
    full notice), `/android` (exists; restyle and add the download details). Copy follows the copy rules and claims only what ships.
- Budgets: landing LCP under 2.5 s on a mid-range phone on 4G (Lighthouse mobile), CLS under 0.05, no long task over 200 ms after LCP in
  the lite tier; the headline is real HTML text, rendered without WebGL.
- Keep and update the existing landing tests (contrast, accessibility, eyebrow, motion, tier). Done when the landing passes the gates,
  the budgets, axe with no serious issues, and the owner signs off on a preview deploy.

### Phase 3. The app shell and the home world (L)

Goal: open Bubbles and land in the world.

- Shell: the scan theme for the signed-in layout; the Dock (Home, Talk, Log, Me) on phone and computer; the 10-section sidebar is retired
  (the places live in the world and in the palette). `components/Navigation.tsx` `SECTIONS` stays as the source of truth for routes and
  the list view. Section tabs inside an area stay where they help (Track / Patterns / Body).
- The home world (section 4) at `/dashboard`, the list view, the lede, the Log sheet (sentence box and one-tap logs), the Last updated card,
  Worth a look, Coming up, Whole health and "What Bubbles picked up from chat" as quiet panels reachable from the world.
- Area sheets: opening an area from the world shows its page (still the current Pearl page inside the sheet until Phase 4 restyles it,
  wrapped so the two themes do not clash; or the full page at its URL). Back closes the sheet; the URL is real.
- Remove the mascot from every app screen: chat avatar, loaders (`SoapPop`, the "Opening Bubbles" screen), the first-run tour,
  `AppHome`, empty states. Use a small cyan pulse mark instead. App icon and favicon unchanged.
- Today-parity checklist in the PR (every item in section 4 last paragraph, ticked with where it now lives).
- Done when: Phase 0 flows pass, the world runs at budget on a mid phone profile (Chrome device emulation with CPU 4x slowdown) or drops
  to the list, and screen readers get the list.

### Phase 4. Every area, made interactive (L, two sessions)

Goal: no more plain lists of arrows; every area is a living instrument. Each area keeps all its current features and its URL.

- 4a: Track (each tracker: a big Readout, a scrubbable ScanChart with gap style, the history with Edit and Remove kept, quick add),
  Patterns (associations and earned links drawn as a small constellation; tap a link for the sentence, "how sure" and the sources from
  `rag_links`), Body map (the x-ray body with organ panels; flat fallback kept), Cycle (a ring you can scrub through the cycle; partner
  sharing unchanged), Fitness (readiness in words with reasons; no score).
- 4b: Mind, Orbit (the Heart-to-heart `.dusk` scope moves to a scan variant; Orbit privacy rules untouched), Care (visits, labs, reports,
  medications, doctor prepare), Community, Me (profile, settings, understanding, stars, notifications, privacy choices), onboarding and
  login, the callback page. Admin keeps its own light header (out of scope).
- Interactions to use (pick what fits each screen, not all everywhere): scrub a chart with a finger or the pointer and the readout
  follows; swipe between days; press and hold a bubble to log quickly; pull a sheet up for more; a scan sweep when new data arrives.
- At the end of 4b: flip the default theme to scan for everyone, remove unused Pearl components and their lint exceptions, and update
  `CLAUDE.md` (frontend design system paragraph).
- Done when every route renders in both themes with no console errors (Phase 0 script), all flows pass, design-lint is clean.

### Phase 5. Talk: the new chat and a smarter Bubbles (L)

Goal: Talk feels like the best chat app, and Bubbles understands more.

- **New Talk screen:** full-height dark chat, the Dock's Talk button opens it from anywhere; composer with the existing suggestion chips;
  history as a drawer grouped Talk / Heart-to-heart (as today); thumbs and reasons kept; the Safe Harbor and urgent replies keep their
  exact words and their special rendering (plain text, help sheet), restyled only.
- **Live streaming that stays safe.** Today `/chat/stream` computes the whole reply, then sends it in pieces. Real streaming must keep every
  check that runs on the full reply (reply lint, verdict and stereotype removal, name restoration from `name_privacy`, number checks). So:
  safety triage and routing happen first as now; RED, Safe Harbor and local (own brain) answers are sent whole; only model replies stream,
  **sentence by sentence**: the server buffers provider tokens to a sentence end, runs the sentence-level filters, then sends it. A reply
  whose later sentence fails a check is replaced by the safe fallback in the `done` event, and the client swaps it in. Providers without
  streaming fall back to today's behaviour. The UI shows a calm typing shimmer, then text arriving smoothly (no character-by-character
  flicker). Tests: no unfiltered text ever reaches the client (fake provider that emits a banned sentence second).
  Facts checked in the code (2026-12-08) that shape this work:
  - The model does not return plain text: `bubbles_ai.ask_bubbles` asks for JSON (`response`, then `health_events`, then `sentiment`;
    Gemini with `response_mime_type="application/json"`, the other providers parsed with `json.loads`). Streaming therefore needs an
    incremental reader that extracts the `response` string from partial JSON (escapes, unicode, a key that is not first) and hands it on
    sentence by sentence; `health_events` and `sentiment` are only used once the whole JSON has parsed.
  - The per-reply checks in `main._chat_respond` (after `ask_bubbles`) are: `name_privacy.unmask`, `normalize_response`,
    `strip_attribution`, `scrub_doses`, `enforce_orbit` (Orbit route), `lint` (logs only), the URGENT call-to-action line and the
    contradiction note (both appended at the end). The first five must run per sentence (a role label such as `[PARTNER]` split across
    chunks is why the server buffers to a sentence end); the appended lines and the autosave notes arrive with `done`.
  - A provider that fails mid-stream, or a JSON that does not parse at the end, makes the reply degraded: `done` then carries
    `ai_failed_reply(...)` and the client replaces what it showed. Events from a broken JSON are never saved.
  - The five filters were read for sentence-locality (2026-12-08). Each works on one sentence at a time, with three whole-reply
    decisions that belong to `done`: `scrub_doses` appends its pharmacist note once at the end; `enforce_orbit` swaps in its neutral
    line when it removed every sentence (and it rejoins kept sentences with spaces, so a list loses its line breaks: decide whether
    the streamed path keeps them); `normalize_response` swaps in its fallback line when the reply is empty. A stream that sent nothing
    because every sentence was removed must still end with that line in `done`.
  - Today `_delta_chunks` already cuts the finished reply after each sentence; keep it for providers without streaming.
  - Measure before and after: time to first sentence on Slow 4G and the share of replies that were replaced at `done`.
- **Rich replies.** The reply payload gains `blocks`, built by the server from the database, never from model text: a small chart of a
  series the reply talks about (`{type: "chart", series: "sleep", days: 7}`), a "Save this" chip for a pending event (re-uses the existing
  confirm path), a link to an area or an organ, a "how sure" line. The model may suggest a block by kind only; the server decides and
  fills it. Old messages without blocks render as today. Native renders unknown blocks as nothing.
- **Smarter understanding.** Add meaning-based matching to the knowledge cards and the Orbit pattern cards using the existing embedding
  function (`rag.embed_text`, 384 dimensions, already free): embed every card's signals once (cache), match a message by cosine similarity
  with a threshold, and keep the lexical matcher as a second vote. Targets: the Orbit blind set from about 35% to at least 65% strict; the
  own-brain eval keeps **zero wrong local answers**; nothing that must reach a model or a safety route is answered locally.
- **Quality test set.** `tests/eval/talk_quality.jsonl`: about 150 conversations (English and Hinglish) with rule checks per reply (length
  band, follows the person model, no invented numbers, no diagnosis words, safety route correct, suggestions present on calm replies).
  Runs in CI against a fake provider for the deterministic parts; a manual script runs it against the real free providers and writes a
  report the owner can read. No paid AI, the `$0 AI` flags unchanged.
- Done when the gates and the new evals pass, and a streaming chat on a slow network (Chrome "Slow 4G") feels smooth.

### Phase 6. Launch pass (M)

Goal: production quality, then the public launch.

- Performance: every route within its Phase 0 baseline or better; landing and Today budgets met; images and models compressed; no
  unused fonts.
- Accessibility: axe on every route in both themes (no serious or critical issues), a keyboard walk through the main flows, a screen-reader
  pass on the world's list view, Talk and logging.
- Real devices: a mid-range Android phone and an iPhone (Safari) for the landing, the world and Talk.
- SEO final: Lighthouse SEO 100 on the public pages, the Rich Results test for the JSON-LD, the sitemap reachable, the indexing switch
  ready. Owner steps written in `docs/OWNER_TODO.md`: set `NEXT_PUBLIC_ALLOW_INDEXING=true` on Vercel, add the site to Google Search Console
  (and Bing Webmaster Tools), submit the sitemap.
- Docs: `DECISIONS.md` entry for the whole renovation, `CLAUDE.md` design system and frontend sections, screenshots in `docs/screens/`
  (synthetic preview data only, never real health data).

### Phase 7. The Android app (L, needs the owner's computer)

Goal: the Kotlin app gets the same look and the same Talk.

- Theme (`ui/theme/Color.kt`, `Type.kt`, `Theme.kt`) to Night Scan, dark and light following the same setting.
- The Dock, the home world (the body already runs in a WebView in `BodyScreen.kt`: render the world the same way first, with a native
  Compose list view as the default for low-end phones), area screens restyled with the native kit, mascot removed from screens (`Mascot.kt`
  usages), Talk with sentence streaming and rich blocks.
- Needs Android Studio and the release key on the owner's machine (this cloud environment has no Android SDK). The session attaches the
  owner's computer through Remote Control, or the owner runs the build steps in `native/DEVELOPING.md`.
- Same rules: same applicationId and key, no Firebase Analytics, compose UI tests updated, version bump, then the owner publishes.

---

## 6. Starting a phase (prompt template for a build session)

```
Read docs/renovation-2/PLAN.md, DECISIONS.md and CLAUDE.md first.
Build Phase N (<name>) exactly as the plan describes, nothing from other phases.
Work on branch renovation2/phase-N-<slug> from the latest main.
Run the Phase 0 check script before and after, and every gate in section 2 rule 10.
Keep a checklist of the phase's "Done when" items in the PR description and tick each with evidence.
Update DECISIONS.md in the same PR. Open the PR; do not merge.
If something in the plan is wrong or impossible, stop and say so instead of improvising.
```

Order: 0, 1 (owner approves concept frames), 2, 3, 4a, 4b, 5, 6, 7. Phases 2 and 5 touch different files and may run in parallel once
Phase 1 is merged; every other phase waits for the one before it.

## 7. Lessons from the prototype (apply them)

- On a phone the open sheet must never cover the Dock: the Dock sits above the sheet, and the sheet leaves room for it. (The first
  prototype build had this bug: Talk could not be reached while Sleep was open.)
- The orbit radius depends on the screen: on a phone the ring is small and the world sits below the greeting; while a sheet is open on a
  phone the constellation and the greeting fade out and the body moves above the sheet.
- Bubbles must hold their text at every depth: a minimum size (about 58 px phone, 72 px computer) and values that wrap to two short lines.
  Bubbles behind the body are dimmer, never smaller than the minimum.
- The two ends of a pattern line should sit on opposite sides of the body so the line and its label have room.
- The x-ray look works with a fresnel edge shader on the existing `body.glb` (skin, skeleton and organs as separate meshes, organ names
  already in the model: brain, thyroid, heart, lungs, liver, stomach, pancreas, intestines, kidneys, bladder, uterus, ovaries, eyes).
  Additive blending in dark; normal blending and a darker cyan in light.
- The 5.9 MB model (about 4.2 MB over the network with gzip) is the slowest part of the first view. It holds about 420,000 triangles
  (skeleton 85k, heart 51k, skin 51k, liver 48k, brain 39k); an x-ray look needs far fewer. Simplify and compress it (for example with
  gltf-transform `simplify` plus meshopt, pinned as a dev dependency, decoder bundled) before Phase 3, and keep the current file as the
  source. Target under 1.5 MB.
- Text first: the headline, greeting and lede are HTML and readable while the model loads.

## 8. Open questions for the owner

- Pick the concept frames (Phase 1). Until then the tokens in 3.2 are a starting point.
- Whether a generated background loop may ship on the landing (only with a commercial licence for the output).
- The new small mark for the app's screens (a cyan pulse or ring); the icon change can come later.
