# Bubbles 4.0

The brief for the landing page, the web app and Android. Written 2026-12-26 by the research and design lead. The owner gave the
team the direction to decide; where this differs from `docs/renovation-2/PLAN.md`, this is newer. Safety wording and urgent paths
do not change anywhere.

- [organisation.md](organisation.md): the five places and where every current page goes
- [data.md](data.md): how a person's own logs come alive
- [motion.md](motion.md): day and night, movement, sound and the hard limits
- [night.md](night.md): the night attitude, its character and voice, and where it stays calm
- [research.md](research.md): what was looked at, with sources and what could not be checked
- Clickable screens: https://claude.ai/artifact/MLHQWKTdCMEEipa33vd7sW (private to the owner); stills in [mockups/](mockups/)

## The vision

**Bubbles remembers your days, so you can ask why.** It should feel like a companion that has been paying attention: you say what
happened in your own words, it shows your day against *your* usual, and over weeks your days turn into something you want to look at.

Four signature moments, the things a person would show a friend:
1. **Why today?** The answer assembles from your own logs, and what is missing stays visibly empty.
2. **Say it once.** "slept 5h, headache, 2 glasses of water" turns into saved chips that land in today.
3. **Your days.** Thirty days as one wheel you can scrub with a thumb.
4. **The switch.** Sunrise and moonrise turn one world into the other.

What makes it unlike other health apps: it answers a question instead of showing a score; it says what it does not know; it never
punishes a missed day; and it has two whole worlds, not a dark mode.

## Why this is what brings people back
A new answer each day, a finding that changed, a week's review and a picture of your days that only grows. No streaks, no points,
no pet that misses you, no notification that exists to pull someone in.

## Build order, by impact, with a check for "exceptional"

### Web app
| # | Build | Done means |
|---|---|---|
| 1 | Five places, Spaces, grouped Me; menu removed | every current page within two taps, asserted by a script; nothing lost |
| 2 | Today: answer, one next thing, lanes, 7 days | answer and lanes visible on a 390x844 screen without opening anything; logging a lane takes 2 taps |
| 3 | Tell: tray and saved chips with Undo | a three-fact sentence shows three chips; nothing that asks today saves by itself |
| 4 | Days: wheel, rows, day sheet, question chips, pattern changes | every mark opens the logs behind it; a gap is never zero; a screen reader gets the same facts from Rows |
| 5 | Two worlds: material, motion, switch | hero, gap, save and reveal differ as in motion.md; 4x CPU throttle shows no dropped frames; layout shift under 0.02 |

### Landing (PR 163, keep its two stories)
| # | Build | Done means |
|---|---|---|
| 1 | Watch the answer get made (sample chips) | works by thumb on an iPhone; complete and readable with motion off |
| 2 | Every sentence has a receipt | each claim in the sample answer opens its sample logs |
| 3 | End on the real product in both worlds | screenshots come from the built app, never mockups |

### Android 4.0 (after the feature port)
| # | Build | Done means |
|---|---|---|
| 1 | Same five places | every screen in the 3.x app reachable; instrumented walk passes |
| 2 | Today lanes and Tell tray | log water in 2 taps from a cold start screen |
| 3 | Days with wheel and gaps | same numbers as the web for the same account |
| 4 | Predictive back, card-to-detail transitions, save haptic | works on Android 15 gesture navigation |
| 5 | Two widgets: one-tap log, today | no period, quit or relationship data on the home screen |

## Cut
- The hamburger menu and its long link list, Today's seven folds, the separate free-text box, "Log in a tap" and "Saves you a tap"
  (all become the Tell tray and the lanes), the pill cloud on Me, and `app/landing/classic/` once PR 163 lands.
- Do not build: a single wellness score, streaks, points, sound that starts by itself, new 3D, chained bubbles.

## Still the owner's
Nothing blocks building. Before the public launch: the new sentences on Days need the same clinical review as the rest; the privacy
page text is the owner's to change; smoothness must be tried on a real iPhone, which cloud machines cannot do.
