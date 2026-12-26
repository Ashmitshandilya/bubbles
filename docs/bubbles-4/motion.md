# Bubbles 4.0: how it looks, moves and sounds

One switch, two worlds. **Same places and same gestures** in both, so nothing has to be learned twice. **Material, motion, the hero
picture and sound differ**, so the two feel like different places (the owner's "totally different vibes").

| | Day: the pink unicorn world | Night: Night Scan |
|---|---|---|
| Material | soft, rounded, glowing, storybook | dark glass, thin light lines, instrument |
| A logged day | a soft bubble that fills with its colour | a star that lights |
| A gap | a dotted empty ring, "not logged" | an unlit star, "not logged" |
| Saving | the chip floats into its lane, small sparkle (12 particles at most, once) | the chip docks, one scan line crosses the lane |
| Reveals | spring, slight overshoot (bounce 0.2 at most), 350-450 ms | snap `cubic-bezier(.16,1,.3,1)`, 160-240 ms, no overshoot |
| Guide | the unicorn, at welcome, empty states and saves only | Bubbles after dark and the scan reticle |
| Sound (off by default) | soft rounded notes | low muted thump, dry ticks |

Night's type, shapes, voice, character and where they apply: [night.md](night.md).

No chains or linking lines between bubbles (the owner finds them creepy). Night may draw constellation lines.

## Three movements, used everywhere
1. **Drop in**: something saved travels from where you said it to where it lives.
2. **Draw once**: a chart builds the first time it is seen, then stays still.
3. **Open up**: a card grows into its detail and back (View Transitions on the web, shared elements on Android). Without support it
   simply cuts.

The switch itself is the signature moment: the sunrise / moonrise sweep already built for the landing page
(`app/lib/sky-sweep.ts`, PR 163), used in the app too.

## Hard rules
- Per frame: `transform` and `opacity` only. No `backdrop-filter` over scrolling content, no page-height animated layer, no loop
  except loading and a small mascot, no new WebGL. No scroll-jacking, no preloader, no text hidden until an animation runs.
- Scroll-driven effects use CSS `animation-timeline` behind `@supports`, with a complete still page otherwise (needs iOS 26).
- Test at 390x844 with 4x CPU throttle: no dropped frames while scrolling; layout shift under 0.02.
- Reduced motion: fades of 150 ms at most, no particles, no sweeps, no count-up, charts appear drawn.
- Sound: one switch in Settings, off by default, never plays on load, never on a safety screen.
- Android haptics: confirm on save, a tick while scrubbing days. Nothing else. Predictive back everywhere.
- Safety and urgent content: no delay, no mascot, no sound, never veiled, same words.
- A gap is never a zero bar, never a line drawn across, never green.
- No streaks, no count of missed days, no "I missed you". Coming back after a while says "Welcome back" and nothing about the gap.
