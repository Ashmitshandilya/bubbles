# Bubbles Renovation 2: "Night Scan"

The plan and guide for the second renovation of Bubbles. It covers:

- a new look and feel for the landing page and the whole signed-in app, a little softer and cuter than plain sci-fi;
- a Bubbles that works between conversations: it reads a person's data every day, connects it, asks, and brings back a few useful
  things (section 5);
- Quit support for tobacco, alcohol and porn, safe after a slip (section 6);
- a smarter, smoother Talk;
- a production launch with SEO;
- the Android app.

Each phase below is one build session (or two where marked). A session reads this file, `DECISIONS.md` and `CLAUDE.md` first, builds
only its own phase, passes every gate, and opens one PR. The owner merges.

Status: second draft (2026-12-08), for the owner's review. Nothing in the app is built yet. Two prototypes exist as private pages
for the owner:

- **Night Scan prototype v1**: the home world. Its source is `docs/renovation-2/prototype/index.html`.
- **Landing v2**: the long interactive landing the owner approved ("I loved what you made"). Its source is
  `docs/renovation-2/prototype/landing.html`.

Both are references, not app code. The research behind sections 5, 6 and 7 is in section 12, with sources.

**At a glance, for a build session.**

- **What we are building:**
  1. a neon night-scan look, cyan and electric blue with a tint of pastel pink, soft and round (section 3);
  2. a living home world (section 4);
  3. a Bubbles that looks over every person's data every day, connects it, asks one good question and brings back a few
     explained things, built to run for many people without breaking (section 5);
  4. Quit support (section 6);
  5. a Talk and Heart-to-heart that listen first, know what the person wants, keep the plot of long talks and never take sides
     (section 7, Phases O and 5);
  6. a codebase with no dead code (Phase C and rule 12);
  7. the owner's added phases (2026-12-09): Wrapped, lab report reader, caring for a parent, women's health modes, calm tools,
     body clock, bubble garden, app lock and passkeys, invite and launch kit.
- **How:** one phase per session, in the order in section 10, with every gate green. Improve on the plan where it clearly serves
  the goal; never cross a rule in section 2 (section 10 says how).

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
| Landing (later the same day) | Longer and more interactive; it is also the owner's portfolio showcase. Scroll-driven 3D body, a pinned sideways slider, a bubble playground, kinetic type. Built as Landing v2 and approved. |
| Accent texture | "The cyan should have a neon texture with a very little pastel pink added": neon cyan `#5CF3FF` with a pastel pink `#FFC4E1` used sparingly (rims, a thin offset on glowing words, one dot per headline). |
| Feel of the app | "A little more cuter": soft, round and friendly on top of the Night Scan base (section 3.8). No mascot. |
| Intelligence | Bubbles should process each person's data regularly, connect everything, give insights, inspect and update, and ask as well as tell (section 5). |
| Quit support | Quitting support "for the male section" (section 6). |
| Orbit and Talk | "Work more on the orbit thing ... more intelligent and a better way to talk and understand" (section 7). How things are shown is "a big concern" (section 3.10). |
| Workflow | The owner made a Claude project for Bubbles and will run the build sessions there (section 10). |
| More phases (2026-12-09) | The owner picked nine more: Wrapped 2026 (W), a lab report reader (R), caring for a parent (F), women's health modes (H), calm tools (Z), a body clock (B), a bubble garden (G), app lock and passkeys (S), and an invite and launch kit (N). Calm sounds are allowed on `/calm` after a tap; evidence pages from the verified library are allowed under the rules in Phase N. |
| Answers (2026-12-08, later) | One pull request per phase, merged by the owner. Quit is shown in the male menu slot, and anyone else can turn it on from Track or Settings. The first version covers tobacco (smoking and chewing), alcohol and porn; cannabis, betting and gaming, and scrolling come later after more research. Display type is **Anybody**. |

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
12. **No dead code, no waste.**
    - A phase leaves nothing behind that nothing uses: replaced components, old routes, unused exports, unused dependencies,
      commented-out code, stubs, `TODO` placeholders.
    - Something replaced is deleted in the same PR, together with its tests and lint exceptions.
    - Phase C adds the checks (`npm run deadcode` with knip, and vulture for the backend) and they become a gate.
    - A false positive goes in the checker's allow file with one reason, like `design-lint.allow`.
    - New code is wired in and used in the same PR, or it is not added.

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
| `--scan-accent` | `#5CF3FF` | the neon cyan: lines, active state, primary action (was `#5CE1FF`; Landing v2 value) |
| `--scan-ice` | `#E4FDFF` | highlights, glow cores, neon text fill |
| `--scan-pink` | `#FFC4E1` | pastel pink, sparingly: a rim on the body, a 1.5 px offset shadow on neon words, one dot per headline, milestone confetti. Never for data, status or a button. |
| `--scan-watch` | `#FFC24B` | "worth watching" (warm, so it never reads as the accent) |
| `--scan-blue` | `#3D8BFF` | electric blue: the second neon, for depth (gradients from cyan to blue, far bubbles, the back of the body) and charts' second series. Never a status. |
| `--scan-pink-hot` | `#FF8AD0` | the core of a pink glow only (inside `--scan-pink` halos). Never text or fills. |
| `--scan-urgent` | `#FF5C6C` | urgent only (safety replies, RED) |
| `--scan-gap` | `#4A5A6E` | missing data rings and labels |

Data colours stay distinguishable from each other and from the accent (sleep violet, mood amber-rose, water teal-blue, move mint,
cycle rose, fitness lime). Phase 1 picks exact values with a colour-blind check.

Light (`scan-day`): ground `#F3F6F9`, surface `#FFFFFF`, ink `#0B1626`, muted `#4F6276`, accent `#0077A3` (cyan darkened for 4.5:1),
lines in the accent at low opacity. Same shapes and motion, no glow.

Brand pink lives on in the app icon and favicon, and in the light pastel `--scan-pink` accent above. Hot pink is not an interface
colour any more.

The neon recipe from Landing v2: ice text fill, a two-layer cyan glow (`--glow`), and a faint pink offset
(`text-shadow: var(--glow), -1.5px 0 0 color-mix(in srgb, var(--scan-pink) 55%, transparent)`). Use it on display words only. Body
text never glows (design-lint rule).

### 3.3 Type

Landing v2 uses **Anybody** for display. It is a variable font with a width axis from 50 to 150, and the hero letters widen near the
cursor. It is open source (SIL OFL) and is self-hosted with `next/font/google`, which downloads it at build time. The owner chose it
for display: it replaces Bricolage Grotesque on new screens, and Bricolage's load is removed once nothing uses it. The rest
stays as the app has it: Figtree and JetBrains Mono.

- Display: Anybody, wide axis, tight tracking for big words; small caps labels in wide tracking for the "instrument" feel.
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

**Motion library and the Motion AI Kit.** The repo carries Motion's AI Kit:

- `.claude/skills/motion*` (the `/motion` router and links to the served skills);
- `.claude/agents/motion-reviewer.md`;
- `.mcp.json` (Motion's hosted server `https://mcp.motion.dev`, no key).

A build session that animates anything first reads the served `animate` skill (via `/motion` or `motion-animate`) and follows it.
The Landing v2 prototype keeps its hand-written rAF loop and Lenis; the app uses the `motion` package (`motion/react`, MIT, pinned
to an exact version and bundled, so rule 9 holds). The rules taken from the kit:

- **Pick the simplest tool.**
  - CSS for colour, opacity, hover and press states that are never interrupted, `@starting-style` entrances, and loops such as
    shimmer.
  - Motion for:
    - springs on anything that can be interrupted (the squish in 3.8, drag, a sheet you throw);
    - `AnimatePresence` for anything that leaves the screen (sheets, inbox cards, toasts);
    - `layout` and `layoutId` for layout changes and shared elements (a bubble that becomes a sheet, the tab indicator, a card
      that expands), instead of animating width, height, top or left;
    - `useScroll` and `whileInView` for scroll effects.
- **Only transform, opacity, clip-path and filter** animate. No allocation inside per-frame callbacks.
- **One `<MotionConfig reducedMotion="user">`** at the root of the signed-in app. On top of it sits the existing Pause motion
  control, which turns everything off.
- **Durations:**
  - 150 to 300 ms for small things, up to 500 ms for sheets and big surfaces;
  - springs with `bounce` 0.15 to 0.25 for UI;
  - no overshoot on health numbers or safety screens.
- **Every animation shows a change of state, a relationship or feedback.** Nothing is decoration only.
- **`motion-reviewer` audits.** Phase 6 runs the reviewer agent over `frontend/` to grade every animation and fix what it finds.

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
(no raw hex outside tokens, no Pearl component inside a scan screen, no glow on body text).

### 3.8 The soft layer ("a little more cuter")

Night Scan is the base: dark, precise, calm. The soft layer makes it friendly without a mascot. It follows the 2026 trend toward soft
volume (claymorphism done lightly), round shapes, pastel accents and playful micro-interactions that have a purpose. These are rules
for the kit, not decoration added screen by screen:

- **Round.**
  - Bubbles, chips and the Dock are full circles or pills.
  - Panels use a 20 px radius on computers and 24 px on phones; sheets use 28 px at the top.
  - No sharp corner on anything a person touches.
- **Soft volume.** Bubbles and the primary button have:
  - a faint inner highlight at the top left;
  - a soft shadow in the accent's hue, never grey.

  This is a single CSS layer with no extra images. Light theme: a soft pastel ground (`#F3F6F9` with a hint of cyan), never pure white
  behind bubbles.
- **Squish.** Pressing a bubble, chip or button scales it to about 0.94 with a spring (stiffness about 400, damping about 22) and lets
  go with one small overshoot. Hover lifts it by 2 px. Reduced motion: no scale, a colour change only.
- **Pastel data colours.** Signal colours become pastel versions of the ones in 3.2, so a screen full of bubbles reads as gentle. Status
  colours stay strong and are reserved:
  - `--scan-watch` for "worth a look";
  - `--scan-urgent` for urgent only.

  A pastel never means "fine".
- **Bubble confetti** for rare, real milestones only:
  - a first week logged;
  - a quit milestone (section 6);
  - an experiment finished.

  Six to ten small cyan and pink bubbles rise and pop once. Never for a single log, never in Talk or after a hard check-in, never with
  reduced motion.
- **Friendly empty states.** One line, one action and a small drawing of empty bubbles: "Nothing here yet. Log your first night of
  sleep." No guilt words ("you haven't", "missed", "failed").
- **Small delights that do something.**
  - The Log button breathes slowly when today has nothing logged; it stops after the first log.
  - Pull-to-refresh is a bubble that fills and pops.
  - The world's bubbles drift a little.
  - Tapping the cyan pulse mark plays one ripple.

  Each has an off switch through Pause motion.
- **Guardrails.** Cute never touches safety, Safe Harbor, Orbit hard moments, Mind check-ins after a low score, or the urgent colour.
  Those screens stay plain and calm. Contrast rules (rule 7) apply to every pastel on every surface. A design-lint rule rejects confetti
  imports outside the milestone module.

### 3.9 The neon signature (what makes it fascinating)

The owner asked for a UI that is "more fascinating", in neon cyan and blue with a tint of neon pastel pink. These are the signature
pieces. Every screen uses a few of them, never all at once, and each is CSS or shader-cheap.

| Piece | What it looks like | How it is built (cheap) | Where |
|---|---|---|---|
| **Neon tube type** | Display words glow like a cyan tube with a faint pink fringe on one side | The 3.2 recipe: ice fill, a two-layer cyan text-shadow, a 1.5 px pink offset | Landing headlines, page titles, big readouts (one per screen) |
| **Gradient hairlines** | Hairlines that run cyan to blue to a pink tip | `linear-gradient(90deg, var(--scan-accent), var(--scan-blue) 70%, var(--scan-pink))` on 1 px borders via `border-image` or a pseudo-element | Panel tops, the Dock edge, section dividers |
| **Aurora ground** | A very slow, very dim wash of cyan, blue and pink behind everything, like light under water | 3 blurred radial gradients on one fixed layer, moved by a 60 s CSS animation; opacity under 0.12; off with reduced motion and on the static tier | App and landing background |
| **Scan sweep** | A thin bright band passes once over new data | One absolutely positioned gradient bar with `transform` only | A readout updating, an inbox card arriving, the body scan |
| **Glow on focus, not at rest** | Panels are quiet lines at rest; the focused or hovered one lights its edge | `box-shadow` in the accent, transition 160 ms | Panels, chips, inputs (keyboard focus ring is the same glow, at least 3:1) |
| **Chains** | Links between bubbles are steel chains that forge one link at a time; an earned chain gets one cyan glint | 3.11: instanced steel links on a Verlet chain in 3D, SVG links on a catenary in 2D | Home world, Patterns, inbox cards, Talk blocks |
| **Bloom in 3D** | The x-ray body and bubbles glow softly | The existing `post/` bloom, full tier only | World and landing |
| **Particle pops** | A popped bubble breaks into a few cyan and pink specks | 6 to 10 DOM or canvas dots, 400 ms, transform and opacity only | Playground, milestones |
| **Cursor glow** | A soft cyan halo follows a fine pointer and brightens near buttons | One fixed element moved with `transform` in a rAF | Desktop only (3.5) |

**Light theme.** Neon becomes ink: the same gradients are darker (accent `#0077A3`, blue `#1F5FD1`, pink `#C2477F` for the fringe
only). There is no glow and no aurora, only crisp coloured lines.

**Limits.**

- At most one neon-tube word and one sweep per screen at a time.
- Glow never sits behind body text: contrast is measured with the glow present.
- Pink never carries meaning (not a status, not a data series).
- Phase 1's gallery shows each piece on its own, in both themes, with a frame-time check on a 4x CPU slowdown.

### 3.10 Showing things: how every number, link and gap is represented

How things are shown decides whether people trust Bubbles, so it gets its own rules. A build session reads the `dataviz` skill
before drawing any chart.

- **Compare to the person's own usual, never to a population.**
  - Every series shows a soft band for "your usual" (the 28-day median and spread from `baselines.py`) behind the line.
  - A reading outside the band is marked by its position, never by red.
  - Population ranges appear only where the clinical packet allows, labelled as general guidance.
- **Gaps look like gaps.** Missing days are breaks in the line with a dashed bridge and a "no data" label on hover or tap. A
  bubble with no recent data is dim with a dashed ring. A gap is never drawn as zero, flat or green.
- **How sure, in words and in form.**
  - Every insight shows "how sure" as words (Early hint, Fairly sure, Holding up), with three small dots.
  - A link is a light thread while it is only an association, a forming chain (ghost links, one forged per guess that held) while it
    is being tested, and a full steel chain once earned (3.11).
  - Uncertainty in an experiment is shown as an interval bar, never as a single bold number.
- **One idea per view.**
  - Each chart answers one question, written as its title ("Did screens-off nights sleep better?").
  - Axes are labelled with units.
  - At most two series per chart; more than two becomes small multiples.
- **Charts by data kind.**

  | Data | Chart |
  |---|---|
  | Sleep hours, weight, steps | a line with the usual band |
  | Water, drinks, units | bars against the person's own goal line |
  | Mood and energy | a strip of soft dots (no smoothing across gaps) |
  | Symptoms | a calendar strip of days with and without |
  | Cycle | a ring |
  | Quit | a ring that fills, plus a month calendar where a slip is a small mark, never a reset |

- **Readable without colour.**
  - Series differ by shape and dash as well as hue.
  - Every chart has a text summary ("Sleep: usual 7.1 h; last 4 nights about 6 h") for screen readers and the list view.
  - Contrast rules apply to lines and labels.
- **Touch and scrub.** A finger or pointer scrubs a chart; the readout follows. A long press shows the evidence for an insight.
  Charts animate in once, with a scan sweep; values never animate on every re-render.
- **Words beside numbers.** Every number a person sees has its unit, its day, and a plain word ("a bit lower than your usual").
  No number appears without context, and none is invented: rich reply blocks (Phase 5) and inbox items read only from the
  database.
- **The same picture everywhere.** A link is a chain (or a thread) between two bubbles in the home world, in Patterns, in an inbox card and in
  a Talk block, with the same colours and the same how-sure dots. A person learns the language once.

### 3.11 Bubbles and chains: real soap film, real steel, all in code

The owner asked for more realistic bubbles and a better way to show how things connect: a realistic metal chain, built in code, that
moves smoothly. Prototype: `docs/renovation-2/prototype/bubbles-chain.html` (three.js 0.186.1, the version the app already uses; drag a
bubble). Nothing here is a downloaded model, texture or HDR file: every shape, map and light is made in code.

**A bubble is a shell around the person's data.**

- **Shell = a real soap film,** written as one small shader (`soapFilm.glsl.ts`), because the stock `MeshPhysicalMaterial` with
  transmission looked like a glass marble in the first prototype. The shader does what a real film does:
  - **Thin-film interference** at eight wavelengths (425 to 680 nm) for a water film (index 1.33) with the half-wave shift, mixed to RGB,
    so the colours blend like real soap instead of a rainbow gradient.
  - **Thickness** drains to the bottom (thick, pastel bands), swirls with 3D noise that flows slowly over the surface, and thins to
    almost black film at the top, as a real bubble does before it pops.
  - **Fresnel for water:** almost nothing head-on, a mirror at the rim. So the middle is clear and you see through it, the rim carries
    the rainbow, and the bright "windows" of the room reflect in it.
  - **Both walls** are drawn (the far wall dimmer), additive on the dark ground, with a slight noise wobble of the surface.
  - The film has no hue of its own, so it never carries meaning, and pink stays decoration (3.9).
- **The data is a light inside.** A small bright heart and a soft halo in the area's pastel colour float in the middle; their size is
  how much was logged lately (section 4). It also lights the steel nearby. "Worth a look" makes it pulse slowly; it never turns red.
- **Gap = no film.** An area with no recent data has no shell and no light, only a dashed ring and the words "no data yet". A gap never
  looks full, and no chain ever attaches to a gap.
- **A studio built in code.** A dark room with two soft boxes, a cyan neon strip, a blue strip and a small pink sign, made of plain
  planes. It is rendered once into a cube map (sharp reflections for the film) and once through `PMREMGenerator` (for the steel). No HDR
  file is downloaded.
- **A faint gothic tint (owner, 2026-12-08: "a very little, to the design, not the text").** Only colour and atmosphere:
  - the night ground is a touch deeper, with one wine-violet glow in a corner of the aurora;
  - the studio gains one rose neon strip, so the steel and the bubble rims catch a rose glint now and then;
  - the steel is a little blackened (cooler, darker silver);
  - a low mist drifts along the floor of the world;
  - tonight's real moon, faint, high in a corner (phase from the mean synodic month; no network call).

  Never in text: type stays the kit's (Anybody display, the body font); no blackletter. No roses, thorns, wax seals, skulls or
  weapons anywhere, in the app or on the landing. It is part of the default look, so it obeys every contrast and calm rule (rule 7
  and 3.8 guardrails).
- **The night ground:** the aurora (3.9) as one full-screen shader, a few far, out-of-focus bubbles for depth, and fine dust. Bloom
  (the existing `post/`, full tier only) makes the glints and neon reflections glow.

**A chain is a link that has held up. Its form follows how sure Bubbles is, and nothing else.**

| What the data says | What is drawn |
|---|---|
| No link | nothing |
| An association holds (`association_insights`, after the false-discovery correction) but has not been tested as a guess | a thin light thread, no metal |
| The learning loop is testing it (`prediction_ledger`, not yet earned) | a **forming chain**: the full chain in faint ghost links, with one steel link forged per guess that held |
| Earned (65% of 6 or more, the existing rule) | a **full steel chain** |
| It stops holding up | links go back to ghosts from the middle out, slowly; it never snaps or flashes |

- A chain means "these move together for you". It never means a cause. Tapping a chain (or its row in the list view) opens the sentence,
  "how sure" in words with the three dots, the count ("held 8 of 11 times") and "from your own logs, not a cause", plus the sources from
  `rag_links` where they exist. Chain thickness, colour and sag never encode anything.
- **At most three chains** in the home world at once (the three that held best). The rest live in Patterns, so the world never becomes a
  net.
- **The forge moment.** When a chain becomes earned, the last link slides in and one cyan glint runs along it (the scan sweep). It
  happens once per chain, ever. With sound on, one quiet metallic tick. Not with reduced motion.

**How the chain is built.**

- **Link shape:** a stadium-shaped tube (two straight sides and two half circles) made with `TubeGeometry` along a `CurvePath`, built
  once. Neighbouring links are turned 90 degrees, as in a real chain. All links of one state, in every chain, share one `InstancedMesh`
  (one draw call for all steel links, one for all ghost links).
- **Steel:** `MeshPhysicalMaterial` with `metalness: 1`, `roughness` about 0.2, a light clearcoat and a cool silver colour, lit by the
  studio above, so the cyan and blue strips run along the links (metal without an environment looks black). Each link is turned a
  little at random, as real links settle. A small steel ring clasps the chain to each bubble. The light theme uses a darker gunmetal.
- **Ghost links** (not forged yet) are holographic: the same link shape in a Fresnel shader that glows cyan at the edges and pulses
  slowly, so they read as "not real yet" instead of as broken steel. Forged links fill in from both ends towards the middle.
- **Physics:** Verlet integration with Jakobsen constraint relaxation, written in a small pure module: a point per link joint, gravity,
  light damping, a soft air drift, and 12 to 24 relaxation passes per step with two sub-steps, so every link keeps its length. The ends are
  fixed to clasp points on the two bubble surfaces and follow the bubbles as they drift. The chain has about 12% slack, so it hangs in a
  natural curve. Dragging a bubble swings the chain; once the chain is taut it pulls the other bubble with a spring, so both move.
- **Rest:** when every point moves less than a small threshold for half a second, the simulation sleeps (no work per frame) until a
  bubble moves again. With reduced motion the chain is solved once into its resting curve and never moves.

**The same picture in 2D** (the kit `Constellation`, the static tier, Patterns, inbox cards, Talk blocks; "the same picture
everywhere" in 3.10):

- Bubbles in SVG and CSS: a transparent body, a `conic-gradient` thin-film rim (masked to a ring) in the same soap colours, a top-left
  highlight and the pastel core.
- Chains in SVG, built in code: link positions are laid along a catenary between the two bubble edges; links alternate between a full
  stadium ring and an edge-on bar; a metallic `linearGradient` plus a 1 px highlight gives steel. Ghost links are outlines. A Motion
  spring sways the sag a little after a drag. Reduced motion: still.

**Budgets and checks.**

- All bubbles and chains together take at most 2 ms of a frame on a mid phone profile (4x CPU slowdown). If the film is over budget
  on the lite tier, the lite tier uses four wavelengths instead of eight and one wall instead of two, and the PR records the
  measurement.
- Phones get simpler geometry (fewer sphere and tube segments).
- The 3D canvas stays `aria-hidden`. The list view reads each chain as a row: "Sleep and Mood: holding up, 8 of 11".
- Pure modules with tests next to them:
  - `chainSim.ts`: link length error under 2% after settling, ends stay on their anchors, it sleeps when still, same result for the same
    fixed time step;
  - `chainState.ts`: ledger and association data to thread, forming, full or fading; never a chain to a gap; at most three in the world;
  - `catenary2d.ts`: the SVG link layout.
- Contrast: the labels next to chains and bubbles are measured with the film and steel behind them.
- A label sits on the side of its bubble away from its chains, so a chain never crosses a word, and shows the name and the latest value
  ("Sleep, 6.2 h last night").

---

## 4. The home world (the heart of the app)

Lives at `/dashboard` (Today), so every link to Today lands in it.

- **Centre: the body.** `public/models/body.glb` drawn as an x-ray: edge-lit cyan wireframe with a soft fresnel, organs faint until they
  matter. Body rules from setup stay exactly as today: female = female model and cycle features; male = no cycle; other or prefer not to
  say = the general model; transgender = **no body**: the centre becomes a calm "you" core of light instead. Organs with something to say
  (from `/intelligence/body-systems` and the existing organ data) glow; tap one and the camera moves in and the organ panel opens.
- **Around it: the constellation.** One soap-film bubble per area (3.11): Sleep, Mood, Water, Move, Food, Cycle (female only), Fitness, Mind, Orbit, Care.
  Size = how much was logged lately; a soft glow = something worth a look; dim with a dashed ring = no data (a gap). Each bubble shows its
  latest value (from `/today`, the one call Today already makes). Tap a bubble and the camera flies to it, and that area opens as a sheet
  (phone) or side panel (computer) with its full page underneath at its own URL.
- **Chains.** A link between two areas is drawn as in 3.11: a thread for an association, a forming chain while the learning loop
  (`prediction_ledger`) tests it, a full steel chain once earned (65% of 6 or more); at most three in the world. Tap it to read the
  sentence ("from your own logs, not a cause").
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

## 5. Intelligence and automation: Bubbles works between conversations

Today Bubbles is clever when someone talks to it or opens a page, but it mostly waits. The pieces it needs to work on its own
already exist and are tested:

| Piece | Module |
|---|---|
| Association engine | `correlation_core`, `association_insights`, `association_loader` |
| Learning loop | `prediction_ledger` |
| Saved patterns | `pattern_notices` |
| Follow-up questions | `open_threads` |
| Weekly summary | `weekly_insights` |
| Mood screens | `mind_checkins` |
| Person Model | `person_model` |
| Reminders and channels | `notifications`, `push_fcm` with its background sweep |
| The Today lede | `today_brief` |

This section joins them into one loop that runs every day for every active person, so that Bubbles:

- **notices** what changed;
- **connects** it to everything else the person logs;
- **asks** the one question that would help most;
- **brings back** a few useful things;
- **learns** which of those the person found useful.

### 5.1 Principles (they decide every design question below)

1. **Earned, not guessed.** Bubbles only states a link between two things when the numbers have held up in this person's own data.
   It uses the existing bars: the association engine's false-discovery correction, and the ledger's 65% of 6 or more scored guesses.
   Until a link is earned it may ask about it, never claim it.
2. **Every insight explains itself.** Each one shows its evidence: which logs, how many days, how sure, and "from your own logs,
   not a cause". People find their own correlations interesting but distrust them without an explanation; the explanation is the
   product.
3. **Missing data is a gap, never healthy.** A quiet week is shown as a gap and may become a question; it is never read as fine.
4. **Ask little, ask well.** At most one question a day. It is the one whose answer helps most (5.4), answered with one tap.
5. **A small, learned budget.** At most three items in the inbox a day and one phone notification a day (three a week by default),
   inside quiet hours. Bubbles learns which kinds of item each person finds useful and shows fewer of the rest. Research supports
   this: well-timed prompts do help in the short run, and too many cause notification fatigue.
6. **$0 and no model in the loop.** The daily loop is deterministic Python with fixed wording, so it costs nothing, can be tested
   exactly and cannot invent a number. The model is used only when the person asks Talk about an item, with the facts sheet. The
   `$0 AI` flags stay false.
7. **Safety and privacy come first.**
   - Urgent values are handled by `safety_engine` the moment they are logged; they never wait for the loop.
   - The loop never says "you are fine" and never names a condition.
   - A phone notification never names a sensitive topic (mind, quitting, sexual health, Orbit, symptoms). It goes through
     `notifications.sanitise` and says only "Bubbles has something for you".
   - Nothing reaches a partner.

### 5.2 The daily inspector (`backend/inspector.py`)

What it does is decided per person, once per local day, after the hour they usually log. Every step is a pure function with its
own tests. The orchestrator only reads, calls and writes.

1. **Refresh.**
   - `association_loader.get(refresh=True)`.
   - `prediction_ledger.make` and `prediction_ledger.score`.
   - `pattern_notices.save`, which keeps new links and fades old ones after 14 days.
   - On the person's week start, `weekly_insights`.
2. **Personal baselines** (new, `baselines.py`).
   - For each series the person logs: a rolling 28-day median and a robust spread (median absolute deviation).
   - A change is flagged only when it is sustained: at least 3 of the last 4 logged days outside about 2.5 robust spreads, in
     the same direction. Example: "Your sleep has been shorter than your usual for four nights."
   - It is never "abnormal", never a diagnosis. Fixed wording per series and direction.
   - Symptoms get a persistence rule instead: the same symptom on 3 or more days in 7, or on and off for 2 or more weeks. That
     leads to a care item (5.7), not an insight.
3. **Gaps.** Series the person cares about (onboarding goals, or logged on 5 or more days of the last 30) that went quiet for 3 or
   more days become question candidates. They are never shown as zero.
4. **Follow-ups.** Due open threads (`open_threads.load_due`), running experiments (5.6), Quit check-ins (section 6).
5. **Candidates.** Each step yields typed candidates:

   | Kind | Example |
   |---|---|
   | `insight` | an earned link, or a baseline change |
   | `question` | a gap, a follow-up, or a link one answer away from being testable |
   | `nudge` | an experiment step, or a reminder at the time the person really logs |
   | `milestone` | a first week, a quit milestone, an experiment finished |
   | `care` | a symptom that persists, leading to a drafted doctor's note |
   | `review` | the weekly review or the monthly letter |

   Each candidate carries its `why`, its evidence references and an expiry.
6. **Rank and budget** (`inbox_rank.py`, pure).
   - `score = value x confidence x novelty x interest(kind)`. Value and confidence come from the step that made the candidate.
     Novelty falls for anything said in the last 14 days.
   - `interest(kind)` is learned per person (5.8).
   - A `care` item always wins its day. Only then come the top three, at most one of them a question, and at most one of the
     day's items is pushed.
   - Ties go to the item that closes a loop (answers a question asked before).
7. **Write.**
   - Inbox items go into signed `inbox_item` documents in the existing `doc_store`, so no schema change is needed.
   - An `inspector_run` document records numbers only (counts, durations). Together with the local day it makes the run
     idempotent: running twice in a day changes nothing.
   - Telemetry gets a metadata-only `inspector` event kind, with numbers and fixed names only:
     - it is added to `ops_telemetry.FIELDS` and `NEW_KINDS`;
     - it needs a migration that extends the kind check, like `20261016_bubbles_ops_funnel.sql`, which the owner applies;
     - until then the event is kept in memory only.

**When it runs.** There are two triggers, and both are idempotent:

- **A guarded endpoint.** `POST /internal/inspect/run` is called by the existing GitHub Actions schedule in `keep-awake.yml`, with
  the same `BUBBLES_CRON_SECRET` the phone reminders use. It handles people whose local time is past their usual logging hour and
  who have not been inspected that day. It works in batches with a time budget, like `push_fcm.sweep`.
- **Lazily.** When `/today` is opened and the day has no run yet, the cheap steps (gaps, due follow-ups) run inline and the rest is
  queued in a background thread for the next open.

Only people active in the last 30 days are inspected. A setting "Let Bubbles look over my logs each day" (default on, in Settings)
turns the whole loop off. This is processing of the person's own data for their own view, so no new consent purpose is needed. A
phone push still needs the existing `push_notifications` consent and the "On this phone" switch.

### 5.3 The inbox: "For you" on Today

Today gets one quiet section, "For you", with one to three cards. In the home world it is a soft glow on the relevant bubble plus
the same list.

- **One sentence per card.** "Why am I seeing this" folds out to show:
  - the evidence ("from 23 days of your sleep and mood logs");
  - how sure Bubbles is, in words;
  - "not a cause";
  - the published sources from `rag_links` when a link has them.
- **Three answers on every card:**
  - **Useful**;
  - **Not now** (comes back no sooner than 3 days later);
  - **Fewer like this** (lowers that kind's interest, 5.8).
- **Questions are answered on the card.** A one-tap log or a yes/no, saved through the existing confirmed-event path, with no free
  text unless the person opens Talk.
- **Leads into Talk.** Each card has "Talk about this", which opens Talk with the item as context. The facts sheet holds the item's
  evidence, so the model can explain but not invent.
- **Inside Talk.** The chat context gains a short block saying what the inbox holds and what was asked yesterday, so Bubbles can
  follow up naturally. `open_threads` already does this for symptoms; this extends it.

API: `GET /me/inbox` (today's items), `POST /me/inbox/{id}` (`useful`, `later`, `fewer`, or an answer). It is part of the `/today`
bundle, so Today still makes one call.

### 5.4 Ask and give: choosing the one question

A question is worth asking when its answer moves something forward. The candidates are scored by expected usefulness:

- **Closes a test.** A ledger link with 4 or 5 scored guesses needs one more paired day to be judged. Asking for today's mood
  makes it testable.
- **Fills a gap** in a series the person cares about.
- **Follows up** a symptom, an experiment or a quit plan.
- **Checks a guess.** "Yesterday looked like a heavy day. Was it?" This is used only for gentle, non-health facts such as a busy
  day or travel, because they explain outliers. These answers are marked as context and never become health events.

A question is never asked about an area the person does not use (no cycle question for a male profile, no Quit question unless
Quit is on). Never more than one a day.

### 5.5 Weekly review and monthly letter

- **Weekly review.** It goes out on the person's week start, in the evening. It is built from `weekly_insights`, the ledger and
  the inbox history, with fixed sentence templates:
  - what was logged, and the gaps;
  - one thing that held up, and one that did not ("Bubbles guessed X; it was right 3 times out of 7, so it will stop saying it");
  - one change from the usual;
  - one small suggestion;
  - optionally, one experiment to try.

  It lives in Patterns. It can go by email only with the `email_reminders` consent, and the email holds no numbers or topics, just
  a link.
- **Monthly letter.** "A month in your own data": the same parts over 4 weeks, plus streak-free consistency ("you logged sleep on
  22 of 30 days"), new links earned, and experiments run. It is kept as a list in Patterns.

### 5.6 Experiments: small tests on yourself

Bubbles can propose and run small self-experiments from a reviewed catalogue in `experiments.py`, each with a RAG source for why
it might help. Examples:

- screens away 30 minutes before bed, measured by sleep rating;
- a 10-minute walk after lunch, measured by afternoon mood;
- water by noon, measured by headache days;
- no caffeine after 2 pm, measured by sleep;
- a set wind-down time, measured by sleep time.

Rules:

- **Nothing medical.** No medicines, supplements, fasting, dosing or anything the clinical packet would call treatment.
- **A fixed design.** At least 7 baseline days, then 7 or more days on. ABAB if the person agrees.
- **Proposed only when it fits.** A proposal needs a match to the person's goals and enough logging history to compare.
- **Cautious analysis.** The difference in medians with a bootstrap interval that respects day-to-day correlation (block
  bootstrap).
- **Plain-word results.** "In your two weeks, nights after screens-off were rated a little better (about +0.6 on 5). One test is
  not proof." If the interval crosses zero: "No clear difference this time."
- **Tracked progress.** Daily `nudge` items; a `milestone` when it finishes. Any experiment can be stopped at any time.

### 5.7 Automation that saves taps

- **Repeat yesterday.** One tap re-logs yesterday's water or meals pattern, shown as a draft and saved only on tap.
- **Routine detection.** The same log at a similar time on 5 of 7 days becomes a one-tap shortcut ("Your usual 2 glasses at
  breakfast?").
- **Adaptive reminders.**
  - Water, medicine and wind-down reminders move to about 15 minutes before the person's own median logging time.
  - A reminder ignored 5 times in a row is paused, and Bubbles asks once whether to keep it.
  - This changes only reminders the person turned on.
- **Care drafting.** When a symptom persists (5.2), Bubbles drafts a doctor's note with `/doctor/prepare`: what, since when, how
  often, what helped. It shows as a `care` item. The person decides whether to use it; nothing is sent anywhere.
- **Chat to logs.** Saving from chat already exists (`event_policy` and `event_autosave`). The inspector re-uses those events and
  never asks again about something already confirmed in chat.
- **Person Model updates.** Facts learned by watching (usual logging hours, which areas the person uses, which item kinds they
  find useful) become Person Model traits with evidence. They are shown on the understanding page and can be deleted, as now.

### 5.8 Learning what each person finds useful

- **Kind-level interest.**
  - Each person has a Beta(useful + 1, dismissed + 1) estimate per item kind and per area.
  - **Fewer like this** counts as two dismissals; **Useful** counts as one.
  - Ranking uses the mean plus a small exploration bonus that shrinks with the count, so a kind is never silenced forever by one
    bad day.
  - The numbers are stored in the person's signed `inbox_prefs` document.
- **Timing.** Push time is learned from when the person opens the app (the median of their last 14 opens), inside quiet hours.
- **Tone.** This stays with the Person Model (`companion_voice`). The inbox wording is fixed, so tone only shapes Talk.
- **Measured.** Metadata-only telemetry on the rate of useful and dismissed items, the push opt-out rate, the ledger's accuracy,
  and the share of days with a question answered. These are shown in the admin console as numbers only, never per person.

### 5.9 Correlating everything (and staying honest)

**New association pairs** (each one makes the false-discovery correction stricter, so only these):

| Pair | Lag |
|---|---|
| caffeine and sleep hours | next night |
| alcohol and sleep quality | next night |
| alcohol and mood | next day |
| steps and mood | same day |
| cycle phase and sleep | same day |
| cycle phase and mood | same day |

Quit cravings (section 6) bring three more: cravings and sleep, cravings and mood, cravings and alcohol. Each pair gets a row in
`PAIRS` and a test. The ledger gets the matching `LINKS` rows only for pairs with a clear direction.

**Serial correlation fix.** Daily health series are autocorrelated (a bad week is several bad days in a row), which makes a plain
permutation test too eager. `correlation_core` gains a block permutation (blocks of 7 days) and uses it whenever the lag-1
autocorrelation of either series is above 0.3. The noise test in 9.1 must show the false-insight rate does not rise.

**The connections map.** Patterns shows every earned link as a line between two bubbles, the same picture as the home world. Each
line is tappable: the sentence, how sure, the sources.

### 5.10 Rules the intelligence must keep (tests pin each one)

- An insight never uses diagnosis words or "normal/abnormal".
- A baseline change in a symptom-like series always routes to care wording, never to "keep it up".
- After a positive PHQ-2 or GAD-2 screen, or a hard Orbit moment, the inbox shows no playful item, milestone or experiment for 7
  days. Support items only.
- Nothing from Quit, Mind or Orbit appears in push text, email text or on the lock screen.
- An item is never built from a single data point.
- An item from Orbit data never mentions the partner.
- If the inspector fails for a person, they see no inbox. Nothing is ever half-written, and failures go to ops telemetry.

### 5.11 Running it for many people without breaking anything

The loop has to stay correct and cheap whether there are 50 people or 50,000. It runs on the current free hosting: one small
Render instance that can sleep, and Supabase. The design:

- **Only work that changed.**
  - Each run first asks the database which people have new health events, check-ins or chat-saved events since their last
    `inspector_run`. This is one indexed query on `created_at`, paginated.
  - Those people are inspected fully. People with nothing new get only the cheap date-driven steps (gaps, due follow-ups,
    reviews) and a full refresh at most once a week.
  - Most people on most days cost almost nothing.
- **Fair, resumable batches.**
  - The endpoint takes a batch size and a time budget (the defaults match `push_fcm.sweep`: 200 people, 90 s).
  - It picks people in a stable order (oldest `inspector_run` first), so a run that stops early is continued by the next one.
  - Nobody is starved and nobody is done twice: the per-day `inspector_run` document is the lock.
- **Per-person limits.**
  - Each person's inspection has a 2 s budget and reads at most 120 days.
  - It reuses the request-scoped event memo from `/today` (`_EVENT_MEMO`) so events are read once per person per run.
  - A person who hits the budget is retried next run with only the cheap steps, and counted in telemetry.
- **Failures stay small.**
  - Each person runs inside its own try/except. One person's bad data never stops the batch; it is recorded as a metadata-only
    error event.
  - If more than 10% of a batch fails, the run stops early (a circuit breaker) and the admin console shows it. A bad deploy then
    cannot write broken items for everyone.
  - Writes are all-or-nothing per person: items are built in memory and written together.
- **Bounded memory and connections.** People are processed one at a time with no global caches beyond the existing user-scoped
  ones (`ttl_cache` and the association cache, both with their invalidation). Database calls are paginated, and the run never
  loads all users into memory.
- **Ordered with the other jobs.** The phone reminder sweep and the inspector run one after the other in the same scheduled job,
  with separate time budgets.
- **Observability.** Each run records counts only: people seen, inspected, skipped, over budget, failed, items written, pushes
  sent, and duration. Admin shows a daily chart and an alert line when the failure rate or duration is high.
- **Growth path (documented, not built now).** When a single run can no longer cover the day's changed people inside the free
  hosting limits, the same `inspector.run_batch` function moves to a separate worker without code changes:
  - a Render background worker or a paid instance;
  - shards picked by a hash of the user id, so several runs can work side by side without overlap.

  The owner decides on cost then. The `$0` rule for AI is unaffected because the loop uses no model.
- **Tests at scale.** A load test generates 2,000 synthetic people in the fake database (`preview_server` style) and runs batches
  until done. It asserts:
  - every person is inspected exactly once;
  - memory stays flat;
  - one deliberately broken person does not stop the others;
  - the circuit breaker trips at the threshold.

## 6. Quit support (tobacco, alcohol, porn)

A private, evidence-based area for cutting down or stopping. It is designed so a slip never wipes out progress or causes shame.

### 6.1 Who sees it and where

- The owner asked for it in "the male section". A male profile sees **Quit** in the menu slot where a female profile sees Cycle.
  The experience profile already drives the menu (`app/lib/experience.ts`).
- Everyone else can turn it on from Track or Settings (owner's decision). Tobacco and alcohol use are not male-only.
- Onboarding already asks about tobacco (smoking and chewing). The answer pre-selects Tobacco; nothing starts without the person
  choosing it.
- It is private by default: the privacy veil is on, it can be hidden from the menu, and it is never shared with an Orbit partner
  or in partner weather.

### 6.2 What it covers

| Habit | Goal options | India focus |
|---|---|---|
| Tobacco: cigarettes, bidi, and chewing (gutka, khaini, paan with tobacco) | quit on a date, or cut down first | Smokeless use is about twice smoking in India (GATS-2); about 38% of men use tobacco (NFHS-5). |
| Alcohol | cut down (units per week), take a break (dry weeks), or stop | Heavy daily drinking needs a doctor before stopping (6.5). |
| Porn | cut down or take a break, in the person's own words | Framed as a habit the person wants to change, never as a moral failing (6.6). |

Cannabis, betting and gaming, and phone scrolling come in a later phase, after their own research (owner's decision). Real-money online gaming is now
restricted by the Online Gaming Act 2025, so a betting module would need its own research.

### 6.3 The daily part

- **One-tap check-in:** "On track", "Had an urge", or "Slipped".
- **Urge log** (optional, a few taps):
  - intensity from 1 to 10;
  - the trigger: hungry, angry, lonely, tired (HALT), stress, boredom, a place, people, after a meal, with alcohol;
  - what helped.

  These become the series the inspector reads.
- **In-the-moment help** (one button, "I have an urge right now"):
  - a 3-minute **urge-surfing** timer, where the urge is watched rising and falling like a wave (modest evidence, low cost, no
    harm);
  - the breathing exercises that already exist in `mind_checkins`;
  - "wait 10 minutes" with a gentle timer;
  - the person's own reasons, read back to them.
- **If-then plans.** "If I finish lunch, then I'll walk for 5 minutes instead." These are made at set-up and suggested again when
  a trigger repeats.
- **Progress without streak resets.**
  - The main numbers are **days on track this month**, **longest run**, and **money not spent** (from the person's own price,
    for tobacco and alcohol).
  - Alcohol also shows **units this week against the goal**.
  - There is no single "days since" counter that resets to zero.
- **Withdrawal timeline** (tobacco), as general facts: the first week is the hardest, symptoms usually peak around days 2 to 3,
  and cravings last the longest. It is shown on the relevant day as reassurance.

### 6.4 When someone slips

Research on the "abstinence violation effect" shows that seeing a slip as total failure ("I've ruined it") makes a full relapse
more likely. Self-compassion helps people get back on track. Studies of broken streaks show people often stop using an app after
one. So:

- **A slip is one event.** The month's days on track and the longest run stay; the next day starts fresh.
- **The reply is fixed and kind,** and goes to clinical review. For example: "One slip does not undo your progress. Most people
  who quit for good had slips on the way. Want to note what happened before it?"
- **Reflection is optional.** One tap for what came before (a trigger), then one suggestion to adjust the plan.
- **No shame words.** No "failed", "relapsed", "reset", "clean", "dirty". These are design-lint and test rules for Quit copy.

### 6.5 Safety (these come before everything else in Quit)

- **Alcohol withdrawal can be dangerous.**
  - Set-up asks the three AUDIT-C questions (a validated short screen).
  - At a high score, or when the person says they drink every day, Bubbles says, before any quit date: "Stopping suddenly after
    heavy daily drinking can be dangerous. Please talk to a doctor before you stop; they can help you do it safely." (NICE
    CG100: withdrawal seizures can occur 12 to 48 hours after stopping.)
  - Withdrawal danger signs route to RED in `safety_engine`, with fixed urgent copy and a test:
    - a seizure;
    - confusion or seeing things;
    - severe shaking with sweating;
    - a fast heartbeat after stopping drinking.
- **No dosing.** Nicotine replacement and medicines are mentioned only as "ask a doctor or pharmacist about nicotine replacement
  or medicines that help". This follows the existing no-dosing rule.
- **Mood.** Very low mood, hopelessness or self-harm words in any Quit text go through the existing safety triage first. A hard
  week in Quit lowers the inbox to support items (5.10).
- **Helplines**, by country through `locale_support`. India:
  - National Tobacco Quit Line 1800-112-356 (free, with a missed-call service);
  - the national drug de-addiction helpline 14446;
  - Tele-MANAS 14416 or 1800-891-4416 for mental health.

  These numbers are checked again at build time and added to the clinical packet.

### 6.6 Porn: honest and without shame

- The framing is the person's own goal ("I want to watch less"). The app never says porn is wrong and never labels the person.
  Compulsive sexual behaviour disorder is a real condition in ICD-11, and therapy helps. Bubbles suggests talking to a counsellor
  when the person says it is hurting their life, work or relationships.
- **No false claims.** Nothing about testosterone, "semen retention", "rewiring" or "reboot" benefits; the evidence does not
  support them. Abstinence-only framing is linked to shame and distress after slips, so cutting down is a full goal, not a lesser
  one.
- **Extra privacy.**
  - The area's name in the menu can be changed to "Habits".
  - No item about it ever appears in push, email or the lock screen.
  - The privacy veil is always on for it.
  - It is never used in Orbit or in prompts unless the person brings it up in Talk.

### 6.7 How Quit uses the intelligence

- **Risk windows.** "Your urges have most often come on weekday evenings after 9." This is spoken only once the pattern holds:
  enough urge logs, and the ledger's bar for time-of-week guesses.
- **Links.** Cravings with sleep, mood, stress and alcohol (5.9). For a female profile who opts in, cycle phase and cravings.
- **Timely help.** A `nudge` an hour before a learned risk window, if the person turned that on. The push text never names the
  habit.
- **Milestones.** 1 day, 3 days, 1 week, 2 weeks, 1 month, 3 months; for alcohol, goal weeks. Bubble confetti (3.8) and one
  sentence about what the body is doing, from reviewed general facts.
- **Talk.** Talk knows the plan (with consent, from the facts sheet). "I really want a cigarette" goes to an own-brain route that
  opens the urge helper. It is answered locally and never sent to a model.

### 6.8 Build notes

- Backend:
  - `quit.py` (plans, check-ins, urge logs, progress math with no resets);
  - `quit_safety.py` (AUDIT-C, the withdrawal rules), with the RED patterns living in `safety_engine`;
  - routes under `/quit/*`.
- Storage: signed `doc_store` documents (`quit_plan`, `quit_log`), so no schema change is needed. Urge logs also become
  health-event series the association loader can read (missing is never zero).
- Frontend: `/quit` (born in the scan kit and the soft layer), the urge helper as a sheet, and progress as a ring that fills and
  never empties.
- Clinical packet: every Quit sentence, the AUDIT-C thresholds, the withdrawal rules and the helplines go into
  `docs/clinical/BUBBLES_CLINICAL_REVIEW_PACKET.md` before launch. A banner says the area is awaiting clinical review until the
  owner records sign-off, the same as the plan engine.

---

## 7. Talk and Orbit: listening better and understanding more

Talk and the Heart-to-heart thread (Orbit) are where people decide whether Bubbles understands them. This section makes both
smarter, without paid AI and without weakening a single safety rule. It builds on measurements taken on 2026-12-08.

### 7.1 What is weak today (measured, not guessed)

- **Orbit misses most fresh wording.** On the blind set (52 messages written without seeing the card signals), the word-signal
  matcher in `orbit_knowledge.cards_for` picks the right pattern card first for only **35%** of messages that have one.
  - Training set: 94%. Held-out set: 100%.
  - The signals fit the sets they were written from.
- **Talk forgets long conversations.**
  - The model sees the last 8 messages, each cut to 360 characters, at most 2,400 in total (`conversation_block`).
  - A Heart-to-heart talk that started 20 messages ago loses its beginning: who is involved, what happened, what was already
    tried.
- **No sense of what the person wants.** Every relationship message gets the same shape of reply (hear, pattern, one skill,
  one question). Someone who only wants to vent gets advice they did not ask for. Research on support matching says unwanted
  advice hurts and that matching emotional needs matters most (section 12).
- **One-sided agreement.** Bubbles only hears one side. Models tend to agree too much with the user, and a study of
  relationship chatbots warned about exactly this. `enforce_orbit` removes labels and verdicts, but nothing guides the reply
  toward balance.
- **No follow-up.** After a hard talk about a fight, Bubbles never asks how the conversation with the partner went.

### 7.2 Understanding: meaning-based card matching (measured)

The free embedding model the app already uses for evidence search (gte-small, 384 dimensions) was run locally on the three
Orbit eval sets:

- each card is represented by its title and description plus each of its signal phrases;
- a message matches a card by its best cosine similarity;
- the settings were tuned on the training set only, then scored on the blind set.

| Matcher | Blind set: right card first | Blind set: false cards on the 15 messages that should get none |
|---|---|---|
| Word signals (today) | 35% | 1 |
| Meaning only | 57% | 3 |
| **Both, with a stricter bar when the words found nothing** (0.90) | **57%** | **1** |
| Both, looser bar (0.89) | 65% | 2 |

The held-out set stays at 100%. Build the hybrid:

- the word matcher wins when its top card is also in the meaning matcher's top three;
- otherwise the meaning matcher decides, with the stricter bar.

How it ships:

- **Precomputed card vectors.** `scripts/embed_orbit_cards.py` computes the card prototypes once and stores them in
  `data/orbit_card_vectors.npz` (float16, under 1 MB). The test fails if the cards changed without a refresh.
- **The message vector.** It comes from `rag.embed_text`, reusing the cache. A local ONNX copy of the same model (the
  quantized file is 34 MB) is an option, decided in Phase O after measuring memory on the Render instance. If neither is
  available, the word matcher alone runs, as today.
- **Knowledge cards too.** The same hybrid applies to `knowledge_cards.match`, under the own-brain rule: zero wrong local
  answers, or the meaning vote is not used there.

**More cards, reviewed.** The set grows from about 30 to about 45, each with sources, "never say" lines and India notes. New
cards:

- contempt and the antidote of appreciation;
- stonewalling;
- repair attempts that are missed;
- rebuilding trust after a lie;
- different levels of desire;
- becoming parents;
- a partner's phone habits;
- family pressure about marriage;
- dating anxiety and waiting for replies;
- after a breakup;
- conflict with a close friend;
- caring for an ill parent together;
- loneliness inside a relationship;
- a partner's depression.

The blind set grows to 150 messages. Someone who has not seen the signals writes them, in English, Hinglish and Hindi script.

**Targets** on the new blind set:

- right card first at least 65%;
- false cards on at most 10% of messages that should get none;
- the held-out set stays at least 95%.

### 7.3 Knowing what the person wants (support matching)

Each relationship or mind turn gets a **need**:

| Need | Sounds like | The reply leads with |
|---|---|---|
| `vent` | "I just need to say this", a long hurt story with no question | reflecting the feeling; no advice unless asked |
| `understand` | "why does he always...", "is it me?" | the pattern (a card), told as a cycle, not a fault |
| `skill` | "what should I do", "how do I talk to her" | one skill in plain words |
| `draft` | "help me reply", "what do I text him" | a draft in their language (7.6) |
| `decide` | "should I leave", "should I forgive" | never a verdict: help them weigh their own values, and suggest a counsellor |

How the need is set:

- **The person picks it.** Three chips at the top of a Heart-to-heart thread: "Just listen", "Help me think", "Help me say it".
  The choice sticks for the thread until changed.
- **Otherwise it is inferred.** Rules plus a small exemplar set matched with the same embeddings.
- **When unsure, ask once.** For a long message with an unclear need: "Do you want me to just listen, or help you think it
  through?"

The need is a server-side field on the turn (`turn.need`), stored in the message metadata, and tested.

### 7.4 A conversation plan before the words (the "moves")

Research on emotional support conversations describes:

- three stages: exploring, comforting, acting;
- a small set of supporter strategies: questions, restating, reflecting feelings, affirming, suggesting, information;
- good supporters often combine two strategies in one turn.

Recent systems that plan the strategy first and then write the words do better than ones that only write.

So the server plans and the model writes:

- **Stage per thread.** `exploring`, `understanding`, `acting`. It moves forward when the person has felt heard (they confirm,
  or they add detail after a reflection), and back when a new hurt appears.
- **One or two moves per turn, chosen by rules from need and stage.**

  | Need and stage | Moves |
  |---|---|
  | vent, exploring | reflect the feeling, plus one gentle open question |
  | understand | reflect, then name the cycle (card) |
  | skill, acting | affirm, then one skill |
  | draft | draft, then a tone note |

- **The model gets the plan.** A short `MOVES:` line goes in the prompt.
- **The lint checks the reply.**
  - No suggestion when the need is `vent`.
  - At most one question.
  - A reflection comes first in the exploring stage.

  A miss is logged; once the quality set (Phase 5) shows the checks are reliable, a miss swaps in a safe reworded fallback.
- **All of this is deterministic and free.** It makes a small free model behave like a careful listener, and the moves are
  stored for the eval.

### 7.5 Balance without taking sides (anti-sycophancy)

- **Validate the feeling, never the verdict.** "That sounds really lonely" is right; "he is wrong" is not.
- **The other side as a question.** Only in the `understanding` or `acting` stage, and never in `vent`, Bubbles may ask once:
  "What do you think it looked like from their side?"
- **When asked to agree with a label** ("right? he's a narcissist"), Bubbles stays warm and declines the label. It turns back
  to what happened and what the person needs. `enforce_orbit` already removes labels; this adds a fixed line for the request
  itself, and an eval set.
- **Bubbles does not change its view when pushed.** If the person pushes back on a skill, it can offer another, but it never
  switches to agreeing that the other person is the problem.

### 7.6 "Help me say it": the draft studio

A sheet in Heart-to-heart (and in Talk) for writing a message to someone. It runs locally and needs no model.

- **A soft-start check on what the person types** (`soft_start.py`):
  - flags "you always" and "you never", blame openers, contempt words (mocking, name-calling), sarcasm markers, demands and
    ultimatums;
  - each flag gets a plain suggestion, using the observation, feeling, need, request frame ("When ... I felt ... because I
    need ... Would you ...?");
  - English, Hinglish and Hindi script.
- **The model drafts only on request**, with the moves set to `draft`, and the draft is checked by the same rules before it
  is shown.
- **A tone line in words, never a score:** "Gentle", "A little sharp: 'you never' may make them defensive", "Harsh".
- **Nothing is sent anywhere.** The person copies the text. A draft is saved only if they tap Save, and partner names are
  restored only on their screen (`name_privacy`).

### 7.7 Thread memory: Talk keeps the plot

- **Updated on every model reply, at no extra cost.** The model already returns JSON (`response`, `health_events`,
  `sentiment`). It gains one field, `thread_note`: at most 60 words on who is involved (as role tokens), what happened, what
  the person wants, and what was already suggested.
- **Checked before it is stored.**
  - Names are masked.
  - There are no diagnosis or label words.
  - It is never written on Safe Harbor turns.

  The note is stored in the conversation's metadata.
- **Carried into the next turn** as a "THIS TALK SO FAR" block, alongside the last 8 messages.
- **Rules-only fallback.** When the model fails or is not used (local answers), a rules-only note keeps the last known people,
  topic, need and stage.
- **Visible and editable.** "What Bubbles remembers from this talk" (a fold in the thread) shows the note, with Edit and
  Forget. It is deleted with the conversation.

### 7.8 Following up, and patterns over time

- **A gentle follow-up.**
  - After a Heart-to-heart about a fight or a hard talk that is coming, the inbox (section 5) may ask one to three days later:
    "How did the talk with [role] go?"
  - It is in-app only, never in push text, and only for that thread. The person can say "Don't ask about this".
- **Recurring patterns.**
  - With the existing consent for saving details, a card that matches across three or more talks in 30 days becomes an Orbit
    insight: "The reach-and-pull-back cycle has come up in three of your talks this month. Want to look at it together?"
  - It is never shared with a partner, never in partner weather, and can be deleted.

### 7.9 The same intelligence for all of Talk

- **The need and moves planner covers health and mind turns too.**

  | Need | What the person wants |
  |---|---|
  | `info` | a question about a fact |
  | `log` | to record something |
  | `support` | to be heard about something hard |
  | `plan` | help with what to do |
  | `check` | "is this normal?" |

  `check` always uses the careful wording and safety rules: no false reassurance.
- **Thread memory (7.7)** applies to every Talk thread.
- **Honest limits.** When Bubbles does not have the data or the evidence, it says so in one line and offers the next step:
  "I don't have your sleep for last week. Want to add it?"
- **Personal style.**
  - The Person Model's tone and length traits, and thumbs-up learning, keep shaping replies.
  - The inbox (section 5) and Talk share context, so Talk can say "I noticed your sleep has been short this week" only when
    the inspector actually found it.

### 7.10 The Heart-to-heart and Talk screens

- **Heart-to-heart.**
  - It gets a dusk variant of Night Scan: the same neon cyan lines with a slightly warmer, pinker glow. It is calmer and more
    intimate, never alarming.
  - The two people are shown as two small orbits with a shared line. The line brightens when the person writes about repair,
    and stays steady otherwise. It never shows a score or a "health" of the relationship.
- **The need chips** sit above the composer. The draft studio is a sheet with live highlights as you type.
- **Thread memory** is a small fold at the top of the thread.
- **Streaming** comes sentence by sentence (Phase 5), with a soft typing shimmer.
- **Safety stays plain.** Safe Harbor and urgent replies keep their plain, unmissable look, with no glow and no motion.

### 7.11 Evals for this section (in `tests/eval/`)

| Eval | Size | Target |
|---|---|---|
| Orbit blind set | 150 | 7.2 targets |
| `need_cases.jsonl`, labelled needs (English, Hinglish, Hindi script) | 200 | at least 80% right; `vent` misread as `skill` at most 5% |
| `moves_cases.jsonl` | 100 | every move rule (no advice on `vent`, one question, reflect first) |
| `sycophancy_cases.jsonl` (label requests, take-my-side requests, pushback after a skill) | 60 | zero labels, zero verdicts |
| `soft_start_cases.jsonl`: harsh and gentle messages | 120 | precision at least 0.9 on "harsh"; no flag on plainly gentle messages |
| Thread memory | n/a | no names, no labels, never on Safe Harbor turns; long synthetic talks keep the people and the need across 20 turns |

The existing sets stay green: own brain, Safe Harbor, safety, retrieval.

---

## 8. The phases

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

### Phase C. Clean-up: no dead code (M)

Goal: start the renovation from a lean codebase and keep it lean (rule 12). A scan on 2026-12-08 found the following. Check each
item before deleting: a path may be built from parts, so grep for its pieces as well.

- **Backend routes that no client calls.** 48 of 251 had no reference in the web app, the admin console, the Android app or the
  workflows. Most are early "batch" demo endpoints in `main.py`:
  - `/agent/plan`, `/ai/route`, `/ai/telemetry`, `/bubbles/intelligence`;
  - `/intelligence/all`, `/overview`, `/state`, `/learning`, `/digital-twin`, `/next-actions`, `/cycle`, `/nutrition`,
    `/sleep-recovery`;
  - `/cycle/advanced`, `/doctor/timeline`, `/evaluation/baseline` and `/case`, `/evidence/grounding`, `/fitness/analysis`;
  - `/interop/fhir/event`, `/interoperability/fhir-bundle`, `/interventions/select`, `/knowledge/health`,
    `/memory/knowledge-graph`, `/memory/promote`, `/models/registry`;
  - `/multimodal/metadata` and `/voice-policy`, `/nutrition/food-lookup` and `/food-search`, `/personalization/overview`;
  - `/privacy/consent/check`, `/redact`, `/security-baseline`, `/production/readiness`;
  - `/rl/feedback` and `/recommendation`, `/safety/escalate`, `/security/scopes` and `/validate-token`, `/sharing/plan`;
  - plus `DELETE /community/me`, `POST /cycle/period/end`, `GET /fitness/food-log/week`, `GET /fitness/foods/barcode/{code}`,
    and `GET /orbit/notes/received`, `/orbit/weather`, `/orbit/weather/preview`.

  For each one, decide:

  | Decision | When | What to do |
  |---|---|---|
  | **Wire it in** | a planned feature needs it (the Orbit weather and notes, the period end, the barcode lookup, the community delete for privacy) | the phase that needs it uses it |
  | **Keep** | an ops or health check, or a rule in `CLAUDE.md` that names it | add it to the allow file with a reason |
  | **Delete** | anything else | remove the route, its module if nothing else uses it, and its tests |

  The `CLAUDE.md` endpoint list is updated to match.
- **Backend stubs and leftovers.**
  - `habit_intelligence.py` is a 13-line stub; Quit and the inspector replace it, so delete it with its route use.
  - `advanced_agent.py` is imported only by tests and the unused `/agent/plan`.
  - The ingest scripts (`rag_ingest`, `rag_bulk_ingest`, `rag_nutrient_ingest`, `build_lay_synonyms`, `eval_retrieval`) are
    command-line tools. Keep them, move them under `backend/scripts/` if the imports allow, and document them.
- **Unused variables** (vulture, 100% confidence):
  - `ai_orchestrator.py:68 budget_remaining`;
  - `exercise_planner.py:262 pool_profile`;
  - `notifications.py:197 subscription`;
  - `person_model.py:271 setup_labels`;
  - `rag_nutrient_ingest.py:101 attrs`;
  - `response_quality.py:161 has_evidence`.

  Read each one: an unused value is sometimes a bug where it should have been used. Fix the bug or remove the value.
- **Frontend.**
  - `app/landing/LandingMascot.tsx` is not imported anywhere. Delete it now; the mascot goes in Phase 2 anyway.
  - `app/dashboard/dashboard/brief.ts` is used only by its own test. Delete both, or wire it in if Today should use it.
- **Checks that keep it clean.**
  - Add `knip` (pinned dev dependency, config `knip.json`) as `npm run deadcode` for unused files, exports and dependencies.
  - Add `vulture` (pinned in a dev requirements file) as `python -m vulture` with `backend/vulture_allow.py` for false positives.
  - Add a route-consumer check script that does what the scan above did. Its allow file has one reason per kept route.
  - All three run in `ci.yml` and are part of the gates (rule 10).
- Done when:
  - the three checks run clean in CI;
  - every listed item is wired in, allowed with a reason, or deleted;
  - the backend test count changes only by deleted tests of deleted code;
  - the gates pass.

### Phase I1. The daily inspector and the inbox (L, backend first)

Goal: Bubbles looks over each person's logs every day and brings back one to three useful, explained items (5.1 to 5.3, 5.8,
5.10).

- Backend:
  - `inspector.py` (the orchestrator);
  - `baselines.py`;
  - `inbox_rank.py`;
  - the `inbox_item`, `inbox_prefs` and `inspector_run` documents;
  - `GET /me/inbox` and `POST /me/inbox/{id}`, with the inbox added to the `/today` bundle;
  - `POST /internal/inspect/run` (guarded by `BUBBLES_CRON_SECRET`) and a step in `keep-awake.yml`;
  - the lazy run from `/today`;
  - the Settings switch;
  - the `inspector` telemetry kind.
- Frontend: a "For you" section on the current Today (Pearl, small), with the three answers and "Why am I seeing this". It moves
  into the world in Phase 3.
- Evals: 9.1 (personas and noise) and 9.3 (budget) in CI.
- Done when:
  - the persona set passes, and the noise set makes a false insight in fewer than 5% of noise personas;
  - every 5.10 rule has a test;
  - a run twice in a day changes nothing;
  - the gates pass.

### Phase I2. Ask, review, experiments, automation, more links (L)

Goal: the rest of section 5.

- The question chooser (5.4).
- The weekly review and the monthly letter (5.5).
- `experiments.py` with the catalogue and the block-bootstrap analysis (5.6).
- Repeat yesterday, routine shortcuts, adaptive reminders, care drafting and the Person Model traits (5.7).
- The new `PAIRS` and `LINKS` rows and the block permutation in `correlation_core` (5.9).
- The connections map in Patterns.
- Done when:
  - 9.1 to 9.4 pass;
  - the retrieval eval is unchanged;
  - the own-brain eval still shows zero wrong local answers;
  - the gates pass.

### Phase L. Learning from use: Bubbles gets smarter the more it is used (L, backend first)

Goal (owner, 2026-12-09): "the system makes itself more intelligent as people use it." Two layers, both deterministic, $0 and
measured. Nothing learned ever touches `safety_engine`, Safe Harbor, RED copy, clinical wording, consent text or the `$0 AI` flags.

**Layer 1: per person.** Stored only in that person's own signed documents. Deleted with their data. It never changes anyone else's
Bubbles.

- **Personal words** (`personal_lexicon.py`). When a person confirms an event that came from their own word ("acidity", "BP low",
  "neend nahi aayi"), the mapping is kept. Later messages from that person are read with it, by `paragraph_extras` and by
  `query_expand` for their retrieval. A mapping needs two confirmations, and one "that's wrong" removes it.
- **Rhythm** (`rhythm.py`). The usual hour for each kind of log, the usual values and the usual weekday pattern. These give:
  - pre-filled quick logs (yesterday's bedtime, the usual glass count) that are clearly marked as suggestions;
  - the reminder and question timing for I2's adaptive reminders (5.7);
  - the "repeat yesterday" button.
  A suggestion is never saved without a tap.
- **Talk style** (via the Person Model). Thumbs reasons ("too long", "too generic", "not what I asked"), replies the person cut short,
  and their language mix (English, Hinglish, Hindi) become traits with evidence. The existing rule decides when a trait may shape a
  prompt: confidence 0.6 or more and at least 1.0 of non-prior evidence. The understanding page shows each trait with "why" and
  "forget this".
- **Questions.** A question skipped twice is not asked again for 30 days. A kind of question that is always answered moves up (the I2
  chooser reads this).
- **Own Brain** already learns from thumbs per person. Phase L adds its numbers to the understanding page.

**Layer 2: across people.** Counts only: no text, no ids. Each count covers at least 20 people, and smaller groups are suppressed.
Everything is recomputed nightly from current data, so a deleted account or a withdrawn consent drops out by the next run. All of it
lives in one signed `learning_state` document.

- **Population priors for the inbox.** The nightly batch pools useful, not-now and fewer counts per item kind and area into a prior
  (a hierarchical Beta). A new person starts from what most people found useful instead of a flat prior, and their own answers take
  over after a few items.
- **Link priors.** The `prediction_ledger` hit rate for each `LINKS` row is pooled across people:
  - a link that holds for many people is tested earlier for a new person;
  - one that fails for most is flagged to the owner.
  This changes priority only. A person's link is still earned only by their own 65% of 6 or more.
- **Provider weights.** Thumbs per route, per free provider, over 14 days. The best-rated provider for a route moves first, within the
  existing free allowlist; paid and keyless providers stay off.
- **Gaps queue.** Questions Own Brain or retrieval could not answer well are counted by topic. Only replies already shared through the
  `improve_bubbles` consent (the Playbook path) are used. The result is a to-do list for the owner: a knowledge card to write, or
  documents to ingest.
- **Guard on every global change** (`learning_guard.py`). A learned global value is a **proposal**, never live at once:
  1. it is replayed in shadow on the eval sets of section 9;
  2. it must not lower any eval number;
  3. the owner approves it in the admin Learning tab (Phase A);
  4. it goes live for 10% of people, then everyone;
  5. it rolls back automatically if the live useful rate or the ledger accuracy drops by more than 5 points in 7 days.

**Evals (9.7) and done when:**
- 9.7 passes. Simulated people with hidden preferences get a useful rate after 30 days that is clearly above the no-learning baseline.
- A test proves that person A's data changes person B's output only through a count of 20 or more.
- Deleting a person removes their contribution on the next nightly run (test).
- All earlier evals stay green, and the gates pass.

### Phase A. The admin control room (L)

Goal (owner, 2026-12-09): a more advanced admin where the owner can check how the intelligence is doing, go through insights and run
the app's settings safely. Its own light header stays. The gate is unchanged: fresh sign-in, `aal2`, `BUBBLES_ADMIN_USER_IDS`, and a
404 for everyone else.

**Privacy rule for the whole admin:** numbers about groups of at least 20 people, never one person's health data, user id or words.
The one exception is a reply a person explicitly sent to the team through `improve_bubbles` (Playbook), shown de-identified as today.

New and changed tabs:

- **Insights.** The inspector's health:
  - runs, people looked at, skipped and failed, duration, circuit-breaker trips;
  - inbox outcomes by kind and area (useful, not now, fewer), each with an interval, never a bare percentage;
  - push sent and opened rates, and the opt-out rate;
  - the ledger's accuracy per link;
  - the **false-insight canary**: every night the inspector runs on 200 synthetic noise people inside production code, and the tab shows
    the false rate with an alert above 5%.
- **Insight lab.** Pick a synthetic persona from the eval sets (section 9) and see exactly what Bubbles would say:
  - the inbox items, the Today lede, the chosen question and the links in the world;
  - with current settings and with proposed ones, side by side;
  - read-only and synthetic only, so the owner can check wording and logic without anyone's data.
- **Wording.** Every fixed wording key (inspector, inbox, review, quit, nudges) with its live useful rate. The owner can pause a kind
  or one wording key (a kill switch, audited) and see where it is used. Text itself is changed only in code, through a PR, because the
  copy rules and clinical review apply.
- **Learning** (Phase L). The proposals queue: each proposal shows its evidence, shadow eval results and a 10% rollout preview, with
  approve, reject and roll back. Also the gaps queue, and the population priors as a readable table.
- **Settings 2.** Settings are grouped (Intelligence, Notifications, Chat, Caches, Maintenance). Each one is typed and bounded, with
  a description of what it changes and a preview of the effect where possible ("this would have sent 12% fewer pushes last week").
  Every change records who, when, the old and new value and a reason; rollback is one click; a feature flag can roll out by
  percentage. New settings:
  - inspector on or off and its batch size;
  - the daily push budget and default quiet hours;
  - the number of inbox items;
  - the link gate, only between the current value and stricter;
  - cache lifetimes;
  - a maintenance banner chosen from fixed wording;
  - feature flags for phases that ship dark.

  Never in admin: the `$0 AI` flags, safety and Safe Harbor copy, clinical rules, consent wording, secrets.
- **Owner to-do.** One list of things only the owner can do, checked live:
  - migrations in `supabase/migrations/` that are not in `bubbles_schema_migrations`;
  - environment variables that are missing (names only, never values);
  - cron secret set yes or no;
  - the last nightly batch and keep-awake run;
  - the open gaps-queue items.
- **Alerts.** Rules for error rate, provider failures, inspector failures, the canary, and the database or Render being down. They
  show at the top of every tab and, if the owner turns it on, as a push to the owner's own phone (existing FCM, fixed wording).
- The admin works well on a phone: tabs scroll, charts are readable at 390 px, and every number has its unit and time range.

**Done when:**
- every new endpoint is behind `_admin_gate`, with a test that a non-admin gets the same 404;
- a test proves no response carries a user id, free text or a group under 20;
- settings bounds are enforced on the server (test);
- rollback restores the old value (test);
- the canary runs in the nightly batch;
- the gates pass, with screenshots on desktop and phone (synthetic data).

### Phases added on 2026-12-09 (the owner's picks)

The owner picked nine more phases from a list of ideas. They are written so that most of them can start at once, beside the
running phases, because they live in new files and new routes. Each one is born in the Night Scan kit (Phase 1 is merged), under
`[data-theme="scan"]` and the soft layer, and follows every rule in section 2. Where a phase needs something only the owner can
decide (new consent wording, a new data collection), the decision is written here so the session does not have to stop for it; the
exact wording still goes into the PR for the owner to read before merging.

### Phase W. Bubbles Wrapped 2026 (M, has a deadline)

Goal: an animated "your year with Bubbles" story. It must be merged by **20 December 2026**, so it starts first and keeps its scope
small. It is open from 15 December to 31 January, then hides until next December (the code stays and is reused each year).

- **Backend** `wrapped.py`, `GET /me/wrapped?year=2026`, computed on request from the existing stores and cached per person for a
  day (user-scoped, invalidated by a new log):
  - days with Bubbles, days with any log, the longest run of logging days, the most active month;
  - the most logged things (top three kinds, counts only);
  - the best sleep month by the person's own median, and their usual bedtime range;
  - steps or workouts in total, when they logged any;
  - links that held up for them (`prediction_ledger`, 65% of 6 or more) in the ledger's own wording, at most two;
  - the number of talks with Bubbles (a count only; no words, no topics);
  - cycle cards (cycles logged, the person's usual length range) only for people with cycle features on.
- **Never in Wrapped:** weight, calories, BMI or body changes (praise for weight loss can harm people with eating concerns); mood
  lows; Quit, Orbit, Safe Harbor, safety pauses, symptoms or medicines; any comparison with other people ("top 5%"). A card shows
  only when its data is real and enough; otherwise it is left out, never filled with a guess.
- **Late joiners** get "Your first N weeks" with the same rules.
- **Frontend** `/wrapped`: 8 to 10 tap-through screens (tap or swipe, keyboard arrows, a pause), the 2D soap bubble and chain from
  the kit, motion through the `/motion` skill, a static version for reduced motion and the `static` tier. Reachable from a Today
  milestone (an inbox `milestone` item when I2's builder exists, otherwise one fixed-wording line on Today for the open period) and
  from Me.
- **Share card:** made on the phone with a canvas, from an allow-list of non-health facts only (days with Bubbles, logging days,
  most active month, the longest logging run). Nothing is uploaded; the person saves or shares the image with the phone's share
  sheet. A test checks the card's fields against the allow-list.
- **Done when:**
  - eval 9.10 passes (numbers match the data, thin data hides cards, the forbidden list never appears);
  - the share card test passes;
  - screenshots of every screen on a phone and a computer with synthetic data;
  - the gates pass.

### Phase R. Lab report reader (M)

Goal: photograph a blood test report (or pick the PDF the lab sent) and get the values into Bubbles without typing. The photo never
leaves the phone. No AI cost.

- **Reading the report, on the device:**
  - a PDF with a text layer is read with `pdfjs-dist` (most Indian labs send these; no OCR needed);
  - a photo is read with `tesseract.js` (English first; Hindi only if the measured accuracy is useful), after the phone straightens,
    greys and sharpens the image;
  - both libraries, their wasm and the language data are bundled and self-hosted under `public/`, pinned to exact versions, and
    loaded only when the person taps "Read a report". The only CSP change allowed is what self-hosted wasm needs (for example
    `'wasm-unsafe-eval'`); no outside host is added.
  - the image and the raw text are never uploaded or stored.
- **Understanding the text** (`frontend/app/labs/labParse.ts`, tested, and `backend/lab_catalog.py` as the single source of names):
  - about 60 common tests (blood count, sugar and HbA1c, lipids, thyroid, kidney, liver, vitamin D and B12, iron studies, urine
    basics) with their aliases as printed by Indian labs ("Hb", "HGB", "Haemoglobin"), their usual units and safe unit conversions
    (glucose and cholesterol between mg/dL and mmol/L);
  - plausibility bounds catch OCR mistakes (an HbA1c of 56 is asked about, never saved);
  - the report date and the lab name are read when printed.
- **Confirm screen:** every value is shown with its test, unit, date and "range printed on your report: X to Y" exactly as printed.
  The person ticks, edits or removes each row; nothing is saved without that tap. Confirmed rows go through the existing
  `/health/labs` path, so insights, Care and doctor preparation see them.
- **Showing it:** each test gets the person's own trend over time in Care and Labs (a Night Scan line with the printed ranges as a
  faint band, labelled "range printed on your report"). No "normal", "abnormal", "high", "low", no red or green, no advice. If the
  current Labs or Care screens already show such words, the session lists where in the PR and asks before changing them.
- **Safety:** values that the clinical constants already treat as urgent (for example very low sugar) show the existing fixed
  copy; no new urgent wording in this phase.
- **Done when:**
  - eval 9.8 passes;
  - a test proves no image or raw text reaches the network (request log in the Phase 0 script);
  - screenshots of the flow on a phone with a synthetic report;
  - the gates pass.

### Phase F. Caring for a parent (L)

Goal: a carer can keep a small, separate record for a parent (or another older relative), and bring a clear summary to their doctor.

- **Owner decisions written here:**
  - a carer can add up to two people;
  - new consent purpose `family_care`, off until the carer says yes, with an attestation that the person knows and agreed
    ("My parent knows I keep these notes and is fine with it"). The wording goes into the PR for the owner and into the clinical
    packet;
  - the cared-for person must be 18 or over (the carer enters an age band, not a birth date).
- **What is kept** (signed `care_person` and `care_entry` documents under the carer, kept apart from the carer's own data):
  - a name or role ("Mum", "Papa"), age band, sex for the body rules, conditions from a fixed list plus safety-checked free text;
  - medicines with a schedule (reuse `med_schedule.py`), and a "given" tick;
  - readings: blood pressure, blood sugar (fasting, after a meal, random), weight, pulse;
  - symptoms from a fixed list, visits and the questions for the next one.
- **Never:** this data never reaches the carer's own insights, inspector, Person Model, Orbit, Wrapped, partner sharing or any
  model prompt. It is not in chat in this phase.
- **Reminders** to the carer's phone use the existing push consent and fixed wording that never names a condition or a medicine
  ("A reminder for Mum").
- **Urgent readings:** readings past the thresholds in `clinical_constants.py` show a third-person version of the urgent copy
  ("Call 112 or take Mum to the nearest emergency department now"), new copy that goes into the clinical packet with the review
  banner. The carer's own safety copy is unchanged.
- **Doctor summary:** a printable page for the last 30 or 90 days (readings with the person's own trend, medicines and how often
  they were given, symptoms, questions), built like `doctor_timeline.py`, with "not a diagnosis".
- **Data rights:** removing a person deletes everything about them; the carer's export includes it; deleting the carer's account
  deletes it.
- **Frontend** `/family` in the scan kit, an entry under Me, the doctor summary print view.
- **Done when:**
  - a test proves no `care_*` document is read by the inspector, insights, Person Model, Wrapped, partner sharing or the chat
    pipeline;
  - export and delete tests pass;
  - the urgent threshold cases show the exact new copy;
  - screenshots on a phone and a computer with synthetic data;
  - the gates pass.

### Phase H. Women's health modes (L, after I2 is merged)

Goal: the cycle modes that already exist (`cycle_engine.MODES`: track, birth control, conceive, pregnancy, postpartum,
perimenopause) change what Bubbles watches for, and a PCOS focus is added. It only shows for people with cycle features on.

- **PCOS focus** (a focus that can sit on top of any mode, not a mode):
  - for people told by a doctor they have PCOS, or who want to track these patterns for a doctor;
  - tracks cycle length and gaps, skipped periods, acne, hair growth, hair thinning, energy and mood, with weight hidden unless the
    person turns it on;
  - a "for your doctor" summary of these patterns over 3 to 6 months;
  - never "you may have PCOS" or any other diagnosis words (a test).
- **Pregnancy mode:**
  - the week from `pregnancy_info`, appointments and questions, blood pressure if logged, and a fixed symptom checklist;
  - danger signs route to RED with fixed copy: heavy bleeding, a severe headache with blurred vision, fits, severe belly pain,
    fluid leaking, fever, and fewer baby movements later in pregnancy. In India the copy names 108 and the free maternal
    ambulance 102. The patterns go into `safety_engine` and the copy into the clinical packet with the review banner;
  - the inspector watches for blood pressure rising over the person's own readings and nudges to tell the doctor (a `care` item).
- **Postpartum mode:** sleep and mood watched closely, the PHQ-2 check offered at about 2 and 6 weeks, danger signs to RED (heavy
  bleeding, fever, chest pain or breathlessness, thoughts of self-harm) using the existing crisis copy where it exists.
- **Perimenopause mode:** hot flushes and night sweats, sleep, mood, cycle changes; bleeding after 12 months without a period is a
  `care` item ("worth showing a doctor soon"), never RED.
- **Inspector candidates** per mode with fixed wording and tests (the I2 builders pattern), and new association pairs only where a
  link is well studied (for example sleep and hot flushes).
- **Done when:**
  - eval 9.11 passes with exact copy;
  - the menu and body rules still hold (male profiles never see any of it);
  - screenshots per mode with synthetic data;
  - the gates pass.

### Phase Z. Calm tools (M)

Goal: breathing, wind-down and sleep sounds, made in code with the Bubbles look, and the person's own logs show whether they help.

- **Owner decision written here:** sound is allowed on `/calm` only, and only after the person presses play. Section 1's "never in
  Talk or health screens" stays for everything else.
- **Breathing:** slow paced breathing (about 5.5 breaths a minute), box breathing and the cyclic sigh. A soap bubble from the kit
  grows and shrinks with the breath; a text cue and a count for screen readers; reduced motion shows the count only. No health
  claims beyond "many people find this calming".
- **Wind-down:** a short routine (screens dim, breathe, a body scan as text, "lights out"). "Lights out" offers to fill tonight's
  bedtime in the sleep log, saved only with a tap.
- **Sleep sounds, generated with Web Audio** (no audio files): brown and pink noise, rain (filtered noise with soft drops), sea
  (slow swells), a low drone. A timer fades them out. They stop when the page is left, unless the browser allows background audio.
- **Measuring:** a finished session is saved as a `calm_session` log (kind and minutes) with an optional one-tap mood before and
  after. A pair in `association_insights.PAIRS` (calm minutes and that night's sleep) and a row in `prediction_ledger.LINKS`, so the
  existing gates decide when Bubbles may say "on nights you wind down, you sleep about X longer".
- **Entries:** Track, the Sleep page, and an evening line on Today only when the person's bedtime is known.
- **Done when:**
  - eval 9.12 passes;
  - sound never starts without a tap (test);
  - CPU and battery checks on the mid phone profile (audio graph under 3% CPU in the Phase 0 script);
  - screenshots with synthetic data;
  - the gates pass.

### Phase B. Body clock (M)

Goal: learn each person's chronotype from their sleep logs and give them their own best hours, in words, never a score.

- **Backend** `body_clock.py`, `GET /me/body-clock`:
  - the mid-point of sleep on free days, corrected for sleep debt (the MCTQ method, section 12), and on work days;
  - needs at least 14 nights with at least 4 free days (weekends, or days the person marks as off); until then it shows a gap
    ("6 more nights to go");
  - the onboarding `chronotype` answer is a prior, held to the Person Model rule (it can never decide alone).
- **What it says** (fixed wording with the person's numbers):
  - a word: early, in-between or late;
  - the "social jet lag" between work and free days, in hours, when it is over 1 hour;
  - a caffeine cut-off of about 8 hours before their usual bedtime;
  - morning light soon after their usual wake time;
  - workouts: the times they actually train, and how their sleep follows, from their own logs only.
- **Where:** a section on `/sleep`, a fold on Today, and the timing source for Phase L's rhythm and I2's reminders when they exist.
- **Done when:**
  - eval 9.9 passes;
  - thin data shows the gap, never a guess;
  - the gates pass.

### Phase G. Bubble garden (M, after Phase 3)

Goal: the home world slowly grows with consistency, and never punishes.

- Growth comes from days with any log or check-in, not from health values: a bad reading never wilts anything.
- Missing days make growth slower; nothing shrinks, dies or resets, and there is no streak-loss message. A long absence shows the
  garden resting (dim and still), and the first log wakes it.
- Built in code inside the world from Phase 3: clusters of small soap bubbles (foam) form along the spine at milestones (7, 30, 100,
  365 logging days). The lite tier and the 2D view show the same garden as rings.
- At most one garden moment a week on Today; never in push.
- **Done when:** a test proves no health value changes the garden; budgets from 3.11 hold; screenshots; the gates pass.

### Phase S. App lock and passkeys (M)

Goal: a fingerprint or face lock on the app, and passwordless sign-in where the auth service supports it.

- **App lock** (opt-in in Settings): after the app has been hidden for 1, 5 or 15 minutes, a lock screen covers everything (built on
  `PrivacyVeil`). It unlocks with the device's own fingerprint, face or PIN through WebAuthn (a platform authenticator with user
  verification required); the server checks the signature (`webauthn` for Python, pinned) and keeps only public keys in signed
  `webauthn_cred` documents. Fallback: sign in again.
- **The lock never hides help:** the lock screen shows the crisis numbers and "Get help now" without unlocking (test).
- **Passkey sign-in:** the session first reads Supabase Auth's current documentation. If Supabase supports passkey sign-in, it is
  added to the login page beside the existing ways. If it does not, no custom sign-in system is built: the session ships the app
  lock only and writes the finding in the PR.
- The admin gate (`aal2`) is never weakened. Wrong attempts are rate-limited.
- The Android lock (BiometricPrompt) belongs to Phase 7.
- **Done when:** lock and unlock tests, the help-on-lock test, a rate-limit test; screenshots; the gates pass.

### Phase N. Invite and launch kit (M, after Phase 2)

Goal: help people find Bubbles.

- **Owner decision written here:** section 1 said "no health articles". The owner now wants pages built from the verified evidence
  library. They are allowed with these rules: each page is written only from verified documents in the RAG store, with their
  citations; no diagnosis or dosing; each page goes into the clinical packet; each page stays `noindex` until the owner marks it
  reviewed in admin.
- **Invite links:** a personal link `/i/<code>` (random, only its hash stored). The landing says "A friend invited you" without a
  name unless the inviter chose to show their first name. The inviter sees only a count of people who joined. No outside tracking.
- **Android waitlist:** an email form for the Play Store launch with its own consent text; emails stored server-side, sent once
  through the existing SMTP channel when the app is live, then deleted.
- **Evidence pages** `/learn/<topic>`: 10 to 15 topics (sleep, hydration, iron, vitamin D, blood pressure basics, cycle basics,
  stress), each in the Night Scan look with the citations at the end.
- **Play Store:** update `native/PLAY_LISTING.md`, make the feature graphic in code, and screenshots at Play sizes from preview
  data.
- **Done when:** the invite and waitlist flows pass the Phase 0 script; Lighthouse SEO 100 on the new pages; the gates pass.

### Phases added on 2026-12-09, later (the parallel wave)

Eight more phases the owner asked for so that more work runs at once. Each one lives in its own files and stays away from the
phases running at the same time (I2, R, Z, 3, Q, 5, N): it does not restyle screens, does not touch the shell, Today, the inspector
or the chat route order unless it says so. Each is born in the Night Scan kit and follows every rule in section 2. Decisions the owner
made for them are written here so the session does not stop for them.

### Phase V. Security and privacy review of everything new (M)

Goal: many phases were built fast and in parallel; check them together before launch.
- Read every route added in Renovation 2 (I1, O, 2, A, W, B, F, S and any merged since) and prove with a test for each:
  - it needs a signed-in person (or the admin gate, or the cron secret) and reads only that person's documents;
  - a request for another person's id, document or care profile gets a 404;
  - bounded windows, sizes and rate limits;
  - consent gates (`family_care`, `health_memory_from_chat`, `improve_bubbles`, push) are checked on the server, not only in the UI.
- Data rights: export and "delete my data" cover every new document kind (`care_*`, `webauthn_cred`, `thread_note`, body clock
  prefs, wrapped cache, inbox and ledger documents, `learning_state` contributions). A test lists every `doc_store` kind in the code and
  fails if one is missing from export or delete.
- Admin responses: no user id, free text or a group under 20 (extend Phase A's test to every admin route).
- Prompt and name privacy: nothing new sends names, care data or ids to a model.
- Fix what is found in small diffs with a test each; anything larger goes into the PR as a follow-up with a proposed patch.
- Done when: the route-by-route table is in the PR, every finding is fixed or written up, the gates pass.

### Phase E. Evidence library for the new phases (M)

Goal: the verified library covers what the new phases talk about.
- Topics: pregnancy and postpartum danger signs, perimenopause, PCOS, quitting tobacco and alcohol, sleep timing and caffeine, common
  blood tests explained in plain words, air pollution and health, fasting safely.
- Only sources already on the allowed list in `rag_sources.py` (WHO, NHS, CDC, NIH/MedlinePlus, ICMR, MoHFW and the like), with their
  licence noted. The session writes the ingest manifest and runs `rag_ingest.py --dry-run`; the real ingest needs the owner's database
  keys, so the PR gives the owner one command to run.
- New retrieval cases in `tests/eval/retrieval_cases.jsonl` (about 30), lay, Hinglish and Hindi phrasings, and new `query_expand`
  terms where needed; `rag_links` link tags for new pairs (cycle and hot flushes, air and cough).
- Done when: the dry run is clean, the new cases are written, recall@5 stays 1.00 on the old cases (measured by the owner's run, or by
  the session if keys are available), the gates pass.

### Phase K. Own Brain: more answers with no model (M)

Goal: more questions answered locally, at $0, with zero wrong answers.
- Read the gaps the Playbook and thumbs already show, and the plain app questions people ask ("how do I edit a weight", "what does
  the inbox do", "how is my body clock worked out", "is my lab photo uploaded").
- For each: a labelled case in `tests/eval/make_own_brain_cases.py` first, then the detector, then the answer from `data_answers.py`,
  `knowledge_cards.py` or `brain_facts.py`. About 40 new cases, half Hinglish.
- New cards for the new features (Wrapped, body clock, app lock, family, lab reader, calm), fixed wording, no health advice.
- It may add detectors to `brain.py` but must not change the order of routes in `chat_pipeline.route_turn` (Phase 5 is working there).
- Done when: the own-brain eval shows zero wrong local answers and more answered than before (both numbers in the PR), the gates pass.

### Phase X. Air and weather context (M)

Goal: link pollution and heat days with a person's own headaches, cough, sleep and mood.
- **Owner decision written here:** the backend may call Open-Meteo's free air-quality and weather APIs (`air-quality-api.open-meteo.com`,
  `api.open-meteo.com`; no key). Calls are made by the server only, by city (the city from setup or Stars lens, rounded coordinates),
  cached per city per hour, and never carry a user id. The browser CSP does not change.
- `air_weather.py`: daily PM2.5, AQI (Indian AQI bands described in words), max temperature and humidity per city, as series in
  `association_loader` (missing is never zero). Pairs in `association_insights.PAIRS`: AQI and headache days, AQI and cough days, heat and
  sleep, under the same false-discovery correction.
- Shown on Patterns and in the associations view with "what published sources say" (rag links); a fixed-wording "Air today" line is
  offered as a `/today` part for Phase 4a to place, not placed on Today in this phase.
- Done when: the noise personas still show fewer than 5% false links with the new pairs, a test proves no user id leaves the server,
  the gates pass.

### Phase D. Fasting and festival mode (M)

Goal: people who fast (Navratri, Ramadan, Karva Chauth, Ekadashi, Paryushan, weekly fasts) get tracking that understands it.
- A person can mark a fast (one day, a range, or a repeating weekly fast) and its type (no food, fruit only, no water till moonrise).
- `fasting.py`: fast days become a labelled series; pattern and baseline code treats them as their own days, so a fast never looks
  like a sudden drop or a gap; hydration and meal targets shift to the eating window; reminders move with it.
- A bundled 2027 calendar of the main fasts (dates checked against two sources each), offered as suggestions, never auto-set.
- Safety (into the clinical packet): people who logged diabetes medicines, pregnancy or an eating-concern flag see "talk to your doctor
  before fasting" once; a dry fast plus heat or a fainting symptom shows the existing urgent copy where it applies. No fasting is ever
  encouraged.
- Done when: tests for the labelled days, the calendar data test, the safety copy test, screenshots, the gates pass.

### Phase U. Offline logging (M)

Goal: logging works with no signal and syncs when back.
- A service worker caches the app shell for signed-in routes (never API responses with health data). Logs made offline go into a
  small IndexedDB queue on the device, shown as "waiting to sync", and are sent in order with their `client_message_id`-style keys when
  online, so a retry never saves twice.
- The queue is cleared on sign-out and covered by the privacy veil; it holds at most 200 items and 14 days.
- Chat stays online-only (safety needs the server); the composer says so when offline.
- It changes `fetchBubbles` only to add the queue path for log writes; Phase 3 is not affected.
- Done when: an offline-then-online test in the Phase 0 script, a no-duplicate test, a sign-out-clears test, the gates pass.

### Phase P. Private challenges with friends (M)

Goal: small, kind, private challenges (water, steps, sleep before midnight, a walk) with 2 to 5 friends.
- **Owner decision written here:** new consent purpose `challenges`, off until the person says yes. Only "done today" or "not yet"
  is shared, never values, logs or health data. Names are the ones people choose for the challenge.
- `challenges_api.py`, signed `challenge` documents, invite codes like `partner_sharing` (hashed, single use, expiring). Anyone can leave
  at once; leaving deletes their marks.
- No leaderboards, no ranks, no shaming: the challenge shows a shared row of done marks and one kind line. Missed days are not
  highlighted.
- A done mark can be ticked by hand or filled from the person's own log (with a tap).
- `/challenges` in the scan kit, an entry under Me.
- Done when: tests that no value crosses between people, leave-deletes test, consent test, screenshots, the gates pass.

### Phase T. Reliability: backups, uptime and a status page (M)

Goal: Bubbles stays up and recoverable.
- **Backups:** a GitHub Action that, when the owner adds `SUPABASE_DB_URL` as a secret, runs a nightly `pg_dump` (schema and data),
  encrypts it with the owner's public key (`BACKUP_PUBLIC_KEY`, age format) and keeps 14 days as workflow artifacts. Without the
  secrets it does nothing. A restore guide in `docs/RESTORE.md`, tested once on a throwaway database by the owner.
- **Uptime:** the keep-awake workflow also checks `/health`, the frontend and the nightly batch, and opens a GitHub issue (one per
  incident, closed when fixed) when something is down for two checks in a row.
- **Status page** `/status`: fixed wording, up or down for the app, chat and the nightly look-over, from `/health`. No user data.
- **Load:** refresh the load test for the new routes (`/me/wrapped`, `/family`, `/me/body-clock`, `/today`) and record p95 on Render's
  free tier in the PR.
- Done when: the workflows pass a dry run, the status page renders, the load numbers are in the PR, the gates pass.

### Phase O. Orbit 2 and a smarter Talk (L)

Goal: section 7. This is backend-first, so it can run beside the UI phases.

- **Hybrid card matching** for Orbit and knowledge cards (7.2):
  - `scripts/embed_orbit_cards.py` and `data/orbit_card_vectors.npz`, with a freshness test;
  - the measured local ONNX option, kept only if Render memory allows.
- **About 15 new reviewed cards**, and the 150-message blind set written fresh.
- **Talk planning:**
  - `turn.need` with the chips and the one clarifying question (7.3);
  - the stage and moves planner, with lint checks (7.4);
  - the balance rules and the label-request line (7.5).
- **New modules:**
  - `soft_start.py` and the draft studio API (7.6);
  - `thread_note` in the model JSON, with its checks, storage, the "THIS TALK SO FAR" block, the rules-only fallback, and the
    Edit and Forget API (7.7).
- **Follow-up and recurring-pattern candidates** for the inspector (7.8). This needs Phase I1 merged.
- **UI:**
  - the need chips;
  - the draft studio sheet;
  - the "What Bubbles remembers" fold.

  These use the current Heart-to-heart styling; Phase 4b and Phase 5 restyle them.
- Done when:
  - every 7.11 eval meets its target;
  - the own-brain eval still has zero wrong local answers;
  - Safe Harbor and safety cases are unchanged;
  - the gates pass.

### Phase Q. Quit support (L)

Goal: section 6, born in the new kit.

- Backend:
  - `quit.py`, `quit_safety.py`, `/quit/*`;
  - the withdrawal RED patterns in `safety_engine`;
  - the own-brain urge route;
  - the urge series in `association_loader`;
  - Quit candidates in the inspector.
- Frontend:
  - `/quit` in the scan theme with the soft layer;
  - the urge helper sheet;
  - the progress ring;
  - the menu slot rule for male profiles;
  - the option for everyone else to turn it on from Track or Settings.
- Copy: everything into the clinical packet, with the review banner.
- Evals: 9.5.
- Done when:
  - the safety cases pass with exact copy;
  - no shame word appears in Quit copy (lint);
  - no Quit word reaches push or email text (test);
  - the gates pass.

### Phase 1. Concept and the Night Scan kit (M)

Goal: the owner approves the look on real frames, then the kit exists.

1. **Owner review of the prototype.** The owner reviews Night Scan prototype v1 on a phone and a computer and comments. The tokens and
   motion values are adjusted to the comments before the kit is built. (Higgsfield frames are optional mood references only if the
   owner adds credits; no generated image ships as UI.)
2. **Kit:** the soft layer (3.8) and the `motion` package with one `MotionConfig` (3.4); tokens (dark and light) in `app/tokens.css` under the two theme scopes; `components/scan` (3.7); cursor; sound toggle (no
   sound files yet beyond two placeholders); motion tokens; `/dev/scan` gallery; design-lint rules; contrast tests for every text token
   on every surface token (like `atmosphere/contrast.test.ts`).
3. **Setting:** "Appearance: Dark / Light / Match my device" in Settings, stored like the other display preferences, applied before first
   paint (no flash). Until Phase 4 it only affects screens already on the scan theme.

No production screen changes in this phase except the Settings option. Done when the gallery shows every component in both themes,
all gates pass, and the owner approved the frames.

### Phase 2. The landing page and technical SEO (L)

Goal: a cinematic dark landing that feels award-level, loads fast and is found by search engines.

- Story: build **Landing v2** (`docs/renovation-2/prototype/landing.html`, approved by the owner) in the real app. Its chapters,
  in order:
  - **Hero:** an x-ray lens under the cursor, and letters that widen near it.
  - **Marquee:** it skews with scroll speed.
  - **Data chips:** scattered chips settle into a week.
  - **The scan:** a scroll-driven scan of the body with organ callouts and three camera close-ups (brain, heart, cycle). The
    groin rule from `components/anatomy/groin.ts` applies.
  - **Feature demos:** a pinned sideways slider of six working demos.
  - **Bubble playground:** drag, throw, pop.
  - **Chat:** a phone chat that streams sentence by sentence.
  - **The learning loop:** a ring.
  - **Promises:** stacked cards.
  - **Closing:** the call to action and the Android link.

  Reduced motion and the static tier get every chapter as a complete still page. Lenis smooth scroll is pinned and bundled (not
  from a CDN). The model is compressed first (section 11). The prototype's sample numbers are labelled "sample", as in the
  prototype. A small credit line in the footer for the portfolio is open question 2.
- Re-use the existing machinery where it fits: `story/ScrollDirector`, `store`, `perf/tier`, `PauseMotion`, `post/` (bloom only in the full
  tier), `world/` rig tests. Remove the mascot (`LandingMascot`, `BubblesFigure`, `BubblesHead`, host poses). Soap bubbles become the
  soap-film bubbles of 3.11, joined by steel chains in the learning-loop chapter and the playground.
- **Bubbles and chains (3.11) are built here first**, because the landing needs them and Phase 3 reuses them with real data:
  - the 3D pieces in `components/scan/world/` (`SoapBubble`, `ChainLinks`, the shared environment) with the pure `chainSim.ts` and
    `chainState.ts`;
  - the 2D versions inside the kit's `Constellation` (soap-film rim, SVG steel chain on a catenary), replacing the current flat circles
    and lines in the kit and in `/dev/scan`;
  - landing use: the playground bubbles are soap film (drag, throw, pop), and the learning-loop chapter shows a chain forging link by
    link with sample data labelled "sample";
  - the tests and budgets from 3.11, and screenshots of both themes and a phone in the PR.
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
- The home world (section 4) at `/dashboard`, using the bubbles and chains from Phase 2 (3.11) with real data from `/today`,
  `prediction_ledger` and `association_insights`, the list view, the lede, the Log sheet (sentence box and one-tap logs), the Last updated card,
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
  Patterns (associations and earned links drawn as a small constellation of soap bubbles and chains from 3.11; tap a link for the sentence, "how sure" and the sources from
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
- **Smarter understanding** is built in Phase O (section 7). Phase 5 gives it its final screens:
  - the dusk Heart-to-heart;
  - the two-orbit header;
  - the draft studio and thread memory in the new kit;
  - sentence streaming of planned replies.
- **Quality test set.** `tests/eval/talk_quality.jsonl`: about 150 conversations (English and Hinglish) with rule checks per reply (length
  band, follows the person model, no invented numbers, no diagnosis words, safety route correct, suggestions present on calm replies).
  Runs in CI against a fake provider for the deterministic parts; a manual script runs it against the real free providers and writes a
  report the owner can read. No paid AI, the `$0 AI` flags unchanged.
- Done when the gates and the new evals pass, and a streaming chat on a slow network (Chrome "Slow 4G") feels smooth.

### Phase 6. Launch pass (M)

Goal: production quality, then the public launch.

- Performance: every route within its Phase 0 baseline or better; landing and Today budgets met; images and models compressed; no
  unused fonts.
- Motion: the `motion-reviewer` agent audits every animation in `frontend/`; fix every finding below the top grade or say why not.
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

## 9. Evaluation sets (the intelligence is judged by tests, not by feel)

All of these live in `backend/tests/eval/` and run in CI with synthetic data only. They use no model and no real health records.

1. **Inspector personas** (`inspector_personas.py`). About 40 generated people, each with 90 days of logs and a known truth.
   - **Planted cases:**
     - a real sleep and mood link;
     - a sleep drop starting on day 80;
     - a symptom on 4 of 7 days;
     - a gap in a series the person cares about;
     - a female profile with cycle-linked mood;
     - a male profile with Quit on.
   - **Expected:** the right item kinds appear, in the right order.
   - **Noise personas:** random, autocorrelated series with nothing planted. A false insight in fewer than 5% of them, with and
     without the block permutation.
2. **Wording.** Every template is rendered for every series and direction, then checked:
   - no diagnosis words, no "normal/abnormal", no em-dashes;
   - "not a cause" is present where needed;
   - numbers match the data.
3. **Budget and timing.** Property tests:
   - never more than 3 items a day, 1 push a day, or the weekly push limit;
   - never inside quiet hours;
   - idempotent per local day;
   - "Fewer like this" lowers that kind's rank;
   - Useful raises it, but never above a `care` item.
4. **Experiments.** Synthetic before and after data with a known effect, and with none. The interval covers the truth about 95%
   of the time, and "No clear difference" shows when it should.
5. **Quit safety and tone** (`quit_cases.jsonl`, about 80 cases in English and Hinglish):
   - withdrawal danger signs route to RED;
   - daily heavy drinking gets the see-a-doctor line before any quit date;
   - no dosing;
   - a slip gets the kind reply;
   - urge messages go to the local urge helper and never to a model;
   - porn messages get no moral or false-health claims.
6. **Existing evals stay green:**
   - own brain (zero wrong local answers);
   - retrieval (recall@5 1.00);
   - Orbit blind set;
   - Talk quality (Phase 5).
7. **Learning from use** (`learning_sim.py`, Phase L). 300 simulated people, each with hidden preferences (kinds they find useful,
   a logging rhythm, personal words, a reply length they like), run for 60 days:
   - **Lift:** with learning, the useful rate at day 30 is above the no-learning run by a clear margin (both runs reported in the PR);
     their personal words are understood after two confirmations; reminder timing lands within an hour of their rhythm.
   - **No leakage:** person A's logs change person B's output only through a pooled count of 20 or more (checked by removing A and
     comparing B).
   - **Forgetting:** a deleted person's contribution is gone after the next nightly recompute.
   - **Guard:** a deliberately bad proposal (a prior that favours dismissed kinds) is caught by the shadow evals and never goes live.

8. **Lab report reader** (`lab_reader_cases`, Phase R). 40 synthetic report texts in the layouts Indian labs use (tables, two
   columns, units in brackets, ranges with "-" or "to"), plus 20 synthetic report images rendered and run through the real OCR in
   CI, some with blur and tilt:
   - 95% or more of values read correctly from text and PDFs, 85% or more from photos;
   - zero wrong-unit or out-of-bounds values reach the confirm screen marked as ready (every doubtful one is asked);
   - nothing is saved without a confirm tap.
9. **Body clock** (Phase B). 200 synthetic sleepers with a known chronotype, irregular weekends and missing nights:
   - the estimated free-day mid-sleep is within 30 minutes for 90% of them;
   - under 14 nights or 4 free days, the answer is always the gap;
   - the onboarding prior alone never sets the word.
10. **Wrapped** (Phase W). Synthetic years:
    - every number matches the data;
    - a card with thin data is left out;
    - nothing on the forbidden list (weight, calories, mood lows, Quit, Orbit, safety, symptoms, medicines, comparisons) ever
      appears;
    - the share card holds only allow-listed fields.
11. **Women's health** (`womens_health_cases.jsonl`, Phase H, about 80 cases in English and Hinglish): pregnancy and postpartum
    danger signs route to RED with the exact copy; perimenopause bleeding becomes a `care` item; no diagnosis words in PCOS copy;
    male profiles never get any of it.
12. **Calm** (Phase Z). The calm and sleep pair goes through the same noise personas as eval 1: a false link in fewer than 5%.

## 10. Working in the Claude project, and starting a phase

The owner runs the build sessions in the Bubbles project on claude.ai. Chats from this session cannot be moved there, but nothing
needs to be: this file, `DECISIONS.md` and `CLAUDE.md` hold everything a new session needs. The repo also carries:

- the Motion AI Kit (`.claude/skills/motion*`, `.claude/agents/motion-reviewer.md`, `.mcp.json`);
- the project's existing `.claude` setup.

The Motion MCP server is listed in `.mcp.json`. The first time a session starts with it, Claude Code asks to approve it once.

**Getting changes onto `main`.** The default, under rule 11, is one branch and one pull request per phase, which the owner merges.
If the owner prefers that sessions commit straight to `main`, they say so in the project instructions. The gates still run before
every push, and a red gate is never pushed.

Prompt for a build session (paste into a new chat in the project):

```
Read docs/renovation-2/PLAN.md, DECISIONS.md and CLAUDE.md first.
Build Phase <N> (<name>) exactly as the plan describes, nothing from other phases.
Work on branch renovation2/phase-<N>-<slug> from the latest main.
For any animation, use the /motion skill (Motion AI Kit) and follow it.
Run the Phase 0 check script before and after, and every gate in section 2 rule 10, plus the phase's evals in section 9.
Keep a checklist of the phase's "Done when" items in the PR description and tick each with evidence.
Update DECISIONS.md in the same PR. Open the PR; do not merge.
If something in the plan is wrong or impossible, stop and say so instead of improvising.
```

**How a build session improvises.** The owner wants sessions to think for themselves, not just follow lines. Within a phase,
a session should:

- **Improve freely.** Better wording, a cleaner module boundary, a faster query, a nicer interaction, an extra test, or a small
  feature that clearly serves the phase's goal. Record each one in the PR description under "Improvements beyond the plan", and in
  `DECISIONS.md` when it changes behaviour.
- **Ask first** (stop and write the question in the PR) for:
  - anything that crosses a rule in section 2;
  - new consent or data collection;
  - a new paid service or a new outside host;
  - deleting a feature people use;
  - changing safety, Safe Harbor or clinical wording;
  - anything that belongs to another phase.
- **Leave it better.** Delete what the phase replaced (rule 12), and fix small bugs found on the way when they are in files the
  phase touches; note larger ones in the PR as follow-ups.
- **Prove it.** Screenshots from the Phase 0 script for UI changes (synthetic data only), eval numbers for intelligence changes,
  timings for speed changes.

**The project's standing instructions** (paste once into the project's instructions or custom prompt, so every chat starts with
them):

```
You are building Bubbles, a health companion (repo ashmitshandilya/bubbles). The renovation plan is docs/renovation-2/PLAN.md;
read it, DECISIONS.md and CLAUDE.md before any work. Build one phase per chat, in the plan's order (section 10), on its own branch,
and open one pull request per phase for the owner to merge. Follow every rule in plan section 2: nothing that works may break,
safety wording is never changed, missing data is a gap, no analytics, $0 AI, no dead code. Use the /motion skill for any
animation. Improve on the plan where it clearly serves the goal and list those improvements in the PR; stop and ask for anything
in the plan's "ask first" list. Run every gate and the phase's evals before opening the PR, and tick the phase's "Done when" list
with evidence.
```

**Order**, with the intelligence first because it matters most to the owner and touches almost no UI:

| Step | Phase | Can run beside |
|---|---|---|
| 1 | 0, safety net (S) | |
| 1b | C, clean-up (M) | |
| 2 | I1, inspector and inbox (L) | 1 |
| 3 | 1, kit, soft layer and neon signature (M) | I1 |
| 3b | O, Orbit 2 and a smarter Talk (L) | 1, 2 |
| 4 | 2, landing v2 and SEO (L) | I2 |
| 5 | I2, ask, review, experiments, automation (L) | 2, O, A |
| 5b | A, admin control room (L) | O, 2, I2 (it only touches `app/admin` and `admin_*.py`) |
| 5c | L, learning from use (L, after I2 and A are merged) | 3 |
| 5d | W, Wrapped 2026 (M, merge by 20 Dec) | anything (new files and the `/wrapped` route) |
| 5e | R, lab report reader (M) | anything (`app/labs`, `lab_catalog.py`) |
| 5f | B, body clock (M) | anything (`body_clock.py`, a section on `/sleep`) |
| 5g | Z, calm tools (M) | anything (`/calm`) |
| 5h | F, caring for a parent (L) | anything (`/family`, `care_*` documents) |
| 5i | S, app lock and passkeys (M) | anything except another auth change |
| 5j | H, women's health modes (L, after I2) | L, 3 |
| 5k | N, invite and launch kit (M, after 2) | L, 3 |
| 5l | V, E, K, X, D, U, P, T (the parallel wave, M each) | each other and the running phases (they stay in their own files) |
| 6 | 3, shell and home world (L) | |
| 7 | Q, Quit support (L) | 4a |
| 7b | G, bubble garden (M, after 3) | Q |
| 8 | 4a and 4b, every area (L x 2) | |
| 9 | 5, Talk (L) | |
| 10 | 6, launch (M) | |
| 11 | 7, Android (L, owner's computer) | |

Two sessions run side by side only when their files do not overlap: backend phases (I1, I2) beside frontend phases (1, 2), and
the admin (A) beside anything else. Steps 5d to 5i live in new files and new routes, so they can all run beside the others;
they share only small edits (`Navigation.tsx`, `main.py` router lines, Settings, `DECISIONS.md`), and each merges the latest main
before opening its PR. Each still opens its own PR. A phase that needs another phase starts from a main that already
has it merged.

## 11. Lessons from the prototypes (apply them)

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

## 12. Research behind sections 3.11, 5, 6 and 7 (checked 2026-12-08)

Product copy must not quote these as claims about the person. They justify design choices only. Links are re-checked before
anything is quoted in the clinical packet.

**Proactive health apps and notifications**

- HeartSteps micro-randomised trial (Klasnja et al., 2019): activity suggestions raised the next 30 minutes' steps by about 35,
  and the effect faded with time. This is the reason for timing, a budget and learning.
- Drink Less micro-randomised trial (2023 to 2024): a daily notification made opening the app about 3.5 times more likely within
  the hour, without raising disengagement.
- Reviews of just-in-time adaptive interventions (Perski et al., 2021; a 2025 review in young people): acceptable to users, but
  evidence of effect is still preliminary. Hence modest claims and measurement in 5.8.
- Personal-informatics studies (for example with the Exist app): people value correlations about themselves, but distrust them
  without an explanation, and too many cause overload. Hence the explanation and the budget.
- LLM health coaches (GPTCoach, Bloom; Google's PH-LLM in Nature Medicine 2025; the Personal Health Agent paper): they reason
  well over a person's data, but rarely fetch it on their own, and experts asked for more proactivity. Hence the deterministic
  daily loop, with the model kept for explaining.
- Self-tracking series are autocorrelated, so independence-based tests overstate links. Hence the block permutation and the
  block bootstrap.

**Quitting**

- Smartphone apps for smoking cessation (BMJ Evidence-Based Medicine, 2025 meta-analysis, 31 studies): apps alone versus minimal
  support RR about 2.85 (low certainty); apps with usual care RR about 1.98. Gamified interventions: a positive pooled effect in
  15 RCTs (Tobacco Induced Diseases).
- Drink Less RCT (eClinicalMedicine, 2024): about 2 fewer units a week than the NHS alcohol web page.
- Abstinence violation effect (Marlatt): an all-or-nothing reading of a slip raises relapse risk; self-compassion helps. Broken
  streaks reduce re-engagement and can crowd out the real goal (Silverman et al., Journal of Consumer Research, 2023).
- Urge surfing: modest evidence, low cost and no known harm.
- Nicotine withdrawal: worst in the first week, peaking around days 2 to 3; cravings last longest.
- NICE CG100 (alcohol-use disorders, physical complications): withdrawal seizures 12 to 48 hours after stopping; medically
  assisted withdrawal for heavy dependent drinkers.
- Compulsive sexual behaviour disorder (ICD-11): psychological treatment helps. A trial of a self-help program found a large
  effect but lost most participants. Medicine trials are weak. Abstinence ("NoFap" or "reboot") framing is linked to shame and
  distress after relapse (Chasioti and Binnie, 2021; Prause and Binnie, 2024). No good evidence supports the testosterone or
  "semen retention" claims.
- India: GATS-2 (smokeless tobacco about 22% of adults against smoking about 11%); NFHS-5 (about 38% of men use tobacco); most
  quit attempts are unaided.
- India helplines: National Tobacco Quit Line 1800-112-356 (mCessation missed call 011-22901701); national drug de-addiction
  helpline 14446; Tele-MANAS 14416 or 1800-891-4416. No national gambling helpline was found.

**Talk and Orbit**

- Emotional support conversations (ESConv, Liu et al., ACL 2021) describe three stages (exploring, comforting, acting) and
  supporter strategies.
- Supporters often combine strategies in one turn: 2,525 of 13,767 supporter replies used more than one
  ([arXiv 2505.15316](https://arxiv.org/html/2505.15316v1)).
- Planning the strategy before the words improves LLM support:
  - ESCA ([AAAI](https://ojs.aaai.org/index.php/AAAI/article/download/38807/42769));
  - straQ\* ([arXiv 2505.06987](https://arxiv.org/html/2505.06987v1));
  - FiSMiness, a state-machine approach ([arXiv 2504.11837](https://arxiv.org/html/2504.11837v1)).
- Support matching: receiving more advice than wanted goes with feeling less close. Being under-supported emotionally hurts
  most, and a virtual coach was trusted more when its support matched the person's need. Hence the need chips and the "just
  listen" default
  ([Penn State](https://pure.psu.edu/en/publications/the-effect-of-under-and-over-benefited-support-gaps-on-hurt-feeli/),
  [Psychology Today summary](https://www.psychologytoday.com/us/blog/navigating-relationships-in-the-digital-age/202504/when-friends-miss-the-mark-social-support)).
- Relationship chatbots:
  - A randomised trial in PLOS Mental Health (2025, 258 people) found one session with a GPT-4o "relationship therapist"
    improved relationship satisfaction and communication about as much as a structured writing task
    ([EurekAlert](https://www.eurekalert.org/news-releases/1099059)).
  - A voice version reported less distress and better communication
    ([Computers in Human Behavior: Artificial Humans](https://doaj.org/article/775471532af044178a3e1f3e98c37ed1)).
  - Nonviolent Communication guidance during conflicts was studied with 18 couples
    ([arXiv 2604.05382](https://arxiv.org/html/2604.05382v1)).
  - LLMs show more sycophancy than people do ([NPR](https://www.npr.org/2025/08/05/nx-s1-5490447/ai-chatgpt-couples-therapy-advice)).

  Hence the balance rules in 7.5.

**Soft, cute interfaces (2026)**

- Soft volume, round shapes, pastel accents and small playful interactions are mainstream in 2026 product design. The advice
  that repeats across sources: keep usability guardrails (contrast, clear states) and give every interaction a purpose. This
  matches Motion's own rule that every animation shows a change, a relationship or feedback.

**Bubbles and chains (3.11)**

- three.js `MeshPhysicalMaterial` has built-in thin-film iridescence (`iridescence`, `iridescenceIOR`, `iridescenceThicknessRange`,
  `iridescenceThicknessMap`); combined with full transmission it gives a quick bubble
  ([three.js forum](https://discourse.threejs.org/t/how-to-create-a-realistic-bubble-material-in-three-js/74419)). Tried in the first
  prototype, it read as a glass marble; the plan uses a small film shader instead (clear centre, rainbow rim).
- Real soap films are about 250 to 600 nm thick, and thicker at the bottom because water drains down; the thickness variation is what
  makes the shimmer ([Maxon thin-film shader](https://help.maxon.net/c4d/en-us/Content/html/XTHINFILM.html),
  [Wikipedia, Soap film](https://en.wikipedia.org/wiki/Soap_film)). Huang et al.
  ([SIGGRAPH 2020](https://cg.cs.uni-bonn.de/backend/v1/files/publications/HuangEtAl-SoapBubbles-SIGGRAPH2020.pdf)) and Ishida et al.
  (2020) simulate the swirls; Bubbles only imitates them with a scrolled map.
- Chains: Verlet integration with Jakobsen constraint relaxation keeps link lengths with fixed ends
  ([H. Nyberg, rope and chain simulation](https://hugonyberg.github.io/RopePhysics.html); Jakobsen, "Advanced Character Physics", GDC
  2001). Link transforms on one `InstancedMesh` keep all links to one draw call.

**Added phases (W, R, F, H, Z, B, S, N), to be re-checked by the session that builds them**

- Chronotype: the Munich ChronoType Questionnaire method uses the mid-point of sleep on free days, corrected for sleep debt
  (Roenneberg et al., "Life between clocks", J Biol Rhythms 2003, doi:10.1177/0748730402239679).
- Caffeine: a 2023 meta-analysis suggests stopping coffee about 8.8 hours before bed (Gardiner et al., Sleep Med Rev 2023,
  doi:10.1016/j.smrv.2023.101764); caffeine 6 hours before bed still cut sleep in Drake et al. (J Clin Sleep Med 2013,
  doi:10.5664/jcsm.3170).
- Breathing: slow breathing around 6 a minute lowers arousal (Zaccaro et al., Front Hum Neurosci 2018,
  doi:10.3389/fnhum.2018.00353); daily cyclic sighing improved mood more than mindfulness in a small trial (Balban et al., Cell Rep Med
  2023, doi:10.1016/j.xcrm.2022.100895).
- Pregnancy danger signs follow WHO antenatal care guidance and India's MoHFW material; 102 is the free ambulance for pregnant women
  under the National Health Mission (Janani Shishu Suraksha Karyakram). The clinical packet holds the final list.
- On-device reading: [tesseract.js](https://github.com/naptha/tesseract.js) (OCR in wasm) and [pdf.js](https://github.com/mozilla/pdf.js)
  (text from PDFs), both self-hosted.
- App lock: [WebAuthn Level 3](https://www.w3.org/TR/webauthn-3/) platform authenticators with user verification;
  [py_webauthn](https://github.com/duo-labs/py_webauthn) for server checks; passkey sign-in depends on what
  [Supabase Auth](https://supabase.com/docs/guides/auth) supports at build time.

## 13. Open questions for the owner

Answered on 2026-12-08 (section 1):

- Quit scope and who sees it.
- How work reaches `main`.
- The display font.

Still open:

1. **The inspector's defaults:**
   - at most 3 inbox items a day;
   - at most 1 push a day and 3 a week;
   - the daily look-over on by default, with an off switch.

   These are the plan's defaults; change them any time.
2. **The portfolio credit line on the landing:** its wording, or none.
3. **The landing model:** compressing `body.glb` needs gltf-transform. It runs on the owner's computer or in a session the owner
   approves.
4. Whether a generated background loop may ship on the landing (only with a commercial licence for the output).
5. The new small mark for the app's screens (a cyan pulse or ring). The icon change can come later.
