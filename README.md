# Block Blaster (iPad PWA)

Kid-friendly, ad-free, **chill mode** block-sliding puzzle game built for iPad.
Zero timer, unlimited Undo, smart solver-powered Hints, **30 handcrafted levels** across 5 chapters, plus **Endless Mode** (Easy / Medium / Tricky).

## Chapters
1. **Starter Bricks** (Lv 1–6) — slide polyomino blocks into matching color gates
2. **Slide Tracks** (Lv 7–12) — directional axis-locked arrow blocks
3. **Ice Breakers** (Lv 13–18) — frozen blocks that crack down when other blocks blast out
4. **Wild Boards** (Lv 19–24) — shaped boards (L, U, Plus, H, Courtyard, Canyon)
5. **Key & Lock** (Lv 25–30) — key blocks unlock padlocked blocks, combined with prior twists

## Put It on Her iPad (Free, Never Expires)

### Option A: Quick Local Wi-Fi Install
1. Run `npm run build && npm run preview -- --host` on this Mac.
2. Open the printed Network URL (e.g. `http://192.168.x.x:4173`) in **iPad Safari**.
3. Tap **Share** (square with up arrow) → **Add to Home Screen** → **Add**.
4. Note: iOS Safari only caches Service Workers over `https://` or `localhost` (for full airplane-mode offline play, use Option B).

### Option B: Permanent Offline Install (GitHub Pages — Free HTTPS)
1. Push this repo to GitHub and enable **GitHub Pages** serving `dist/` (or via GitHub Actions).
2. Open the `https://...` URL once on the iPad in Safari.
3. Tap **Share** → **Add to Home Screen** → **Add**.
4. Works full-screen **100% offline** forever (car trips, flights, zero ads/popups).

## Development
```bash
npm install
npm run dev      # local dev server
npm test         # validates & solves all 30 levels + Endless generator
npm run build    # generates PNG icons, type-checks, builds dist/, stamps offline sw.js
```
