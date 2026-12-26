# Load test

Script: `backend/loadtest/run.py` (asyncio + httpx). Server: `backend/loadtest/server.py`: the preview server (fake in-memory database),
10,000 made-up signed-in people, the AI replaced by a stub, provider keys removed and every non-local connection refused. The runner
refuses any host except localhost, so it cannot reach production or a real provider.

    cd backend
    BUBBLES_PREVIEW=1 BUBBLES_LT_USERS=10000 BUBBLES_LT_DB_MS=80 BUBBLES_LT_AI_MS=2500 python loadtest/server.py
    python loadtest/run.py --users 100 500 1000 --tokens 10000 --android 0.3 --think 30 --ramp 20 --seconds 60
    python loadtest/run.py --smoke        # about 10 s, exits 1 on any error

Each virtual person opens the app and then does something every 30 s on average: Today, logging, chat, patterns, Track. 3 in 10 behave like
the Android app (Today plus patterns, every tracker at once, plain chat, no polling). A few send an urgent message; the run fails if any of
those is answered without the urgent copy.

## Results (2026-12-26)

RESULTS

## What the numbers do and do not show

- They show: how the app's own code behaves when many people arrive at once, that nothing crashes, that memory stays bounded, that urgent
  messages are still answered, and what one server process can do on one full CPU core.
- They do not show: how the live site would cope. The server here has a whole core of a fast machine; Render's free instance has about a
  tenth of one. The database is in memory with 80 ms added, so real Supabase query time, its connection limits and its sign-in limits are not
  in the numbers. The generator shares the same machine. The website's own pages (Vercel) and real phones are not part of it.

## What breaks first on the live hosting, and what code cannot fix

| Limit | Figure | What happens |
|---|---|---|
| AI, Groq free | 100 requests a day ([Groq](https://console.groq.com/docs/rate-limits)); Gemini fails on Render today | Almost every chat that needs a model gets "I couldn't reach my AI helper". Own-data, knowledge and safety replies still work. |
| API server, Render free | 512 MB, about 0.1 CPU, one instance | The first real ceiling. Requests queue, then time out. |
| Bandwidth, Render | 5 GB a month included ([pricing](https://render.com/pricing)) | A full Today is about 32 KB compressed, so about 160,000 opens a month in total. Past it, free services are suspended when no card is on file ([free tier](https://render.com/docs/free)). |
| Database, Supabase free | 500 MB, 5 GB egress, 50,000 monthly users ([pricing](https://supabase.com/pricing)) | A first Today of the day still makes about 80 database round trips. |
| Sign-up email, Supabase | 2 an hour without your own mail server ([checklist](https://supabase.com/docs/guides/deployment/going-into-prod)) | 10,000 new people cannot sign up. |
| Sign-in refresh, Supabase | 1,800 an hour per IP address (same page) | Matters for a test from one machine, not for real phones. |
| Per-address limit, ours | 900 requests a minute (`BUBBLES_IP_RATE_LIMIT`), 30 bad tokens a minute | Many phones can share one address on Indian mobile networks. Watch for 429s as use grows. |

## Plan for the live test (not run; needs the owner's yes)

A test with 10,000 people at once cannot be run against the live free hosting: it would fail within the first minute, use the month's
bandwidth, and could get the service suspended. Vercel permits load testing only on Enterprise with permission
([policy](https://vercel.com/kb/guide/what-s-vercel-s-policy-regarding-load-testing-deployments)), so the website itself is never load tested.

**Recommended: a copy, not the live service.** A second free Render service and a second free Supabase project (the free plan allows two),
with the migrations applied and no AI keys. Real people's data is not in it, and if it falls over nobody notices. Render's 750 free hours and
5 GB of bandwidth are shared with the live service, so the run is short and capped.

- What gets hit: only the copy's API. No AI provider (no keys are set), no Vercel, no sign-in during the run.
- Test people: accounts `loadtest+N@heybubbles.in`, made with the Supabase admin API as already confirmed, so no email is sent. They never
  agree to AI chat. Their tokens are fetched before the run (a token lasts an hour).
- Steps: 1, 5, 10, 25, 50 people, two minutes each.
- Stops by itself when more than 2 % of requests fail, the health check fails twice running, p95 passes 5 s, any urgent message lacks the
  urgent copy, or 500 MB has been received. Ctrl+C stops everything: the script is the only source of traffic.
- Clean-up: `DELETE /me/account` for each test account, then check that no rows are left; delete the copy.
- Cost: $0. Do not add a card to Render or Supabase for it.
- Before starting: ask Render support whether the run is acceptable. Their free-tier page says a free service that sends an unusually high
  volume of traffic may be suspended; I found no rule written for load tests. Supabase asks for two weeks' notice from paid teams and
  recommends testing a staging copy.

**If it has to be the live service:** the same steps stopped at 25 people, at a quiet hour, with real people told nothing changes but that the
app may be slow for those minutes. Test accounts are removed right after, so they do not count towards admin totals. Downtime risk is real:
one small server is shared with everyone.

The runner refuses hosts other than localhost. Allowing the copy's address, with the stop rules above, is a small change to make after the yes.
