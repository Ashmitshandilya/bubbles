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

Made-up people arriving over 20 s (60 s for 10,000), one full CPU core, database 80 ms per query, AI 2.5 s per reply.

| People at once | Requests a second | Typical wait | 19 in 20 within | Errors | Told to try again | Urgent message, 19 in 20 within | Peak memory |
|---|---|---|---|---|---|---|---|
| 100 | 8 | 0.2 s | 2.2 s | 0 % | 0 % | 0.4 s | 123 MB |
| 500 | 34 | 0.3 s | 4.8 s | 0 % | 0 % | 0.4 s | 142 MB |
| 1,000 | 75 | 0.2 s | 5.1 s | 0 % | 19 % | 0.6 s | 154 MB |
| 2,000 | 153 | 0.2 s | 4.4 s | 0 % | 30 % | 0.6 s | 174 MB |
| 10,000 | 389 | 2.7 s | 31 s | 1 % | 78 % | 27 s | 392 MB |

- Waits include the instant "busy" replies, so from 1,000 people up they look better than what a person who is served sees.
- At 10,000 the processor is full: chat replies took 24 to 29 s (typical), about 1 % of connections dropped, and one health check of 78 failed.
  The test sent 970 urgent messages in three minutes, far more than real use would.
- At every level: no server errors, no urgent reply without the urgent copy, and `/health` and Today answered normally 30 s after the load stopped.
- Before these changes, 200 people were enough to make `/health` take 3.6 s, because waiting AI replies held every thread (now 0.2 s).
- Without the "busy" reply (all other fixes in), 1,000 people were all served but 19 in 20 only within 17 s, and 10,000 ended in 84 % timeouts
  and 2 GB of memory. `BUBBLES_MAX_IN_FLIGHT` moves this trade-off.

## What the numbers do and do not show

- They show: how the app's own code behaves when many people arrive at once, that nothing crashes, that memory stays bounded, that urgent
  messages are still answered, and what one server process can do on one full CPU core.
- They do not show: how the live site would cope. The server here has a whole core of a fast machine; Render's free instance has about a
  tenth of one, so it will manage far fewer people (a guess: tens at once, not hundreds). The database is in memory with 80 ms added, so real
  Supabase query time, its connection limits and its sign-in limits are not in the numbers. The generator shares the same machine. The
  website's own pages (Vercel) and real phones are not part of it.

## What breaks first on the live hosting, and what code cannot fix

| Limit | Figure | What happens |
|---|---|---|
| AI, Groq free | 100 requests a day ([Groq](https://console.groq.com/docs/rate-limits)); Gemini fails on Render today | Almost every chat that needs a model gets "I couldn't reach my AI helper". Own-data, knowledge and safety replies still work. |
| API server, Render free | 512 MB, about 0.1 CPU, one instance | The first real ceiling. Replies slow down; past 200 requests in progress, new ones are told to try again. |
| Bandwidth, Render | 5 GB a month included ([pricing](https://render.com/pricing)) | A full Today is about 32 KB compressed, so about 160,000 opens a month in total. Past it, free services are suspended when no card is on file ([free tier](https://render.com/docs/free)). |
| Database, Supabase free | 500 MB, 5 GB egress, 50,000 monthly users ([pricing](https://supabase.com/pricing)) | A first Today of the day still makes about 80 database round trips. |
| Sign-up email, Supabase | 2 an hour without your own mail server ([checklist](https://supabase.com/docs/guides/deployment/going-into-prod)) | 10,000 new people cannot sign up. |
| Sign-in refresh, Supabase | 1,800 an hour per IP address (same page) | Matters for a test from one machine, not for real phones. |
| Per-address limit, ours | 900 requests a minute (`BUBBLES_IP_RATE_LIMIT`), 30 bad tokens a minute | Signed-in people are now counted one by one. The website forwards all web requests through Vercel, so the API probably sees a few addresses for everyone (read from the code, not checked live): the public invite and waitlist routes (30 a minute) are still shared. |

## Plan for the live test (not run; needs the owner's yes)

**10,000 people against the live site is not a safe test.** Even with a full core, 78 % of requests were told to try again at 10,000. Render's
free server has about a tenth of that, so real people would see "very busy" or errors for as long as the run lasted, the month's 5 GB of
bandwidth could be used up, and Render may suspend a free service with unusually high traffic. It would tell us nothing the local run has not.
Vercel permits load testing only on Enterprise with permission
([policy](https://vercel.com/kb/guide/what-s-vercel-s-policy-regarding-load-testing-deployments)), so the website itself is never load tested.

**Recommended first step: a small run on the live API.**

- What gets hit: the live API on Render and its Supabase database. Not the website (Vercel), not sign-in during the run.
- AI: none is called. The test accounts never agree to AI chat, so their messages get only the replies Bubbles writes itself.
- Test people: up to 25 accounts `loadtest+N@heybubbles.in`, made with the Supabase admin API as already confirmed, so no email is sent. All
  their data belongs to them alone and never mixes with a real person's.
- Steps: 1, 5, 10 and 25 people, two minutes each, at a quiet hour. About 10 minutes.
- Stops by itself when more than 2 % of requests fail or are told to retry, the health check fails twice running, p95 passes 5 s, any urgent
  message lacks the urgent copy, or 200 MB has been received. Ctrl+C stops everything: the script is the only source of traffic.
- Clean-up: `DELETE /me/account` for each test account, then check that no rows are left.
- Cost: $0. Do not add a card to Render or Supabase for it.
- Risk: one small server is shared with everyone, so real people may find the app slow, or briefly down, during those minutes.
- Before starting: ask Render support whether the run is acceptable. I found no rule written for load tests; their free-tier page only says
  unusually high traffic may get a service suspended.
- Run from a computer that can reach the live API (the cloud machine that prepared this cannot). The runner refuses hosts other than
  localhost; allowing the live address, with these stop rules, is a small change to make after the yes.

**For anything bigger: a copy, not the live service.** A second free Render service and a second free Supabase project (the free plan allows
two), with the migrations applied and no AI keys, can be pushed until it falls over without anyone noticing. Its Render hours and bandwidth
come out of the same free allowance as the live service.
