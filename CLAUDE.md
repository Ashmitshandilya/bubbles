> **Read [DECISIONS.md](DECISIONS.md) first** for the standing rules and the log of what changed and why. Update it in the same PR as any notable change.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project purpose

Bubbles is a chat-first longitudinal health-intelligence prototype. It combines structured health observations, deterministic safety triage, evidence retrieval, memory, AI routing, and a responsive single-page UI. It is not a diagnostic engine: intelligence and recommendations must preserve uncertainty and must not replace a clinician.

The repository is a two-service project:

- `backend/`: FastAPI API, deterministic health reasoning, Supabase persistence, RAG, AI routing, and pytest coverage.
- `frontend/`: Next.js 15 / React 19 client with Tailwind CSS 4.
- `supabase/migrations/`: chronological PostgreSQL/Supabase schema and RLS migrations.
- `docs/`: the clinical review packet, schema proposals and brand image.

The backend is currently a large endpoint coordinator (`backend/main.py`) that composes many focused analysis modules. Read those modules when an endpoint's behavior is not obvious from its response shape.

## Common commands

Use `rtk` directly for token-optimized meta commands. The Claude Code hook rewrites ordinary commands through RTK.

```bash
rtk gain
rtk gain --history
rtk discover
rtk proxy <command>
```

If `rtk gain` reports `command not found`, verify that the intended Rust Token Killer installation was selected rather than another package with the same name.

### Backend

From the repository root:

```powershell
cd backend
.\venv\Scripts\python.exe -m pytest tests
.\venv\Scripts\python.exe -m pytest tests\test_safety_engine.py
.\venv\Scripts\python.exe -m compileall main.py
.\venv\Scripts\python.exe -m uvicorn main:app --reload
```

The Windows launcher installs frontend dependencies and starts both services:

```powershell
.\start_bubbles.ps1
```

or:

```bat
start_bubbles.bat
```

The launcher expects the Python virtual environment to exist and runs FastAPI on `127.0.0.1:8000`.

### Frontend

```powershell
cd frontend
npm ci
npm run lint
npm run build
npm run check:perf   # after build: JavaScript per page and landing images/models against perf-budget.json
npm run dev
```

The frontend is a client-rendered Next.js app. Its main dashboard is `frontend/app/page.tsx`; do not assume standard Next.js file conventions or older Next.js APIs. `frontend/AGENTS.md` is generated and re-added by `next dev`; preserve its `BEGIN:nextjs-agent-rules` / `END:nextjs-agent-rules` block. Before changing Next-specific code, read the relevant guide under `frontend/node_modules/next/dist/docs/` and heed deprecation notices.

### Database

Apply `supabase/migrations/*.sql` in filename order. For an existing Supabase project, reconcile the live schema before applying migrations rather than assuming the prototype schema matches production.

### Renovation safety net

`frontend/scripts/renovation-check.mjs` (`npm run check:renovation`) is the check every Renovation 2 phase runs before and after (plan:
`docs/renovation-2/PLAN.md`; baseline numbers: `docs/renovation-2/BASELINE.md`). It starts nothing: run the preview pair first
(`BUBBLES_PREVIEW=1 python backend/preview_server.py`, then `NEXT_PUBLIC_UI_PREVIEW=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:8001 npx next dev -p 3100`,
both on a fresh start so the setup flow can run). It runs seven flows (finish setup, log, edit and remove a weight, chat reply, RED fixed copy,
Safe Harbor help sheet, consent toggle, sign out), then every route in `app/**/page.tsx` at 1440x900 and a Pixel 7, failing on any console
error, page error, failed request, 4xx/5xx, or a page that never reaches network idle. Screenshots and a report go to the ignored
`frontend/.renovation-check/`. `--only=flows|routes`, `--route=/care`, `BUBBLES_CHROMIUM=<binary>` for a Chromium outside Playwright's install.
Accepted findings live in `scripts/renovation-check.allow`, one reason each; a new finding is a bug, not a new line.

## Environment configuration

Backend secrets and policy flags live in `backend/.env`:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `BUBBLES_FRONTEND_ORIGINS` — defaults to localhost HTTP origins and is used by FastAPI CORS middleware
- `ALLOW_PAID_AI` — defaults to `false`
- `ALLOW_KEYLESS_AI` — defaults to `false`
- `ALLOW_KEYLESS_HEALTH_DATA` — defaults to `false`
- `AI_REQUEST_TIMEOUT`, `AI_MAX_RETRIES`, `AI_RETRY_BACKOFF_MS`
- Optional verified free-provider credentials/models listed in `backend/.env.example`

Frontend variables live in `frontend/.env.local`:

- `NEXT_PUBLIC_API_URL` — defaults in code to `http://127.0.0.1:8000`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The frontend must not silently contact placeholder Supabase credentials. `frontend/lib/supabase.ts` currently creates a client with placeholder fallback values; the login page checks `isSupabaseConfigured`, but the dashboard must also gate Supabase-backed initialization and display a configuration error instead of attempting auth/database calls.

Never commit `.env` files, real health records, API keys, `node_modules`, `.next`, caches, or generated bytecode. The repository's ignore rules exclude these artifacts.

## Backend architecture

### Entry point and HTTP surface

`backend/main.py` owns FastAPI app construction, CORS/security headers, authentication, endpoint registration, and orchestration. Its major areas are:

- `/health` — unauthenticated service health.
- `/chat` — authenticated, backend-owned conversation persistence and response generation.
- `/chat/feedback` — thumbs up/down on a saved Bubbles reply (POST to rate, GET `?message_ids=` to read back). One signed `doc_store` document per reply with a fixed reason list and no free text; owner-checked, no schema change.
- `/profile`, `/memory/diagnostics` — identity and memory surfaces.
- `/family/*` — notes for a parent or other older relative (consent `family_care`): people, entries, questions, medicines, dose ticks and the doctor summary. Kept apart from the carer's own data.
- `/intelligence/longitudinal`, `/intelligence/body-systems`, `/intelligence/suggestions`, `/intelligence/recent-queries` — bounded health-analysis views. The brief and living-map reads that Today needs are plain functions (`intelligence_brief`, `living_signal_map`) called by `GET /today`, not routes.
- `/insights/weekly`, `/patterns/analyze` — longitudinal summaries. `/me/reviews`, `/me/experiments`, `/me/shortcuts/{id}` — reviews, small tests on yourself, one-tap logs (Phase I2).
- `/rag/search` — evidence retrieval.
- `/health-events/*/confirmation` — explicit user confirmation (promotion to memory happens in `memory_promotion.py` from there). `POST /health-events/{id}/undo` takes back something chat saved by itself (`event_policy.AUTO_TYPES` only): its tracker row, record row and memory, once (`chat_copy.undo_saved`).
- `/companion/daily` — personalized daily context.
- `/medical/summary`, `/doctor/prepare` — care-preparation views.
- `/admin/*` — the admin portal API (`admin_api.py`; Phase A adds Insights, Insight lab, Wording, Owner to-do, Alerts and typed, audited, rollback-able settings, all counts of 20 or more people), gated in the middleware by `_admin_gate` before routing (fresh sign-in, two-step `aal2`, `BUBBLES_ADMIN_USER_IDS`); everyone else gets the same 404 as a missing path. See `docs/admin/README.md`.

The API convention is a Bearer access token on protected routes, JSON request bodies where state or a window is supplied, bounded `days` values, and FastAPI validation errors for malformed input. Keep request windows bounded and preserve explicit `status: "success"` responses for UI normalization.

### Authentication and persistence

`backend/supabase_client.py` is the server-side Supabase client. Protected endpoints authenticate with `supabase.auth.get_user(token)` and scope queries to the authenticated user. The trusted backend writes canonical health and chat data; browser clients must not write AI-derived health records.

`backend/main.py` provides:

- `_ensure_conversation` for owner-scoped conversation resolution.
- `_persist_chat_message` for the single backend-owned chat-message persistence path.
- `client_message_id` idempotency for retries.
- `_get_user_health_events` and `_bounded_events` for bounded event reads.

Chat persistence is backend-owned. The browser sends the optional conversation ID and a client-generated idempotency key. A reused key with different content must return a conflict rather than silently changing the logical message.

### Safety and AI routing

`backend/safety_engine.py` is deterministic and runs before generative AI. RED is a hard gate: urgent responses are generated without sending the message or health context to a provider. AMBER routes to cautious guidance without diagnosis or false reassurance. GREEN is not proof that no emergency exists.

`chat_limits.py` holds the per-person limits (messages a minute, AI replies a day) and `safety_comes_first`: any new limit must ask it, so a safety message is never held back. `scope_guard.py` turns away maths, code and homework without a model (after every safety route) and replaces a model reply holding code or its instructions; add both a turned-away and a let-through case to `tests/test_chat_guardrails.py` when changing it.

`backend/ai_provider.py` implements the free-provider allowlist and provider error handling. `backend/ai_orchestrator.py` holds the price table and cost estimates (`ops_metrics` reads them). The default policy is `$0 AI`: paid routing and keyless routing are disabled, and keyless health-data routing is disabled. Do not enable paid or keyless health-data routing without explicitly revisiting policy, privacy, and provider terms.

### Operational telemetry and caches

`ops_telemetry.py` records metadata-only events (api, ai_attempt, ai_reply, error, audit, inspector) with a per-request id; `record()` drops any field not on its kind's allow-list and never raises, and a daemon thread writes them to `bubbles_ops_events` (memory-only until that migration is applied). Never add message text, prompts, replies, user ids, raw paths or error messages to an event. `ttl_cache.py` holds the server caches (sign-in 30 s, consent 5 min, profile-sync flag 1 h); any new cache must be user-scoped or hold no user data, and must define its invalidation. Admin-editable settings are only those in `admin_settings._spec()`.

### Phone notifications and Firebase

`push_fcm.py` sends phone reminders to the Android app through Firebase Cloud Messaging (HTTP v1 with `google-auth`; no
`firebase-admin`). It is dormant until `FIREBASE_SERVICE_ACCOUNT_JSON` is set; it then starts a background sweep that creates due
reminders for people with a phone registered. It sends only with the "On this phone" switch on **and** a consent-log yes for
`push_notifications`, and only `notifications.sanitise` text. Device tokens are signed `push_device` documents (one owner per
phone). The Android app is `native/` (`docs/ANDROID.md`). Never add Firebase/Google Analytics. See
`docs/FIREBASE.md`.

### Health data and reasoning

The event pipeline is split across focused modules:

- `health_event_pipeline.py` prepares LLM-proposed events.
- `health_event_projection.py` projects confirmed events into canonical structures.
- `context_engine.py` builds user context.
- `memory_*.py` handles explicit facts, L0-L4 memory levels, knowledge graphs, and diagnostics.
- `pattern_engine.py`, `weekly_insights.py`, `health_state_engine.py`, `learning_engine.py`, and `longitudinal_health_analysis.py` produce bounded observations and trends.
- Domain modules cover nutrition, cycle, sleep, fitness, body systems, medical records and doctor preparation. (The early "batch" analysers for medications, wellbeing, interventions, FHIR, the digital twin and the agent were removed in Phase C: nothing but their own routes and tests used them. A new analyser is wired into a route, `/today` or the chat pipeline in the same change, or it is not added.)

The LLM proposes health events; the backend validates and persists them. User confirmation controls promotion from extracted events to persistent memory. Missing data must be surfaced as a gap, not interpreted as healthy.

**Association engine** (links between what a person logs): `correlation_core.py` (Spearman, permutation p, Benjamini-Hochberg, never causal) -> `association_insights.py` (`PAIRS` is a short curated list of links with fixed wording; one false-discovery correction covers all of them, so every added pair makes the engine stricter) -> `association_loader.py` (loads sleep, mood, activity, drinks, food, symptoms, heart rate and cycle phase as daily series; missing is never zero; 30-minute in-process cache). It serves `GET /wellness/associations` and feeds at most three derived sentences into chat context via `chat_block()`, which never waits: a cold cache is warmed in the background for the next message. To add a link: add a row to `PAIRS` (and a series to the loader if needed), then a test.

### Renovation modules (2026-10, see DECISIONS.md)

- **Safe Harbor** (`safe_harbor.py`): runs inside `chat_pipeline.analyze_turn`; partner or family violence at tier 2 and up is answered by fixed copy and never reaches a model. `locale_support.py` picks the helplines by country and gender.
- **Person Model** (`person_model.py`, `understanding_api.py`): explainable traits with evidence and confidence in a signed `person_model` document; `GET/PUT/DELETE /me/understanding`. A trait is used in a prompt only when confidence is 0.6 or more and it has at least 1.0 of non-prior evidence, so a prior (a gender, a country or a Stars-lens hint) can never decide anything alone.
- **Orbit** (`orbit.py`, `orbit_knowledge.py`, `orbit_weather.py`, `name_privacy.py`): relationship support behind `/orbit/*`; chat `mode: "orbit"` is the Heart-to-heart thread (the history list returns `mode`). Names are replaced by role tokens before a prompt leaves the server. Nothing one partner writes reaches the other; the partner weather uses only a yes or no for a heavier week.
- **Today bundle** (`GET /today`, `today_brief.py`): the one call Today makes; parts fail alone as null; health events are read once per request (`_EVENT_MEMO`).
- **Body clock** (`body_clock.py`, `body_clock_api.py`, `GET /me/body-clock`, `PUT /me/body-clock/prefs`; `components/body-clock`): chronotype from logged bedtimes and wake times (free-day mid-sleep with the sleep-debt correction), in words; under 14 timed nights or 4 free-day nights it is a gap and the setup answer never sets the word. Evals: `tests/eval/body_clock_sleepers.py`.
- **Fitness readiness** (`fitness_readiness.py`): words and reasons, never a score; shown on `/fitness/summary`.
- **Talk planning and thread memory** (`talk_plan.py`, `thread_note.py`, `thread_api.py`, `soft_start.py`, `orbit_match.py`): inside `_chat_respond`, relationship and mind turns get a `Plan` (need: vent, understand, skill, draft, decide; stage; moves) before the model writes, never on a safety, Safe Harbor or local-answer turn; `ChatRequest.need` carries the chip ("listen", "think", "say"), which sticks with the talk; the finished reply goes through `talk_plan.finish` (one question, no verdict or label, the fixed balance line first when a label or a side was asked for, no statement about a person the user judged). A model may return `thread_note` (60 words); `thread_note.clean` masks names and drops verdicts and instructions, a rules-only note is the fallback, and the person reads, edits and forgets it through `GET/PUT/DELETE /me/talk/{id}`. `soft_start.check` backs `POST /orbit/soft-start` (no model, no score). `orbit_match` ranks cards by meaning from `data/orbit_examples.jsonl` (to add a card: add it to `orbit_knowledge.json`, at least six labelled examples to the examples file, and a negative or two). The inspector reads the thread documents for one follow-up after a hard talk and a recurring pattern (`talk_follow_candidates`, `pattern_candidates`). Evals and numbers: `docs/renovation-2/PHASE_O_EVALS.md`, `tests/test_talk_evals.py`.
- **Quit support** (`quit.py`, `quit_safety.py`, `quit_talk.py`, `quit_api.py`, `/quit/*`, consent `quit_support`; web `app/quit/*`, `app/lib/quit.ts`): signed `quit_prefs`, `quit_plan` and `quit_log` documents (one log per habit per month); no reset and no "days since", a day with no check-in is a gap, every sentence is fixed and in the clinical packet (`SHAME_WORDS` are linted). Alcohol withdrawal danger signs are RED (`alcohol_withdrawal`). Talk route `quit` answers an urge, slip or porn message without a model. Only those four modules name the documents (a test enforces it); urge series never reach chat (`association_insights.PRIVATE_SERIES`). Eval: `tests/eval/quit_cases.jsonl`.
- **Playbook** (`playbook.py`, admin tab `app/admin/panels-playbook.tsx`): consent purpose `improve_bubbles`; de-identified replies to plain app questions only; 20 distinct people make a draft; the owner approves; migration `20261101_bubbles_playbook.sql` is applied by the owner (until then every Playbook function does nothing).
- **Stars lens** (`stars_astro.py`, `stars_lens.py`, `data/cities.json`, `data/stars_traits.json`, routes under `understanding_api.py`): opt-in traditional lens from a birth date, optional time and a bundled city; each word is checked against the Person Model; withdrawing the consent deletes the birth details and the hints it added.
- **App lock** (`app_lock.py`, `app_lock_api.py`, `/me/app-lock/*`; web `components/AppLock.tsx`, `app/lib/app-lock.ts`, `app/lib/webauthn.ts`): opt-in per device in Settings > This device. After 1, 5 or 15 minutes out of sight a modal lock screen asks for the device's own fingerprint, face or PIN (WebAuthn, platform authenticator, user verification required). The server checks the signature (`webauthn` 3.0.1, pinned) and keeps only public keys in signed `webauthn_cred` documents (max 5 per person); challenges are in memory, one use, 5 minutes; 5 wrong tries in 10 minutes pause it (429). The lock screen always shows the crisis numbers (`LockHelp`). It is a screen lock, not encryption, and never touches the session or the admin `aal2` gate. The setting lives in this browser only (`bubbles.app-lock`). Passkey sign-in is Supabase Auth's own, behind `NEXT_PUBLIC_PASSKEYS=1` (`lib/passkey.ts`, login page, Settings > Account). The Android lock is a later phase.
- **Own Brain** (`brain.py`, `data_answers.py`, `knowledge_cards.py`, `companion_voice.py`, `brain_facts.py`, `brain_stats.py`): routes `own_data`, `knowledge`, `companion` are decided in `chat_pipeline.route_turn` only after every safety route, answered without a model, stored with `metadata.brain.key`, and learned from per person (thumbs). To add a local answer: add a labelled case to `tests/eval/make_own_brain_cases.py` first, then the detector; the eval test must still show zero wrong local answers. Plan: `docs/OWN_BRAIN_PLAN.md`.
- **Why today** (`why_today.py`, `why_api.py`, `GET /me/why`; brain route `why`): "Why do I feel like this today?" from the person's own logs, deterministic and $0. Today against their usual, day counts of what went with the feeling before (never a cause; thresholds at the top of `why_today.py`, held by a noise test), gaps, one step. Today's and yesterday's symptom logs are triaged first. To add a signal: add a `Signal` row (and load its series in `why_api`), then a test.
- **Saving from chat** (`paragraph_extras.py`, `event_policy.py`, `event_autosave.py`): a long message is read by rules into events (the parts that only ask a question are dropped first, `daily_log_parser._told`, so a question never saves anything); `event_policy.decide` says "auto" (saved at once, only rule-extracted plain items in normal range) or "ask" (symptoms, fever, injury, medicine, period, abnormal vitals, model proposals, a second sleep/weight/mood that day); `event_autosave` confirms the auto ones, words the reply, marks tension days (`orbit_tension`, no words kept) and nudges once when saving from chat is off. Remove or an edit on a tracker also retracts the chat event behind that entry and what memory learned from it (`chat_copy.py`). The notice is version `2026-11b`.
- **Fixed answers** (`chat_answers.py`, routes `red_flag_other`, `dose`, `delete_data`, `emoji` in `chat_pipeline.route_turn`, after every safety route): a red flag told about someone else or in a story, a dose question, "delete all my data" and emoji-only messages are answered without a model; `model_hint` adds one rule for claims and screening lists; `ai_failed_reply` uses its fallbacks. Golden set: `tests/eval/chat_golden_cases.jsonl` (`tests/test_chat_golden.py`); add a case there for any change to routing or saving.
- **Caring for a parent** (`family_care.py`, `family_api.py`, routes under `/family/*`, consent purpose `family_care`): a carer keeps signed `care_person` / `care_entry` documents for up to two adults (readings, symptoms, medicines via `med_schedule.py`, visits, questions) and a printable doctor summary. Only these two modules and `notifications.py` (reminders, kind "system", text "A reminder for Mum") may name those kinds; nothing in insights, the inspector, Person Model, Orbit, partner sharing, chat or any prompt reads them (two tests enforce it). Thresholds and urgent copy live in `clinical_constants.py` and `family_care.py` and are pending clinician review. Withdrawing the consent locks the record (403); removing a person deletes it. Frontend: `app/family/*`, `app/lib/family.ts`.
- **Daily inspector and inbox** (`inspector.py`, `baselines.py`, `inbox_rank.py`, `inbox_api.py`; `GET /me/inbox`, `POST /me/inbox/{id}`, `PUT /me/inbox/prefs`, `POST /internal/inspect/run`): once a day, deterministic and $0, it writes at most three explained items (link, sustained change, gap, follow-up, care, milestone) as signed `inbox_item` documents, ranked by value x confidence x novelty x interest (per-person Beta), with the run document written last so a rerun is idempotent. A link needs the stricter `link_holds` gate, a change needs 3 of 4 days beyond 2.5 spreads of the person's own baseline. Support-only for 7 days after a positive PHQ-2/GAD-2, an Orbit tension day or a safety pause. `GET /today` returns it as `inbox`; the nightly batch is the third step of `keep-awake.yml` (`BUBBLES_CRON_SECRET`). To add a candidate kind: add a builder in `inspector.py` with fixed wording and a test in `tests/test_inspector.py`; to add a baseline series: add it to `baselines.SERIES` with wording for both directions.
- **Ask, review, experiments, automation** (Phase I2: `inspector_loop.py`, `question_chooser.py`, `reviews.py`, `experiments.py`, `routines.py`, `care_draft.py`, `loop_api.py`; `GET /me/reviews`, `GET/POST /me/experiments`, `POST /me/experiments/{id}`, `POST /me/shortcuts/{id}`, `shortcuts` inside `GET /today`): everything the full daily look adds, all deterministic and $0 and all signed `doc_store` documents. `inspector_loop.extras` adds the chooser's questions, the day's test step or offer, the weekly review and monthly letter (one card, opens `/insights?review=`) and paused-reminder questions; `inbox_rank.is_question` makes a test step or offer count as the day's one question. Experiments are habits only (catalogue in `experiments.CATALOGUE`, a test says "One test is not proof", a day not answered is left out and a day with no outcome is never zero, one test at a time, the water test never for a fluid plan); a shortcut is rebuilt by the server from the person's own logs at the tap (the request carries only an id), never alcohol; medicine reminders are never moved or paused. A care item for a symptom that keeps coming back carries `draft` (the note for a visit, from the symptom log only). To add a test: add a row to `CATALOGUE` and a test in `tests/test_experiments.py`; to add a review part: add a builder in `reviews.py` with a fixed sentence and a number-matches-the-data test. `correlation_core` uses a 7-day block permutation when either series has lag-1 autocorrelation above 0.3.
- **Learning loop** (`prediction_ledger.py`, `prediction_api.py`, `GET /me/predictions`, also run inside `/today`): Bubbles guesses from a person's own history, scores itself against their logs, and only speaks a link that has held up (65% of 6+). Signed `prediction_ledger` document of numbers only; feeds the Today lede, the model facts sheet and the understanding page. To add a link: add a row to `LINKS` (series must be readable by `association_loader.load_some`) and a test.
- **Bubbles Wrapped** (`wrapped.py`, `GET /me/wrapped`; web `app/wrapped/*`): a year in counts, open 15 December to 31 January (`window.fixture.json` holds the dates for backend and frontend tests). States: closed, hold (`inspector.support_hold`), unavailable (any read that cannot be complete; never cached), thin, ready. Only sleep, mood, hydration and activity logs are read, chat counts only as days and talks (not Orbit); a card is left out below its threshold (missing is never zero). The server owns every word; the 24 h cache (`wrapped.CACHE`, by user) is cleared by `health_logs._logged`. The share card is drawn on the phone from an allow-list. `BUBBLES_WRAPPED_OPEN=1` (server) with `NEXT_PUBLIC_UI_PREVIEW=1` (client) opens it for review; never set in production. To add a card: add it to `build` with its threshold, wording and an eval truth in `tests/eval/wrapped_years.py`.
- **Calm tools** (`calm_api.py`, `frontend/app/calm/`, `app/lib/calm-*.ts`; `POST /calm/sessions`, `GET /calm/overview`, `calm` inside `GET /today`): breathing, a wind-down routine and Web Audio sleep sounds (made in code, sound only after a tap, on `/calm` only). A finished session is a signed `calm_session` document of kind and minutes, never words; the optional mood taps stay on it and never reach the mood log. Evening calm minutes (zero from the first session) feed one `PAIRS` row and one `LINKS` row, so the usual gates decide whether Bubbles may say anything. Today shows a "Wind down" row only in the evening and only when a bedtime is known. `scripts/calm-audio-load.mjs` checks CPU per sound and that nothing sounds before a tap. Spec: Phase Z in `docs/renovation-2/PLAN.md`.
- **Frontend design system**: `components/pearl` (Page, Lede, Section, Row, Thread, Sheet, Quote, InlineNote, Gap), `components/hub/HubKit.tsx` (`SECTION` for an unboxed group; `CARD` only for forms and truly separate things) and `scripts/design-lint.mjs` (runs inside `npm run lint`; exceptions in `scripts/design-lint.allow`, one reason each). `/dev/pearl` is a component gallery that only exists when `NEXT_PUBLIC_UI_PREVIEW=1`.

### RAG and evidence

`supabase/migrations/20260915_rag.sql` defines the global/private RAG document and chunk model, source metadata, FTS, pgvector, and `rag_hybrid_search`. Retrieval uses lexical and semantic ranks with reciprocal-rank fusion. The search function is callable by authenticated users but is not a trust boundary: application code must still enforce document scope and user ownership. Clients read evidence; they do not ingest or mutate the corpus.

Retrieval layers in `rag.hybrid_search` (each deterministic, each with an off switch, all measured by `backend/eval_retrieval.py` against the live store, cases in `tests/eval/retrieval_cases.jsonl`; re-run it after any ingest or ranking change, and read `chat_recall` / `chat_no_evidence`, which measure what a chat turn actually receives):

- `query_expand.py` (`RAG_EXPAND=0` off; `RAG_EXPAND_MODE=or|embed|and`, default `or`): adds the English medical word for lay / Hinglish / Hindi terms. The meaning search gets the words; the keyword search gets them as extra OR alternatives so it never gets stricter. Ambiguous words (sugar, gas) expand only with a health cue; no diagnosis words are invented.
- `rag_links.py` (`RAG_LINKS=0` off): `LINK_DOCS` names stored, verified documents that explain how two areas affect each other (sleep and mood, exercise and sleep, cycle and mood...). `python rag_links.py --apply` adds a `link:<a>-<b>` topic tag to them (additive, idempotent; no new text is written). A question that names both areas pulls those documents first, and `/wellness/associations` shows them as "what published sources say" under each pattern. To cover a new link: add it to `LINK_DOCS` and `LINK_QUERY`, run the tagging, add an eval case.
- Last measured: recall@5 1.00, recall@1 0.85 (65 cases); with expansion but without links: 0.94 / 0.74 on the same set.

### Database ownership model

The canonical schema contains 20 tables organized around auth/profile identity, conversations/messages, extracted and canonical health events, memory, RAG, nutrition/cycle/fitness observations, medical records, organ assessments, sharing, RL feedback, and governance/audit records. RLS policies should read as the primary data-access contract. New tables should enable RLS, define owner/user-scoped reads, and reserve writes for the trusted backend unless the UI explicitly needs a user-owned write.

## Frontend architecture

The frontend is a Next.js 15 App Router project (React 19, Tailwind 4) with one route per area. The public front door is one plain landing page; everything else is the signed-in app.

- **Landing (`frontend/app/landing`, rendered by `app/page.tsx` as `<LookSwitch day={<DayStory />} night={<NightStory />} />`):** two different scroll stories, one per look. Both are server-rendered and complete without script; `LookSwitch.tsx` keeps only the one on screen once the page runs, and sections marked `data-beat` keep the visitor's place when the look changes. `night/` is Night Scan (one WebGL canvas, `public/models/body-scan.glb`, plain glTF because the CSP blocks WASM decoders). `day/` is the pink story with the Bubbles unicorn: no three.js, no WebGL, no blur or backdrop filter; skies cross-fade by opacity, the figure only moves and scales, and `day.css` pins each chapter (`story/ScrollDirector.tsx` writes `--p`, `--in`, `--out`). Reduced motion gives a plain page. The "Why today?" card (`WhyCard.tsx`, `why.css`, sample data in `data.ts`) is in both; Today imports `why.css` too. Keep text readable at 1280x600, 1366x650, 1536x730 and phones, and keep motion on transform and opacity. Public pages set `robots: publicRobots()` and the layout default is `noindex` (`lib/seo.ts`). The Why card puts its answer together on reaching it (`data-why-trigger` marks a pinned chapter) and its sentences open sample receipts (`data.ts`, held to the sentence by `why.test.ts`). Night wears italic condensed capitals, cut corners and Bubbles after dark (`BubblesFigure dusk`, colours in `dusk.css`); safety text stays upright, calm and unanimated. Both stories close with real screens of the app (`AppScreens.tsx`, `app-screens.css`, images in `public/landing/app-<screen>-<day|night>.webp`): captured from the preview pair with sample data, so take them again when those screens change, and keep the sample-data line under them.
- **Switching look:** `pickAppearance` (`app/lib/appearance.ts`) runs the change inside `sweepSky` (`app/lib/sky-sweep.ts`, `app/sky-sweep.css`), a view transition with a rising sun or moon; do not add a second view transition on `data-appearance`.
- **Day and night (one system):** `app/tokens.css` holds one palette with two looks, day (cute pink, `:root`) and night (dark teal, `:root[data-appearance="dark"]`); the `--scan-*` names hold the same two looks for Night Scan screens. `components/ThemeToggle.tsx` is the one switch (landing, public pages, app header); Settings > Appearance is the same choice plus "Match my device". Never write a raw colour in a screen; text on a brand fill is `text-on-brand`, never `text-white`. `app/lib/theme-tokens.test.ts` and `scan-tokens.test.ts` hold contrast in both looks. The Android colours come from `design/tokens.json` (`node scripts/tokens.mjs` writes `native/.../ui/theme/Looks.kt`; `--check` in CI holds them to `tokens.css`): never edit `Looks.kt` by hand. Display type is Anybody, body Figtree. The page look comes from the Quit page and is shared through tokens (`--page-ground`, `--section-line`, `--title-glow`): full screen shells (`min-h-dvh bg-blush`) get the ground, `.pearl-title` and `main h1.text-h1` the title style, `.pearl-section` and `.bb-section` (HubKit `SECTION`) the gradient hairline. All of it is static. The ground is one fixed layer behind the page (`::before`), never a background on the scrolling element. Keep it smooth: no `backdrop-filter` on bars that sit over scrolling content, no animation that runs for ever outside a loading state or a small mascot, no animation layer as tall as the page, and a 3D view draws only while something is changing. The day look is only the `:root` values: to drop it, make `resolveAppearance` always answer "dark" and remove the toggle.
- **Signed-in app:** one navigation, five places: Today `/dashboard`, Days `/insights`, Tell `/companion` (raised in the middle of the phone dock), Spaces `/spaces` and Me `/profile` (`PLACES` in `app/lib/dock.ts`, tested); there is no menu button. `app/lib/places.ts` holds the rooms, Days' tracker links and Me's groups, and `places.test.ts` fails if a signed-in page is more than two taps from the bar. `components/Navigation.tsx` defines `SECTIONS` (sub-page tabs via `SectionTabs`, mounted by the two shells `components/hub/HubKit.tsx` and `components/tracking/kit.tsx`). A signed-in page stands in `AppShell` (HubKit, which `HubPage` uses) and opens with `PageHead`, `TrackerHero` or `ScanHeader`: label, large title, one line. No sidebar and no floating button. The Ctrl+K "Ask or jump" palette is `components/AskBubbles.tsx` with `components/commandPalette.ts`.
- **Today:** the "Why do I feel like this today?" answer (`WhyToday.tsx` + `why.ts`, `GET /me/why`, wearing the landing card's `lp-*` classes), one next thing (`NextThing.tsx`; daily-look cards first, a care card ahead of all, then `next.ts`; "N more" opens the rest), today's lanes (`CheckIn.tsx`, also on Track) and the last 7 days (`Ribbon.tsx`, `ribbon.ts`), all in `app/dashboard/dashboard/`. Today shows one thing at a time: a new item joins the next-thing queue, not a new card. On a phone the lanes stand first, three across (`CheckIn compact`), so they and the question share the first screen. Screen cards are `.app-card` (`app/tokens.css`) or `CARD`.
- **Talk tray:** above the message box (`app/companion/Tray.tsx`; not in Heart-to-heart, nor under an urgent, caution or Safe Harbor reply): sleep, mood, water and movement save in a tap, food, symptom and period open their forms, and the one-tap shortcuts stand at the end. What chat saved shows as chips with Undo.
- **Days (`/insights`):** the last 30 days as a wheel or rows (`app/insights/MonthView.tsx`, pure logic and tests in `month.ts`; a day with nothing is a gap, a day past the 200-row read is "not shown"), a day sheet with each tracker's own Edit and Remove (`DaySheet.tsx`), then "Ask your days" (`Questions.tsx`): a question opens its picture or goes to the page that answers it.
- **Two characters:** `app/looks.css` holds what differs between day and night beyond colour (shape, lettering, movement) for the signed-in app; keep controls in the same places, never restyle urgent, caution or Safe Harbor replies, and keep movement run-once, transform and opacity only, inside `prefers-reduced-motion: no-preference`. One-tap logging is the lanes (`app/lib/check-in.ts`).
- **Route loading screens:** each place has its own `loading.tsx` re-exporting `components/RouteLoading.tsx`. Do not add `app/loading.tsx`: it wraps the landing page, which then shows only grey blocks without scripts.
- **API boundary:** `useApi().fetchBubbles` (in `components/Providers.tsx`) is the only way to call the backend. A POST that only carries a question is passed `{ read: true }` (as `useBubblesQuery` does): it is cached by path and body and never clears the read cache or announces a change. It removes trailing slashes, refuses insecure HTTP from HTTPS pages, applies a timeout, retries only network failures and classifies failures through `app/lib/connection.ts`. Never call `fetch(`${API_URL}...`)` directly.
- **Auth:** `lib/supabase.ts` (configuration guard, dev-only preview flag), `app/login/page.tsx` (sign in, sign up, email link, resend confirmation), `app/callback/page.tsx`, `app/password/page.tsx` with `lib/password.ts` (change password: current password checked on a session-less client; not asked right after an emailed link), `lib/auth-links.ts` (confirmation links always return to the real site, links that land on the wrong page are forwarded to `/callback`) and `lib/auth-errors.ts` (plain-language errors, no account-enumeration leak). `next.config.ts` redirects the two old production Vercel addresses to the real site; the API only accepts requests from `https://heybubbles.in`.
- **First-run setup and the experience profile:** after sign-in a new person answers `/onboarding` (bank, rules and validation live on the server in `backend/onboarding.py`; the page renders whatever `GET /onboarding/questions` returns and mirrors the show-rules in `app/onboarding/flow.ts`, held to the server by `bank.fixture.json`). `POST /onboarding/complete` fills the existing stores and saves the experience profile (`GET /experience`). A gate in `ExperienceProvider` (inside `ApiProvider`) sends an unfinished person to `/onboarding`; the rooms, Today, body map, Care and chat style follow the profile (`app/lib/experience.ts`). Body rules: female = cycle features and a female body model; male = no Cycle and no period questions; other / prefer not to say = the general model; transgender = no body map. 18 and over only; free text is safety-checked first and crisis wording is never stored.
- **Body map:** `/body` is the realistic 3D model (`components/anatomy/BodyViewer.tsx`, `public/models/body.glb`) with a flat fallback. A selected organ bumps and (on computers) pulses for a few seconds (`anatomy/motion.ts`), then the model stops redrawing; a female profile leaves the male groin patch out of the skin shell (`anatomy/groin.ts`, tested against the real model). The eyes (`eye_left`, `eye_right`, vertex-coloured, own pivot at the eyeball) are added to the model by `scripts/anatomy/add_eyes.mjs`; they belong to the `eyes` organ. On a phone the body stage is sticky above the list.
- **Privacy veil:** `components/PrivacyVeil.tsx` blurs anything marked `data-private` when the tab is hidden or when Hide is pressed (opt-in in Settings). Never mark safety or urgent content.
- **Dev-only UI preview:** `NEXT_PUBLIC_UI_PREVIEW=1` with `backend/preview_server.py` (`BUBBLES_PREVIEW=1`, fake database, token `preview`) shows signed-in screens with synthetic data. The flag folds away in production builds; never set it on Vercel or Render.
- **Admin console (`frontend/app/admin`):** one route with tabs (`?tab=&range=&request=`), its own light header (not HubPage), polling only. Any non-200 from `/admin/me` or a later 404 renders the ordinary not-found page. Logic and wording in `app/admin/format.ts` (tested).
- **Conventions:** minimal first: one primary thing per screen, detail behind a tap (`Fold` in `components/tracking/kit.tsx`), no paragraph that restates its heading; copy is plain and calm, no em-dashes in visible text, no diagnosis or dosing language, missing data is shown as a gap and never as healthy, and every button must do something real. Pure logic lives in small modules with tests next to them (`app/lib/*.ts`, `app/<area>/*.ts`); components stay thin.

`frontend/AGENTS.md` is generated and re-added by `next dev`; preserve its `BEGIN:nextjs-agent-rules` / `END:nextjs-agent-rules` block. Before changing Next-specific code, read the relevant guide under `frontend/node_modules/next/dist/docs/` and heed deprecation notices.

## Verification

Backend baseline:

```powershell
cd backend
.\venv\Scripts\python.exe -m pytest tests
.\venv\Scripts\python.exe -m compileall main.py
```

Frontend baseline:

```powershell
cd frontend
npm run lint
npm run build
```

The README records the latest backend test count as 111 passed at V3.2 packaging time. Re-run the full suite after API, RLS, or reasoning-module changes. Re-run the frontend build after client changes; do not treat a successful lint as proof that the production build or live Supabase/RLS configuration works.

Dead-code checks (plan rule 12, all three run in `ci.yml` and are gates):

```powershell
cd frontend; npm run deadcode                    # knip: unused files, exports, types and dependencies (knip.jsonc holds false positives with a reason)
cd backend;  python -m vulture                   # unused imports, variables and unreachable code (pyproject.toml; false positives in vulture_allow.py)
cd backend;  python ..\scripts\orphan_modules.py  # a backend module only tests import is dead; ENTRY_POINTS in the script names the started files
cd backend;  python ..\scripts\route_consumers.py # every route needs a caller in the web app, admin console, Android app, workflows or load test, or a reasoned line in scripts/route_consumers.allow
```

The command-line tools in `backend/` (`rag_ingest.py`, `rag_bulk_ingest.py`, `rag_nutrient_ingest.py`, `build_lay_synonyms.py`, `eval_retrieval.py`, `rag_links.py`) are started by hand, not imported; they stay beside the modules they use because tests, docs and `DEPLOY.md` run them from `backend/`.

Other useful files: `README.md` (run instructions), `DEPLOY.md` (hosting checklist), `docs/clinical/BUBBLES_CLINICAL_REVIEW_PACKET.md` (every clinical rule awaiting clinician sign-off).
