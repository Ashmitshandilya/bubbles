# Bubbles admin portal

`https://heybubbles.in/admin`: an operations console for the people listed in `BUBBLES_ADMIN_USER_IDS`. It shows whether Bubbles is healthy, which AI provider and model is actually answering, how often the chain falls back, how each API route performs, live and stored technical logs, and a small set of safe settings with an audit trail.

**Rule: observe the system, not the user.** No message, prompt, reply, symptom, medication, cycle detail, note, user id, token or address is recorded or shown. Phase 0 findings and the reviewed design are in `DESIGN.md`.

## Turning it on (owner, one time)

1. **Two-step sign-in.** Sign in at heybubbles.in, open Settings, then Account, and turn on the authenticator app. The portal only opens for a session that passed the authenticator step (`aal2`).
2. **Your user id.** In Supabase, go to Authentication, then Users, and copy your id.
3. **Render.** Add the environment variable `BUBBLES_ADMIN_USER_IDS=<your id>` (comma-separate several). With it empty, nobody is an admin.
4. **Database (recommended).** Run `supabase/migrations/20261013_bubbles_ops.sql` once in the Supabase SQL editor, then run the three verification queries at the bottom of the file. Until then telemetry lives in memory only (lost on every restart) and the portal says so. Undo: `supabase/undo/20261013_bubbles_ops_undo.sql`.
5. Open `https://heybubbles.in/admin` while signed in. Anyone else, including a signed-out visitor, sees the normal "We couldn't find that page".

## How it fits together

```
Browser /admin (app/admin)          same-origin /bubbles-api/admin/*        FastAPI
  GET /admin/me  ───────────────────────────────────────────────────────▶  middleware: _admin_gate (fresh sign-in, aal2, allow-list)
  tabs poll /admin/overview, /ai, /api, /events, /events/live, /settings      │ anything else: byte-identical 404 before routing
                                                                             ▼
                                                                         admin_api.py (router, include_in_schema=False, second lock)
                                                                             │ reads
every request ─▶ middleware ─▶ ops_telemetry.record("api")                   ▼
chat          ─▶ ops_telemetry.note(route_kind, safety_level, ai_called)  ops_telemetry: ring (5,000) ─▶ queue (2,000) ─▶ flusher (10 s)
AI attempts   ─▶ ai_telemetry.record ─▶ ops "ai_attempt"                                                   ─▶ bubbles_ops_events
final answer  ─▶ bubbles_ai._record_reply ─▶ ops "ai_reply"               ops_metrics: pure aggregation (tested)
logger.error  ─▶ ops "error"                                              admin_settings: safe settings ─▶ bubbles_admin_settings
```

| File | Role |
|---|---|
| `backend/ops_telemetry.py` | Request id and note (ContextVars), whitelisted event fields, in-memory ring, bounded write queue, daemon flusher, retention pruning, reads with paging and a 20,000-row cap. Never raises. |
| `backend/ops_metrics.py` | Pure functions: AI summary, provider/model table, highlights (minimum sample 10), fallback flow, API route table with trend, headline status. |
| `backend/admin_api.py` | `/admin/*` routes. |
| `backend/admin_settings.py` | Allow-listed settings in memory, written through to the database, every change audited. |
| `backend/ttl_cache.py` | In-process cache with a time limit, shared misses, invalidation, stats and an off switch. |
| `backend/main.py` | `_admin_gate`, `_record_api_event`, sign-in cache, chat notes, profile-sync cache. |
| `backend/ai_telemetry.py`, `ai_provider.py`, `bubbles_ai.py` | Attempt positions and error categories, provider pause after the policy gate, final answer recorded only after validation. |
| `frontend/app/admin/*` | The console (`AdminClient.tsx` shell, `panels.tsx` tabs, `kit.tsx` shared pieces, `format.ts` wording with tests). |
| `supabase/migrations/20261013_bubbles_ops.sql` | The two tables, RLS on with no policies, nothing granted to anon or authenticated. |

## Add another admin

Admins are the ids in `BUBBLES_ADMIN_USER_IDS` on Render (comma-separated, exact match). To add one: open Supabase, Authentication, Users, copy the person's UUID, append `,<uuid>` to the variable, save (Render restarts the service). They need the authenticator app switched on, because the gate asks for a two-step session. There is no in-app way to add an admin, on purpose. To remove one, delete the id the same way; the gate reads the variable on every request.

## Authorization

- **Identity:** Supabase Auth through `get_authenticated_user(..., fresh=True)`. The sign-in cache is never used for admin requests.
- **Two-step:** the token's `aal` claim must be `aal2` (read after Supabase verified the token).
- **Allow-list:** `BUBBLES_ADMIN_USER_IDS` (exact id match). Empty means nobody.
- **Where it runs:** in the HTTP middleware, **before routing**. Any refusal (no token, bad token, ordinary user, password-only session, wrong method, malformed body, unknown admin path) gets exactly the same bytes as a path that does not exist: `404 {"detail":"Not Found"}`.
- **Brute force:** a bad token on `/admin/*` still counts toward the per-address bad-token limit (`_auth_fail_limiter`).
- **Refusal audit:** counted, and at most one `admin_denied` row a minute (the reason only: no token, address or id).
- **Second lock:** the router dependency `admin_api._admin` refuses with 404 when the gate did not mark the request.
- **No cookies:** Bearer header only, so CSRF does not apply. The routes are not in the OpenAPI schema. The website never caches `/admin` reads (`app/lib/api-cache.ts`).
- **The four older operational routes** (`/ai/telemetry`, `/production/readiness`, `/models/registry`, `/privacy/security-baseline`) answered the same 404 for non-admins (owner decision 2026-10-20). They were removed in Renovation 2 Phase C: the console replaced them and no client called them.

**What is public on purpose:** the website route `/admin` exists for everyone (it answers 200 with the loading screen, then shows "We couldn't find that page" to a non-admin), and the console's code ships in the website bundle and the Android app. That reveals nothing about data: every number and every action is behind the API gate above. With `BUBBLES_ADMIN_USER_IDS` empty the gate refuses before any sign-in call.

## The one named exception: the user id on the Live page

Owner decision (mega task brief, F1): the owner sees which account made a request. Everything else about the design stays: `observe the system, not the user`. How it is kept narrow:

- `uid` is a top-level field on `api` and `ai_attempt` events in the **in-memory ring only** (5,000 events, then it is gone). It is never in `data`, never in the write queue, never in `bubbles_ops_events`, never in a log line, and not in `ops_rollups_daily`.
- Only `GET /admin/live` (and its alias `/admin/events/live`) returns it, and only to a session that passed the admin gate. `/admin/events`, `/overview`, `/overall`, `/usage` and every internal reader (`ops_telemetry.recent` without `with_uid`, `memory_events`) strip it.
- `bind_user` accepts only a UUID-shaped string; anything else is ignored.
- Messages, prompts, replies, symptoms and notes still never appear anywhere. The privacy notice says it in one line (operations monitoring).
- Tests: `tests/test_admin_overall.py`, `tests/test_admin_negative.py`.

## The Overall page and the hourly rollup

`ops_rollups.py` turns each completed hour of raw events into additive counters in `ops_rollups_daily` (day, dimension, key, count; RLS on, no client policy; migration `20261016_bubbles_ops_rollups.sql`). The watermark (`_state / events_through`) moves in the same upsert as the counters, so a crash neither loses nor double counts an hour, and running it twice changes nothing. It runs lazily when the Overall page is read for 7d, 30d or all (at most every 10 minutes per process, never blocking a second caller) and from the cron call below. Before the migration is applied the page counts the events still held and says so.

**Cron contract (for the push/keep-awake job, lane L8):** call `ops_rollups.run_rollups(db)` (db = `supabase_client.supabase`, or `None` to use it) from the same authenticated cron endpoint, once an hour. It never raises and returns `{"status": "ok" | "idle" | "skipped" | "not_set_up" | "error", ...}`; log only the status word. It does at most 72 hours per call, so a long gap catches up over several calls. Known ceiling: the watermark is read and written without a compare-and-swap, so two server instances rolling up at the same moment could double count an hour; Render free runs one instance.

## Telemetry events

One table, `bubbles_ops_events(id, at, kind, request_id, data jsonb)`. `data` may only hold these keys (anything else is dropped in `record()`):

| kind | fields |
|---|---|
| `api` | method, route (template such as `/partner/{token}`, or `unmatched`; never the raw path or query), status, latency_ms; chat adds route_kind, safety_level, ai_called (fixed value lists only) and the numbers `stage_pre_ms`, `stage_ctx_ms`, `stage_rag_ms`, `stage_ai_ms`, `stage_post_ms` (see below); a streamed chat turn adds `stream_first_ms` (time to the first checked sentence, a number) and `stream_replaced` (true or false: the finished reply differed from what was streamed) |
| `ai_attempt` | provider, model, position (1 = first tried), outcome (`success`, `error`, `timeout`, `budget_spent`, `invalid_json`), error_category, latency_ms, token counts (`input_tokens`, `output_tokens`, `total_tokens`, `cached_tokens`) |
| `ai_reply` | outcome (`answered` or `degraded`), provider, model, attempts, fallback_used, total_ms. Written only after the answer passed validation. |
| `error` | category (auth, authorization, validation, rate_limit, database, rag, ai_provider, timeout, network, cache, internal), component, route, error_class, severity. Never the message. |
| `audit` | action, target, old, new, outcome, actor (the administrator's id; operators are not health-data subjects), reason (what the administrator typed for a settings change, at most 120 characters) |
| `funnel` | step: one of a fixed list (`core`, `extras`, `later`, `completed`, `under_18`). A count of people reaching a first-run setup step, never an answer. Needs `20261016_bubbles_ops_funnel.sql`; until then it stays in memory. |
| `inspector` | the daily look over people's logs. `event`: `batch` (whole-number counts: `people`, `inspected`, `skipped`, `over_budget`, `failed`, `items`, `pushed`, `duration_ms`, and `tripped` and `partial` as 0 or 1), `feedback` (`action`: `useful`, `later`, `fewer`, `answered`; `item_kind`: `insight`, `question`, `nudge`, `milestone`, `care`, `review`) or `canary` (two whole numbers from the nightly synthetic run: `canary_people`, `canary_false`). Never a person, a value or a word of an item. Needs `20261208_bubbles_ops_inspector.sql`; until then it stays in memory. The Insights tab charts it. |
| `client` | code: one of a fixed list (`render_error`, `unhandled_rejection`, `chunk_load_failed`, `api_unreachable`, `sign_in_refresh_failed`, `stream_fallback`), sent by the website or app to `POST /telemetry/client`. Same migration. |

The portal's own `/admin/*` requests are not recorded as traffic. Retention: technical events `telemetry_retention_days` (default 14, settable 1 to 90), funnel and inspector rows 90 days, audit rows 365 days, pruned at most hourly.

**Where a chat turn spends its time.** The five `stage_*_ms` numbers on a `/chat` event (numbers only, from a fixed list of names, each 0 to 600,000; text is refused): `pre` = sign-in checks to the safety gate (conversation, saving the message, understanding it), `ctx` = reading the person's own context, `rag` = the evidence lookup, `ai` = waiting for the model, `post` = checking and saving the reply. `ctx` and `rag` run side by side, so their sum can be more than the request's own time. The AI summary (`/admin/ai`, `/admin/overview`) carries p50 and p95 per stage as `stage_ms`. `/chat/stream` events carry only `stage_pre_ms` (the stream's event is written when the stream opens). Cost is never stored in an event; see Cost below.

**Request id:** every response carries `X-Request-Id` (8 hex). The same id appears on the request's events and on log lines, so a user-reported failure can be traced in Logs without any content.

## How Bubbles answers

1. **Safety first, no model.** The safety engine reads the message before anything else. Emergencies, corrections, clarifications, daily logs, fitness, small talk and follow-ups to a safety reply are answered with fixed or rule-built text and never call a model.
2. **Otherwise, with the person's yes to outside AI** (Settings), the reply is written by the first model that answers: **Gemini** (`gemini-3-flash-preview`, minimal thinking, 900 output tokens, 9 s per call), then **Groq** (`openai/gpt-oss-20b`), **NVIDIA** (`nvidia/nemotron-3.5-lightning-30b-a3b`), **Mistral** (`ministral-14b-latest`). One 50 s budget covers the whole chain and one retry on 429, 5xx or timeout. The keyless pool is off and paid AI is off.
3. **If nobody answers** the person gets the fixed calm fallback and what Bubbles understood is still saved.
4. **After the model:** the reply is checked (no doses, no source names, no verdicts, urgent replies keep their call to act today) before it is saved and shown.
5. **Allowlist asymmetry:** Groq, NVIDIA and Mistral models must be on `FREE_MODEL_ALLOWLIST`; the Gemini model is read from `GEMINI_MODEL` and is not checked. Use a free-tier key.

## Cost, usage and people (`GET /admin/usage`)

Everything here is counts and rates, worked out when the page is read. **Cost** = tokens x the published price, per provider and model: while paid AI is off every model shows `$0, free tier` (with `if_paid_usd`, what the same tokens would cost at the published price where one is known); a model with no name or no price row shows `unknown`, never free. **Usage** = safety tiers per day (GREEN, AMBER, RED), the mix of reply kinds, the share answered by a model versus fixed text, how often a consent question was needed, fallback, degraded and timeout rates, which routes are used (successful calls only), the first-run funnel, and the app-problem codes. **People** = distinct people who sent a message in the last 1, 7 and 30 days and new profiles in the last 7 and 30 days, as integers only (`ops_usage.py`; reads at most 20,000 message rows and says `capped`).

## "Who is actually answering?"

- **Answered share** comes from `ai_reply` events (validated answers only). Attempts that returned unusable JSON are recorded as `invalid_json`, not as answers.
- **First-choice rate** is the share of a provider's attempts made at position 1.
- **Fallback flow** follows the order read from the code: Gemini, then `ai_provider.AUTHENTICATED_PROVIDERS` (Groq, NVIDIA, Mistral). For each step it counts how many replies reached it, were answered there, or were passed on, plus how many ran out (the calm fallback message).
- **Highlights** (gives most answers, most reliable, slowest by p95, fails most) need at least 10 calls. Below that they say "Not enough data yet".

## Safe settings

Every setting is typed, has bounds the server enforces (a value outside them is refused with 422 and the refusal is audited), a default, and a **reason** (3 to 120 characters) that is stored with the audit row (who, when, old value, new value, why). `POST /settings/rollback` puts a key back to the value before its last change (itself audited). The console shows each setting's history, and, for the three that change what people see, a **preview** of the effect before saving. Only keys in `admin_settings._spec()` can be edited.

| Key | Values | Effect |
|---|---|---|
| `inspector_enabled`, `inspector_batch` (10 to 1,000 people) | on/off, number | Pause the nightly look, or limit how many people one run handles. |
| `inbox_items` (1 to 3 a day) | number | Items written per person per day. A care item still wins a slot. |
| `link_gate_t` (3.6 to 6.0) | number | How clear a link must be before it is said. **Stricter only**: it cannot go below the shipped 3.6. |
| `flag.inbox_for_you`, `flag.inbox_push` (0 to 100%) | percent | Share of people who get the For you section or the daily push. Chosen by a stable hash of the person, so people stay in or out as the number moves (`feature_flags.py`). |
| `kind_paused.<insight, question, milestone>`, `wording_paused.<key>` | on/off | Kill switch for a whole kind or one fixed wording (the Wording tab). Care items (a symptom that keeps coming back) cannot be paused. |
| `inbox_push_per_week` (0 to 3), `push_daily_cap_default` (0 to 20), `quiet_hours_start/end` | numbers, 24 h time | Defaults for people who have not chosen their own. |
| `alerts_push` | on/off | Send the owner's own phone one fixed message when an alert turns on. |
| `provider_paused.<Gemini, Groq, NVIDIA, Mistral>` | on/off | Skips that provider. Applied after the policy gate, so it can only remove a provider, never add, reorder or reach the keyless pool. All paused = the calm fallback message. |
| `cache_enabled.<name>`, `cache_ttl.<name>` | on/off, seconds | Turns a server cache off (and empties it) or sets how long it keeps entries, within a bound per cache. |
| `telemetry_retention_days` (1 to 90) | number | Prune age for technical events. |
| `maintenance_banner` | one fixed notice, or none | A fixed-wording notice at the top of Today. |

Not editable from the portal: secrets, safety rules, clinical constants, consent wording, sign-in providers, RLS, DNS, billing, model allow-lists, the paid and keyless switches. Settings live in one process (DEPLOY.md: one Render instance).

## Insights, Insight lab, Wording, Owner to-do and Alerts (Phase A)

**The privacy rule for all of it: numbers about groups of at least 20 people, never one person's health data, user id or words.** A cell with fewer than 20 people behind it is returned as `{suppressed: true}` with no counts; a rate needs 20 reactions and always comes with a 95% interval (Wilson); responses carry no ids and no free text (a test walks every response for both).

- **Insights** (`GET /insights?range=24h|7d|30d`): the nightly look (runs, people, failures, items), the **false-insight canary** (every night, after the nightly look, the real daily look runs on 200 generated people with nothing planted; any link or change it reports is false; an alert above 5%), what people did with items by kind and by area, phone notifications (sent, opened Today the same day, opted out; Bubbles does not track taps), and how right the learning loop's guesses are per link. Cached for ten minutes.
- **Insight lab** (`GET /lab/personas`, `POST /lab/run`): generated people with a known truth (`inspector_personas.py`); shows what Bubbles would say, and what it would say with a proposed setting beside the one in force. Saves nothing.
- **Wording** (`GET /wording`): every fixed wording with where it is used and how often it was found useful; the kill switches are settings (`kind_paused.*`, `wording_paused.*`).
- **Owner to-do** (`GET /todo`): migrations not yet applied, missing server settings and scheduled jobs that are not running, each checked live; names only, never values. Built from `schema_status.KNOWN`.
- **Alerts** (`GET /alerts`): plain rules over technical numbers (database, providers, error rate, nightly look, canary) shown above every tab, and optionally as one fixed phone message (`notify`, run by the cron; it names no rule, person or number).

Deferred: the Learning tab (it needs Phase L) and the gaps queue.

## Endpoints

All routes are under `/admin`, admin only, and absent from the schema. Ranges are `15m, 1h, 6h, 24h, 7d, 30d`. Lists are paged (at most 200) and report `capped` when the 20,000-row read cap was hit.

| Route | Purpose |
|---|---|
| `GET /me` | environment, commit, start time, storage mode, chain order with pause and key flags, refresh interval |
| `GET /overview?range=` | headline (`ok`, `warn` or `fail` plus plain reasons), a 5-minute `now` block, system components, AI/API/error totals, cache stats |
| `GET /ai?range=` | provider/model table, highlights, chain, fallback flow |
| `GET /api?range=` | per-route table with 12-bucket trend |
| `GET /events?kind=&provider=&outcome=&status=&route=&request_id=&before=&limit=` | log explorer with cursor paging (`before` is the `at` of the last row) |
| `GET /events/live?after=&process_started_at=` | events after a cursor from memory; flags a restart or a gap |
| `GET /live?since=<cursor>` (same as `/events/live?after=`) | the Live page: events after a cursor from memory, newest last, **with `uid` on `api` and `ai_attempt` events** (see the named exception below); `restarted` and `gap` flags |
| `GET /overall?range=1h\|24h\|7d\|30d\|all` | the Overall page: totals, per-model rates and latency, per-stage latency, funnel, retention, consent rates, safety by day, community and push counts. Counters come from `ops_rollups_daily` (durable) plus raw events after the watermark |
| `GET /usage?range=` | usage counts, cost at read time and active-people integers (see above) |
| `GET /settings`, `PUT /settings {key, value, reason}` | safe settings with bounds, defaults and last change |
| `POST /settings/rollback {key, reason}`, `GET /settings/history?key=`, `POST /settings/preview {key, value}` | undo the last change, the key's audit trail, the effect of a change before saving |
| `GET /insights?range=`, `GET /wording`, `GET /todo`, `GET /alerts` | the Phase A tabs (groups of 20 or more only) |
| `GET /lab/personas`, `POST /lab/run {persona, ...}` | the Insight lab |
| `GET /audit?range=` | admin actions and sampled refusals |
| `POST /cache/clear` | clears every server cache (audited) |

## Testing

- `backend/tests/test_admin_portal.py` covers Sir Noah's acceptance conditions 1 to 14: the uniform 404, bad tokens counted, sampled refusal audit, aal2 and an empty allow-list, the field allow-list (privacy), failure isolation with RED unchanged, memory-only mode, sign-in cache rules, consent invalidation, provider pause rules, settings audit, validated-answer attribution and error categories, the migration's locks, paging and the cap.
- `backend/tests/test_ops_metrics.py` tests every aggregation, plus the bounded queue, flush and prune.
- `backend/tests/test_ttl_cache.py` tests the cache.
- `frontend/app/admin/format.test.ts` tests wording, units, view parsing and the live merge. `app/lib/api-cache.test.ts` checks that `/admin` is never cached.
- Local look: `BUBBLES_PREVIEW=1 python backend/preview_server.py`, plus the frontend with `NEXT_PUBLIC_UI_PREVIEW=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:8001` on port 3100, then open `/admin`. The demo person is an admin there only.

## Limits (known, deliberate)

- Aggregation reads at most 20,000 rows per range and aggregates in Python (`ponytail:` in `ops_telemetry.py`). Upgrade path: an SQL summary function.
- Live view is polling (every 5 s while the tab is visible): there is no SSE or WebSocket on the free plan.
- One process: settings, caches and the live ring are per process. With several instances the settings would need reloading and the live view would see one instance.
- Restarts on the free plan empty the live ring; stored history survives once the migration is applied.
- Invalid JSON from one fallback provider still ends the chain (unchanged behaviour, out of scope here; it is now visible as `invalid_json` in the portal).
