# Days: your own logs, alive

The rule: **every picture answers a question, every mark opens the logs behind it, and a day with nothing is drawn as nothing**
(a dotted slot or ring with "not logged"; never zero, never a line across it, never green).

## The top of the page
- **Wheel** (default) and **Rows** (same facts, easier to compare and to hear with a screen reader). 30 days; lanes sleep, mood,
  water, movement. Tap or step through days; a day opens a sheet with its logs, with the existing edit and remove.
- Data: `GET /today` already carries 30 days of sleep, mood, activity, water, food and cycle; symptoms from `/health/symptoms`.

## Question chips (no new backend)
| Question | Picture | Read |
|---|---|---|
| Am I sleeping enough? | nightly bars over your goal | `/wellness/sleep/overview` (`series`, `goal`, `debt`, `regularity`) |
| What moves together? | paired dots, strength in words, "12 of 34 days shown" | `/wellness/associations` (`insights`, `gaps` as "6 of 10 days") |
| What changed? | new, stronger, reversed and faded patterns | `associations.notices`, computed today and shown nowhere |
| When do headaches happen? | calendar dots sized by severity | `/health/symptoms?days=180`; blank means none logged, not none |
| What am I drinking? | daily stacks by type; no goal line on a fluid limit | `/health/hydration` |
| How has my year felt? | one pixel a day | `/wellness/mind/pixels` |
| What is my body clock? | a 24-hour dial | `/me/body-clock` |
| What changes across my cycle? | phase ring; n=0 is a gap | `/cycle/insights` |
| Am I taking my medicines? | taken, skipped, not recorded (hatched) | `/wellness/meds/adherence` |
| Is Bubbles right about me? | guesses right out of guesses made | `/me/predictions` |

A chip shows only when its data exists or the person's setup includes it.

## Small backend reads, later
1. `GET /me/days?from&to`: one row per day from `association_loader.load_series`, so Days can go past 30 days.
2. Keep bedtime and wake time in the sleep overview series (they are dropped today) for a sleep timeline.
3. Return the counts behind `/me/why` "seen before" (`with`, `of`) so "9 of 12" can be drawn as dots.

## Fix before charting (from reading the code; verify)
- Tracker reads stop at the newest 200 rows (`health_logs.ROW_LIMIT`), and the association engine and `/me/why` use the same read,
  so heavy water loggers get a shorter window than it claims.
- `dashboard/today.ts` fills missing days with 0, so an unlogged day and a real zero look alike.
- The food week returns `kcal: 0` for an unlogged day; test `entries === 0`.
- Today fixes the safety level to GREEN. No new picture may read as an all-clear.
- Weight stays in its own tracker (the `/fitness/progress` read has no eating-concern guard). Urges, alcohol and tension at home
  stay `data-private` and never appear on a widget or anything shareable.
