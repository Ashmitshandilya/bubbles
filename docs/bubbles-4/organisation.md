# Bubbles 4.0: how the app is organised

Decided 2026-12-26 by the research and design lead, from the owner's brief ("not just weird sections put there to click and explore").
Applies to the web app and Android 4.0. URLs stay as they are; only where things are reached from changes.

## The one idea

**Everything in Bubbles is made of days.** You tell Bubbles about your day, Bubbles answers "why today?", and your days add up into
something you can read. Every screen is one of those three, or a tool you chose.

## Five places

| Place | Question it answers | Route |
|---|---|---|
| **Today** | How am I today, and why? | `/dashboard` |
| **Days** | What has been happening to me? | `/insights` (label changes, URL stays) |
| **Tell** (centre button) | Here is what happened. / I want to talk. | `/companion` |
| **Spaces** | The tools I chose. | `/spaces` (new) |
| **Me** | My account, choices and what Bubbles knows. | `/profile` |

Phone: tab bar with Tell raised in the middle. Computer: the same five in the top bar. The hamburger menu goes (Spaces and Me hold
everything it held). Search (Ctrl+K), the bell and the day/night switch stay in the header. Nobody sees a space their setup hides.

### Today: one answer, one next step, today at a glance
1. Greeting and the **Why today?** answer (the hero, unchanged logic).
2. **One** next thing (the top item from the inbox, "worth a look", coming visit or wind-down). Never a list; "1 more" opens the rest.
3. **Today's lanes**: sleep, mood, water, movement, meals (plus cycle day when visible). A filled lane shows its value; an empty one
   says "not logged" and one tap logs it in place. This replaces the free-text box, "Log in a tap" and "Saves you a tap".
4. **Last 7 days** as a small ribbon that opens Days.

The seven folds leave Today: Patterns, Your week, Your body clock and Body map go to Days; Blood test ideas to Care; "What Bubbles
picked up from chat" to Me > What Bubbles knows; Coming up into the one next thing; Whole health's links into Spaces.

### Days: your data, asked as questions
See `data.md`. Top: the month ribbon. Below: question chips ("Am I sleeping enough?", "When do headaches happen?", "What moves
together?"), each opening its view. Then the week and month reviews, small tests, body map, body clock, year in colour and Wrapped
(in season). "All trackers" (`/health`) is a link at the top right.

### Tell: logging and talking are one act
Talk opens with a tray above the box: Sleep, Mood, Water, Food, Symptom, Move, Period, and the person's own one-tap shortcuts.
Typing "slept 6h, headache" works as it does now. What was saved shows as chips under the message ("Sleep 6 h · Undo"), using the
existing save, ask and remove rules (nothing that asks today saves by itself). "Heart-to-heart" stays as the second thread mode.

### Spaces: live rooms, not a link list
A short column of rooms, the person's own first (Cycle if visible, else Quit, else Mind). Each shows **one true live line** and one
action: "Day 14 · Log period", "Next visit Tuesday · Prepare", "12 calm minutes this week · Breathe". No data, no invented line.
Rooms: Cycle, Mind (with mood), Calm, Quit, Fitness, Care (with medicines, labs, reports, visits, conditions, allergies), Family,
Orbit (with partner sharing), Community. Rooms not used yet sit under "Also here", one line each.

### Me: grouped rows, no pill cloud
You (setup, Stars lens) · What Bubbles knows (understanding, memory, chat signals) · Reminders · Privacy (choices, partner sharing,
export) · Settings · Invite a friend · Sign out.

## Where every current page goes (nothing is removed)

| Today reached from | Page | 4.0 home |
|---|---|---|
| Track tab, tabs | `/health` | Days > All trackers; Tell tray "More" |
| Track tabs | `/sleep` `/hydration` `/symptoms` `/eyes` `/vitals` `/weight` `/activity` `/nutrition` `/mood` | tap a lane or chip on Today or Days |
| Track tabs | `/calm` | Spaces > Calm |
| Patterns tabs | `/insights`, `/body` | Days |
| Menu | `/orbit/*`, `/partner` | Spaces > Orbit |
| Menu | `/mind` `/quit` `/cycle` `/fitness/*` `/community` | Spaces |
| Menu | `/care` `/medications` `/conditions` `/allergies` `/labs` `/reports` `/visits` | Spaces > Care |
| Me tabs | `/family/*` | Spaces > Family |
| Me tabs | `/settings` `/notifications` `/profile/*` `/privacy-choices` | Me |
| Today, Me | `/wrapped` | Days (in season) |

Rules: every page above is reachable in two taps from the tab bar; a test asserts it (extend `scripts/renovation-check.mjs`).
Sub-page tabs stay inside a room. Onboarding, safety, legal and public pages do not change.
