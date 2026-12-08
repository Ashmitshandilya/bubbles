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
