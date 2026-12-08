# Night Scan prototype v1

A reference for Phases 1 to 3 of `../PLAN.md`, not app code. One HTML file (three.js r147 from a CDN) that shows the landing chapters
and the home world with sample data. It loads the app's own body model from `body.glb.txt` (the model as base64 text, because the page
host that showed it to the owner does not serve .glb files). To run it locally:

```
cd docs/renovation-2/prototype
base64 -w0 ../../../frontend/public/models/body.glb > body.glb.txt   # not committed
python3 -m http.server 8765
```

Then open http://127.0.0.1:8765/ (wrap it in a page with a viewport meta tag to test phone sizes).

## Landing v2 (`landing.html`, 2026-12-08)

The owner asked for a longer, more interactive landing that also shows off UI skill. `landing.html` is that draft: neon cyan with a
little pastel pink, Anybody (variable width) for display type, Lenis smooth scroll (unpkg, pinned 1.1.13) and sticky chapters driven
by scroll progress (no GSAP). Chapters: hero with an x-ray lens under the cursor and letters that widen near it; a marquee that skews
with scroll speed; scattered data chips that settle into a week; a scroll-driven scan with organ callouts and three camera close-ups
(brain, heart, cycle); a pinned sideways slider of six working feature demos; a bubble playground (drag, throw, pop); a phone chat
that streams sentence by sentence; the learning loop ring; stacked promise cards; a closing call to action. Reduced motion gets every
chapter as a still page. The skin uses the same groin rule as `components/anatomy/groin.ts`. Open it at
http://127.0.0.1:8765/landing.html with the same `body.glb.txt` beside it.

## Bubbles and chains (`bubbles-chain.html`, 2026-12-08)

The reference for plan section 3.11: soap-film bubbles (three.js thin-film iridescence, a thickness map drawn in code) around pastel
data cores, a gap as a dashed ring, and steel chains built in code on a Verlet simulation. Sleep and Mood show a full (earned) chain;
Mood and Move a forming chain with ghost links. Drag a bubble to swing the chain. Sample data only. It needs no model file: run the
same `python3 -m http.server 8765` and open http://127.0.0.1:8765/bubbles-chain.html (three.js 0.186.1 from jsDelivr).
