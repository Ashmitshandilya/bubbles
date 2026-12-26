# Night has an attitude

Owner, 2026-12-26: night must be different, cooler and darker in mood ("kind of a bad boy type"), not darker in colour. So the
Night Scan colours, scan line and scroll effects stay. Type, shape, motion, sound, voice and the character change.

**Night is confident, dry and a bit rebellious. It is on your side and never on your case.**

| | Day | Night |
|---|---|---|
| Headlines | Anybody, round and friendly, sentence case | Anybody italic 900, condensed (`wdth` 68), UPPERCASE, a short cyan slash under the main one |
| Labels | Figtree | JetBrains Mono, spaced capitals |
| Shapes | circles, pills, soft glow | cut corners, straight edges, thin lines |
| Motion | spring, 350-450 ms | snap, 160-240 ms, `cubic-bezier(.16,1,.3,1)`; slash wipe; the scan line |
| Sound (off by default) | soft rounded notes | muted low thump on save, dry tick on scrub, short power-up on the switch |
| Character | the white unicorn: warm, sparkly, close | the same Bubbles after dark: black coat, electric mane, half-lidded, says little ([art](mockups/unicorn-night.webp)) |

Body text stays Figtree at the same size and contrast. Use the vector version built for the landing page (`BubblesFigure dusk` with
`app/landing/dusk.css`, PR 163) everywhere; the raster in mockups/ was only the first sketch. The app already loads Anybody with the width axis; add the italic style.

## Where the attitude applies (an allow-list: anything not listed is calm)
1. **Full** (look, voice, character): the night landing story, Today's greeting and sleep, water and movement, Days, everyday
   saved chips and empty states, Fitness, Wrapped.
2. **Look only** (night shapes and colours, sentence case, plain words, no slash, no character): Cycle, Mind and mood, Calm, Quit,
   Care, medicines, symptoms, food and weight, Orbit, Family, Me, privacy and consent.
3. **Calm** (no attitude at all, rounded, instant): safety, urgent and crisis screens, Safe Harbor, lock-screen help, errors.

## Voice
Short. About the day and the numbers, never about the person's body, worth or willpower. No insults, sarcasm, swearing, guilt or
push to do more. **Facts, health sentences, chat replies and safety wording are identical in both worlds**; only fixed interface
strings differ, kept in one module (for example `app/lib/voice.ts`) with a test that sensitive screens never read the night set.

| Place | Day | Night |
|---|---|---|
| Greeting | Good morning, Riya. | Riya. Let's read it. |
| Lanes heading | Today so far | So far |
| Lane hint | Tap to log | Tap. Done. |
| Next thing | Next | On deck |
| Questions | Ask your days | Dig in |
| Saved | Saved | Locked in |
| Chat box | Tell Bubbles, or ask | Say it straight |
| Welcome back | Welcome back. | Back. Good. |

The question "Why do I feel like this today?", the place names and "not logged" are the same in both.
