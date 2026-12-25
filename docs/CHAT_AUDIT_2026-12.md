# Chat audit, December 2026

A real person's screenshots showed the web chat answering badly. This is what was wrong, what is fixed and what is left.

## The reported bugs

| # | What the person saw | Cause | State |
|---|---|---|---|
| 1 | Odd characters in place of apostrophes and emoji | Streamed provider answers were read as Latin-1 | Fixed. Replies already saved are now repaired when read |
| 2 | A health question answered with a sleep summary | The word "my" plus "sleep" counted as asking for their logs | Fixed, along with seven more messages of the same kind |
| 3 | Answer letters called "a string of letters", then scored wrongly | The questions were cut from the context, and the model had to match letters itself | Fixed: the app pairs each letter with its question |
| 4 | "Nearly every day" to "down or hopeless" got one generic line | Nothing read an answer against the question | Fixed: reviewed check-in words; "yes" to a self-harm question gets the crisis reply |
| 5 | "What would you like to know?", "What's on your mind?" | Each reply was planned from one message, and every plan allowed one question only | Fixed: plans for a question list, an answer and "you didn't answer me" |
| 6 | "Read more" under small talk | Evidence search ran on filler words | Fixed |
| 7 | Every list item numbered 1 | Option lines broke the list | Fixed |
| 8 | Bulky on phones | Layout | Not done yet: web app stage |
| 9 | Website and Android app ready on main | Release | Not done yet: see "Needs the owner" |

## Also found
- A food or workout question with a health aim or an injury in it ("what should I eat for dinner to sleep better", "my workout made my knee hurt") answered "you have no plan yet". It now reaches the model.
- "Should I be worried about my sleep" and "is coffee bad for anxiety" got a comfort line in place of an answer. They now reach the model.
- A headache was recorded as a log and answered "noted"; a plain number asked for AI consent and saved nothing; a provider answering in prose ended in an apology. All fixed earlier in this audit.

## Limits
- The fixes are rules. New phrasings can still slip through; each one found should become a test.
- The answer quality of the live free models was not measured here: no provider keys and no AI calls were used.
- Which questions count as low mood or self-harm needs a clinician's review (added to the clinical packet).

## Needs the owner
- Merging this branch to `main`, which is what deploys the website.
- The Android release has to be signed with the key on the owner's computer.

## Next
Retrieval (RAG), then the rest of the backend, the web app and landing page, and the Android app.

## Retrieval (RAG)
**Found** (by reading the code; the live store was not queried):
- A chat turn gives the model only chunks the keyword search also matched, and that search requires every word of the query. Long natural questions may reach the model with no evidence.
- When a message names a symptom, the query is only the symptom name; the rest of the question is dropped.
- The retrieval eval measured the raw search, not what chat receives.
- A failed ingest left an empty document that blocked every retry.
- Search access is limited to the server. Nothing to fix there.

**Changed:** the eval now also reports `chat_recall` and `chat_no_evidence`; a failed ingest removes its document.

**Left:** run `python eval_retrieval.py` with the Supabase keys. If `chat_recall` is well below `recall_at_k`, change what chat sends and keeps, and measure again.

## Backend
**Checked:** all 202 documented routes without a token (only `/health`, `/invite/{code}` and `/learn/reviewed` answer, all meant to be public); queries that fetch a row by ID (owner checked or public content); API docs are off on the host; dead-code checks pass.

**Found and changed:** the website ran Next.js 15.5.27, which has a published remote code execution flaw and others. Now 15.5.31. Three server packages had known issues (`certifi`, `opentelemetry-api`, `pyasn1`), now updated. Both audits report nothing.

**Left:** the live site keeps the old Next.js until this branch reaches `main`.

## Web app
**Checked:** every page at desktop and phone size, and the 13 end-to-end flows, on the patched Next.js. No product errors.

**Found and changed:**
- The top bar had no side padding on any screen (the class it used does not exist), so the profile button was clipped.
- Phones: a slimmer chat header, composer, bubbles and bottom bar, and tighter spacing on shared page pieces. Tap targets and safety text are unchanged.
- The browser check itself failed one run in ten on weights ending in ".0".

**Left:** smoothness was not measured (no phone or graphics card here). The landing page was only checked for errors.

## Android app
The chat fixes are on the server, so the app gets them without an update.

**Found and changed:** the app showed Markdown as typed, so the crisis and urgent replies began with `###` and carried `**`. Headings and bold are now drawn as bold.

**Left:** a release needs a version bump and the signing key on the owner's computer. The screen was not tried on a phone or emulator.
