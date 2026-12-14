# あまやどりマート — QA & Requirements Audit (task-5)

**Auditor:** qa-engineer · **Date:** 2026-12-14 ~20:33–21:02 (Asia/Singapore)
**Target:** `http://127.0.0.1:4173/preview.html` (+ `file://…/amayadori-mart/preview.html`)
**Builds exercised (preview changed 4× while testing):** `3f90a84d` (initial, camera 12.6/14/22) → `2d73c108` (camera 14.5/15.73/25.2, fov 68) → `3022c26a` → `cf48061a`+ (camera **13.7/12.48/23.95**, target 0.2/0.55/0.30, auto-fov portrait). Final framing numbers below are from the **latest live build**; screenshots from earlier builds are labelled.
**Method:** Playwright-core + headless Chrome (`/Applications/Google Chrome.app`), ANGLE Metal, Apple M2 Pro, fresh browser profiles for cold-load runs; real mouse/touch/CDP input; in-page timeline sampler (130–140 ms) over full cycles; frame-to-frame pixel diffs; raycast identification; projection math with three.js.
**Artifacts:** `shots/qa-report.json`, `qa-extra.json`, `qa2-report.json` (raw data); screenshots `shots/qa-*`, `shots/qa2-*`, `shots/qa3-*`; scripts `shots/qa-*.mjs`.

## FINAL BUILD RE-VERIFICATION — preview sha256 `be9130d2…` (checked 20:50–20:54 SGT, `qa4-report.json`)
Camera read live: **H1 (13.7, 12.48, 23.95) → target (0.2, 0.55, 0.30)**, radius 29.73, fov 31 desktop / auto portrait; `controls.minDistance 9.2 / maxDistance 46`; scene DOM unchanged (`#stage` + canvas, `body.innerText === ''`, scroll == viewport); console/pageerrors/failed requests/ext requests = **0**; offline `file://` ready **1,875 ms** warm, fonts loaded, no boot error.

| Viewport | FOV | Plinth bbox (px) | Inside? | Margins |
|---|---|---|---|---|
| 1600×1000 | 31 | 133–1360 × 330–941 | **YES** | L133 R240 T330 B59 |
| 1920×1080 | 31 | 249–1573 × 360–1024 | **YES** | L249 R347 T360 B56 |
| 1280×720 | 31 | 166–1049 × 240–683 | **YES** | L166 R231 T240 B37 |
| 844×390 | 31 | 165–643 × 130–370 | **YES** | L165 R201 T130 B20 |
| 390×844 (DPR2) | 84.54 | 23–339 × 378–536 | **YES** | L23 R51 T378 B308 |
| 820×1180 (DPR2) | 62.30 | 49–713 × 498–829 | **YES** | L49 R107 T498 B351 |
| 360×800 | 86.05 | 21–313 × 360–505 | **YES** | L21 R47 |
| 414×896 | 84.54 | 25–360 × 401–569 | **YES** | L25 R54 |
| 430×932 | 84.62 | 26–374 × 418–591 | **YES** | L26 R56 |

- ✅ **Desktop + landscape + portrait framing are now all inside** (lead’s fix verified, incl. 820×1180). Screenshots: `shots/qa4-default-1600x1000.png`, `qa4-mobile-390x844.png`, `qa4-mobile-820x1180.png`.
- ⚠️ **Portrait hero scale trade-off:** at 390×844 the diorama is now 316×158 px (= 81% width, **19% of screen height**; it was 96% width before) — fully visible but quite small, with ~378 px empty above and ~308 px below. 820×1180 looks good (81% width, 28% height). **Optional:** change the portrait half-width constant 0.42 → **0.39–0.40** (fov ≈ 81–82° at 390×844): plinth ≈ 10–15 … 350–361 px, still inside all 360–430 px widths with ≥8–10 px margins and ~6–8% larger subject. Not blocking; current state is compliant.
- ✅ **Interactions on final build:** drag orbit changes az 0.519→0.159 (radius 29.73 constant); wheel zoom in → **9.20**, out → **46.00**; right-drag pan clamps target at (−2.6, 3.4, 2.6); R reset exact (13.7,12.48,23.95)/(0.2,0.55,0.30); double-click reset returns near hero — 13.41/12.49/24.11 after 0.8 s (residual damping drift ~0.3 m, see D6).
- ✅ **Mobile touch (390×844 DPR2, hasTouch):** 1-finger drag az 0.519→0.159; pinch-out radius 29.73→13.04; pinch-in → 46 clamp; touch-action none; no scroll; canvas backing 780×1688. **FPS mobile 60.0 avg, p50 16.7, p95 16.7, max 16.8 ms** (improved vs earlier 55 avg).
- ✅ **FPS desktop 1600×1000: 59.0 avg, p50 16.7 ms, p95 16.8 ms, max 33.3 ms.** Draw calls/tris unchanged by camera: 2,432 calls & 1.21 M tris per frame (measured one build earlier, same geometry; D5).
- ❌ **Cold first load still slow:** fresh browser this run → `readyMs 17,755`; `engine 15,919`; `edgeScene 14,181`; `firstRender 15,919` (all other build phases ≈ 0.35 s). Warm/mobile/same-browser loads 1.9–3.3 s. See D1.
- ⚠️ **Preview keeps changing** (`cf48061a` → `be9130d2` during checks; earlier `3f90a84d` → `2d73c108` → `3022c26a`). Final numbers above are for `be9130d2`. After you lock, rebuild once and confirm `sha256sum preview.html` == fresh build of `src/main.js`; no console errors were seen in any build.

## TL;DR
- **Hero framing fix verified on final build `be9130d2`**: complete plinth inside at 1600×1000 (133–1360 × 330–941), 1920×1080, 1280×720, 844×390, and **now also all portrait sizes** (390×844 → 23–339 × 378–536; 820×1180 → 49–713 × 498–829; 360/414/430 widths inside). Newest hero: `shots/qa4-default-1600x1000.png`; mobile: `shots/qa4-mobile-390x844.png`, `qa4-mobile-820x1180.png`.
- **No console errors / page errors / failed requests; zero external requests; no UI/HUD/text; offline `file://` works.**
- **All interactions work**: drag orbit, wheel zoom (clamp 9.2 / 46), pinch zoom, right-drag pan (target clamped ±2.6 / y 0.55–3.40), polar clamp 0.28–1.48, cursor grab↔grabbing, double-click & R reset.
- **Timing is correct**: door opens 4.4→5.3 s, holds, closes 8.2→9.2 s in a 17.5 s cycle; signal green→amber→red in a 16 s loop; sign flicker subtle; rain/puddles/glass/ripples animate.
- **Remaining highest-impact issues:** (1) cold first load blocks the main thread for **11.5–17.8 s** (warm reload 1.9–5.4 s); (2) **no `index.html`** and `npm run preview` points at a missing `scripts/serve.mjs`; (3) portrait hero is now inside but **small at 390×844** (316×158 px, 19% height; optional half-width 0.42→0.39–0.40); (4) traffic-signal **rear is a blank cream slab** in the back orbit; (5) 2,432 draw calls / 1.21 M tris per frame — fine on M2 Pro, risky on weak GPUs.

## Defects (prioritised)

### P1 · Cold first load is blank/unresponsive for 11.5–17.8 s (D1)
- **Repro:** fresh headless Chrome profile → `goto preview.html` (load event at 0.4–0.8 s) → `window.__READY__` only at **11.9 / 14.6 / 15.4 / 16.5 / 17.8 / 18.5 s** across 7 cold runs (initial pass + qa2 + qa-final + qa-extra); final run `qa4-report`: readyMs 17,755, edgeScene 14,181, firstRender 15,919. In the same browser a second page is ready in 2.3–5.4 s (so it is a first-visit cold cost, likely shader compile/upload).
- **Evidence:** `qa2-report.json` → `readyMs 16470`, `__timings`: fonts 49 ms, world 35, store 66, interior 122, street 121, fx 6, **engine 13673**; `__engineTimings.edgeScene 11027`, firstRender 13673. `qa-extra.json` cold_plain ready 11.93 s, nobloom 14.56, nomirror 18.51, **noedge 11.72 s (firstRender 2.3 s → the cost simply shifts to the bloom/grade first frames)**. 43 shader programs, 189 textures, 1134 geometries, 12 lights.
- **The loading haze cannot be seen via CDP:** `page.screenshot()` during load **times out after 8 s** because the renderer main thread is blocked in the first render (`shots/qa-early.mjs`); the `loadingHaze` sample only executed once the main thread freed at ready (ready attr flipped, canvas opacity still 0 because the 0.9 s fade just started). So the haze gives no guarantee of a painted first frame unless it is put on its own compositor layer / painted before boot blocks.
- **Suggested fix (cheap → deeper):** (a) let the page paint one frame before booting: start `boot()` after `requestAnimationFrame(() => setTimeout(boot, 0))`; add `will-change: transform, opacity; contain: paint` to `body::before` and avoid the `filter: blur(18px)` (use larger soft radial gradients instead) so it animates on the compositor; (b) cut first-frame cost: 43 programs + 12 lights is a lot — merge/drop unnecessary materials/lights, and/or stage `renderer.compileAsync` before showing; (c) if cold cost cannot drop, at least fade canvas in over the haze (already done) once first frame is actually presentable.
- **Caveat:** measured headless fresh-profile on M2 Pro; warm reload 2.3–5.4 s. Cold headed Chrome may differ but the amount of first-frame GPU work is the same.

### P1 · Deliverable/ops: `index.html` missing; `npm run preview` broken (D2)
- `ls index.html` → **No such file**; only `preview.html` (1,296,791 B ≈ 1.27 MB, single file, fonts inlined, hash changed during QA: 3f90a84d → 2d73c108 → 3022c26a → cf48061a).
- `package.json` → `"preview": "node scripts/serve.mjs"`, but `scripts/` has no `serve.mjs` (only `build.mjs`, `shot.mjs`, `subset-fonts.py`, plus my `qa-*.mjs` in `shots/`).
- **Suggested fix:** build/copy the locked artifact to `index.html` (build script defaults to `index.html` anyway) and either add `scripts/serve.mjs` or point the script at the running server; keep `preview.html` as an alias if the team links it.

### P2 (resolved → P3 polish) · Portrait framing FIXED; residual: hero small on 390×844 (D3)
- **FIXED on final build `be9130d2`:** with `FOV = 2·atan(0.42/aspect)` the plinth is inside on all tested portrait sizes: 390×844 → 23–339 × 378–536 (fov 84.54), 820×1180 → 49–713 × 498–829 (62.30), 360×800 → 21–313 × 360–505, 414×896 → 25–360 × 401–569, 430×932 → 26–374 × 418–591. Earlier 7–15 px left clip is gone. Evidence: `qa4-report.json`, `qa4-mobile-390x844.png`, `qa4-mobile-820x1180.png`.
- **Residual (optional polish):** at 390×844 the subject is now only 316×158 px (81% width, 19% of height; ~378 px empty above / ~308 px below). If you want a slightly larger phone hero, change the half-width 0.42 → **0.39–0.40** (fov ≈ 81–82° at 390×844): plinth ≈ 10–15 … 350–361 px, still inside all 360–430 widths with ≥8–10 px margins, ~6–8% larger subject. Do not go back to 0.357 (clipped).
- Landscape 844×390 inside (165–643 × 130–370) ✓. Desktop 1600×1000 / 1920×1080 / 1280×720 inside ✓.

### P2 · Back orbit: traffic signal's rear is a blank cream slab (D4)
- **Repro:** orbit to back view (`shots/qa-orbit-back.png`; crop `shots/qa-crop-back-left.png`); top-left of frame shows a large featureless tan rectangle floating next to pole B.
- **Evidence:** raycast at back-view pixel (140,560) hits `BoxGeometry` in `trafficSignal` → `utilityPoles` → `street`, world (5.94, 4.44, −6.36), material `ffe9c4`, no map — i.e. the 1.22 × 0.50 × 0.04 cream backboard (`src/street.js` ~line 1882) seen from behind. Looks like a floating blank sign from the back.
- **Suggested fix:** in `buildSignal`, make the rear face dark housing (`0x1b2942`) with the cream only as a thin rim/frame (or add a dark rear access panel, bracket/bolts, small plate at z≈−6.37). Re-shoot `qa-orbit-back.png`.

### P2 · Draw-call / triangle budget leaves little headroom (D5)
- Measured on current build (cam 13.7 build): **2,432 draw calls/frame**, **1,210,859 tris/frame** (incl. mirror + all post passes); scene: 1,130 meshes, 4,444 instanced instances, 44 sprites, 2 point clouds, 12 lights, 189 textures, 43 programs.
- FPS desktop 1600×1000: **59.6** avg, p50 16.7 ms, p95 16.7 ms, max 33.4 ms. Mobile 390×844 @DPR2: **55.0** avg, p50 16.7, p95 33.3, max 33.4 ms (occasional 30 fps frames). All fine on M2 Pro; mid-range phones/GPUs may drop.
- **Suggested fix if time:** merge static toon meshes per material in the heaviest groups (street 547 meshes / store 276 / interior 172 are non-instanced); reduce point lights (12 total; each adds per-fragment cost in every toon material); optionally skip the mirror on coarse-pointer/mobile or lower DPR there. Not blocking on target hardware.

### P3 · Small polish / nits
- **D6 Reset drift under damping:** after an orbit drag, double-click lands at cam (14.4, 15.73, 25.25) vs hero (14.5, 15.73, 25.2) [old build]; R pressed right after a pan lands target (0.09, 0.55, 0.30) vs (0, 0.55, 0.32). Tiny residual `sphericalDelta`. Fix: on reset temporarily set `controls.enableDamping=false; controls.update(); controls.enableDamping=true` (or zero the deltas) before copying the hero pose.
- **D7 Loading haze keeps animating after ready** (`getComputedStyle(body,'::before').animationName === 'ambience'` after ready) under the opaque canvas. Add `html[data-ready="1"] body::before { animation: none; opacity: 0; }` to free the compositor.
- **D8 Notice board / alley mouth occlusion in hero view:** the board, stop sign, 30 sign and pole overlap heavily at the left edge (`qa-crop-left-corner.png`); the board is fully readable in left orbit / close-up (`qa-orbit-left.png`, `qa-close-alley.png`). Weak, not missing — optional 0.3–0.5 m nudge of board or stop sign.
- **D9 Lamp halo at side angles:** in left and right orbits the warm glow becomes a very large ~300 px orange orb around the lamp (dominates `qa-orbit-left.png` / `qa-orbit-right.png` / `qa-orbit-back.png`); in hero view it is subtle and nice. Optional: reduce glow sprite scale/opacity or fade by view angle.
- **D10 Umbrella stand** is small and dark at the door-left in the hero view (`qa-crop-front.png` ~x 480–525, y 500–560); reads clearly on zoom (`qa-close-alley.png`). Present, weak salience.
- **Info (not a defect):** `world` has a studio catch plane at y = −0.96 spanning x −11.7…12.3, z −10.6…11.4 beyond the plinth (intentionally invisible ground/shadow catcher). `lang="zh-CN"` with Japanese title/copy — fine for a Chinese-language request, just noting. `?noedge/?nobloom/?nomirror` flags and `window.__amayadori` are dev hooks only, no UI.

## What passed (verified on latest build unless noted)
| Check | Result | Evidence |
|---|---|---|
| Console errors / pageerrors / failed requests | **0** across desktop, 1920, mobile, landscape, file:// | `qa2-report`, `qa-report`, `qa-extra` |
| External network requests | **none** — only the document itself (http & file) | all reports (`rec.req` length 1, `ext` []) |
| Offline `file://` load | **pass** — final: ready in **1.875 s** (warm), fonts loaded (Zen Maru Gothic ×2), no boot error, 0 errors | `qa4-report.file`, `qa2-file-url.png` |
| No persistent UI/HUD/text | **pass** — `body.innerText === ''`; only `#stage` + canvas visible; 0 buttons/inputs/links; centre hit = canvas; scroll == viewport; no scrollbars; canvas aria-label + title set | `qa2-report.desktop.dom`, `qa-report.dom` |
| Hero framing desktop | **pass** — final build 1600×1000 plinth 133–1360 × 330–941; 1920×1080 249–1573 × 360–1024; 1280×720 166–1049 × 240–683 | `qa4-default-1600x1000.png`; `qa4-report.json` |
| Hero framing landscape | **pass** — final build 844×390 plinth 165–643 × 130–370 (inside) | `qa4-report.json` |
| Hero framing portrait | **pass** — final build 390×844 → 23–339 × 378–536; 820×1180 → 49–713 × 498–829; 360/414/430 widths inside | `qa4-mobile-390x844.png`, `qa4-mobile-820x1180.png`, `qa4-report.json` |
| Orbit drag (left mouse) | **pass** — final: az 0.519→0.159, radius constant 29.73 (earlier build: az 0.528→−0.343, polar 1.086→1.049) | `qa4-report.json`, `qa2-report.json` |
| Wheel zoom clamps | **pass** — in → radius 9.20; out → radius 46.00 (new maxDistance) | same |
| Pan clamp (right-drag) | **pass** — target clamps (−2.6, 3.4, 2.6) and (2.6, 0.55, 0.32); radius constant | same |
| Polar clamp | **pass** — polar 1.48 (low) / 0.28 (high) exact | `qa-report.interaction` (engine clamp unchanged) |
| Cursor feedback | **pass** — `grab` → `grabbing` while pointer down → `grab` | `qa2-report` |
| Reset: double-click / R | **pass with tiny drift** — returns to hero; R exact after inertia settles; residual ≤0.09 m otherwise | D6 |
| Touch (390×844, DPR2, hasTouch) | **pass** — final: 1-finger drag az 0.519→0.159; pinch-out 29.73→13.04; pinch-in →46 clamp; touch-action none; canvas 390×844 backing 780×1688; no page scroll | `qa4-report.mobile` |
| Resize sweep 1600→1920→1280→844×390→900×700→390×844 | **pass** — fov 31/31/31/31/35.5/75.4, backing & canvas css follow, scroll==viewport, no errors console | `qa2-report.desktop.resize` |
| Door auto-cycle (17.5 s) | **pass** — x 0.4475→−0.1525 (opens 4.4–5.3 s, holds to 8.2 s, closes 8.2–9.2 s); observed open runs phase 5.16–8.41, closed from 9.19, reopening 4.45–4.51; LED red→green; spill 0.14→0.50 | `qa2-report.desktop.timelineSummary`; `qa-door-closed.png`, `qa-door-open.png`, `qa2-door-open.png` |
| Traffic signal (16 s) | **pass** — green 0–7.2 → amber 7.2–9.2 → red 9.2–16; sampled transitions 7.1–7.4, 9.1–9.5, 16.0; on 2.3 / off 0.08; ped signal syncs | `qa-signal-green/amber/red.png`; timeline |
| Sign flicker | **pass, subtle** — main sign r: median 1.189, max 1.22, occasional dips to 0.845–0.876 (~30% for ~60 ms, once per 12.4 s) | timeline analysis |
| FX animated over time | **pass** — 600 ms frame diffs (mean abs): skyRain 1.58–1.60, glassFront 1.69–2.38, roadWet 3.73–3.99, sidewalks 1.62–1.69 vs static baseline 0.70–0.72; 14 FX objects (rain-veil/mid/near, crowns, eave-drips, gutter-streams, eave-impact-rings, puddle-sheen/water, glass-rain-front/side, mist-haze, lamp-cone, lamp-motes) | `qa-fx-a/b/c.png`, `qa-report.fxDiff` |
| Built size | **1,296,791 B (1.27 MB)** single HTML, fonts inline; no external URLs in built HTML | `wc -c preview.html` |
| Preview matches src | matched at first pass (`3f90a84d`) and 2nd rebuild (`2d73c108`); at final sweep preview changed during testing (3022c26a → cf48061a) while src produced a4e60eeb — **rebuild & re-verify once locked** | hashes in transcript |

## Requirement coverage checklist
Legend: **P** present & visible/reachable, **W** present but weak (hidden / small / partially occluded), **M** missing. Evidence in parentheses.

### Brief / feel & global look
| Requirement | Status | Notes / evidence |
|---|---|---|
| Rainy-night Japanese convenience-store corner diorama, collectible resin feel, floating plinth in studio void | **P** | `qa3-default-1600x1000.png`; dark indigo/teal, warm cream+tangerine, coral 24H, mint vending, gold lamp |
| Original brand あまやどりマート / AMAYADORI MART (24H), logo, original in-world brands | **P** | fascia + projecting sign + mats + vending; 雨宿りサイダー/ラムネ/ほうじ茶 etc. (`qa-close-storefront.png`, `qa-close-rightside.png`) |
| Toon shading, crisp cel colours, dark indigo depth-edge ink lines, bloom, no photorealism | **P** | visible across all shots; edge pass + bloom + ACES grade present |
| Real planar wet-road reflection + glossy sheen + light streaks | **P** | lamp/vending/teal/coral reflections visible on road & puddles; `world.mirror` Reflector; `qa3-default` road |
| Square layered plinth, brass pinline, etched plaque, complete in hero view | **P** | `qa3-default-1600x1000.png`; 1600/1920/1280/900×700/844×390 inside; portrait clip D3 |
| Complete square base, no background buildings (studio void + gradient) | **P** | `qa-orbit-high.png`, `qa-orbit-back.png` |
| Japanese copy correct & natural; no real brands | **P** | あまやどりマート / 雨宿り町三丁目 / 止まれ STOP / 通学路 / 30 / おにぎり / HOT SNACK / おでん / 24時間営業 — all legible; nothing suspicious found |
| No people / silhouettes / mannequins | **P** | none visible; source only an apron on a hook (`interior.js:624`) |
| 100 % procedural geometry + canvas art, no external runtime network | **P** | 1 request only; fonts inline |

### Store shell & ground (lead)
| Requirement | Status | Notes / evidence |
|---|---|---|
| Fascia sign あまやどりマート + logo + 24H; side/projecting signs | **P** | `qa-close-storefront.png`, `qa-close-rightside.png`, `qa-close-alley.png` |
| Big front glazing + wrap-around right glazing + mullions; counter seen through side glass | **P** | `qa-close-rightside.png`, `qa-close-counter.png` |
| Automatic double sliding door + LED status + door mat + threshold spill | **P** | door x 0.4475→−0.1525; LED red→green; spill 0.14→0.50; `qa2-door-open.png` |
| Awning, gutter/downpipe, canopy lights, wall vents/AC | **P** | `qa-close-storefront.png`, `qa-orbit-back.png` |
| Interior warm glow, hanging ceiling light bars, open-top cutaway | **P** | `qa-orbit-back.png`, `qa-orbit-high.png` |
| Two zebra crossings, stop line, 止まれ, road arrows, lane dashes, parking bays P1/P2, kerbs, drain grates, manholes, rounded sidewalk corner | **P** | `qa3-default`, `qa-orbit-high`, `qa-close-alley` (30/止まれ), `qa-orbit-right` (manhole, grates) |
| Wet road reflections / puddles / rain | **P** | see FX row; puddles readable on road, sidewalk, alley; ripple rings visible in `qa-close-alley` & `qa-close-storefront` |
| Optional kei van | **M (optional)** | both bays empty — allowed; right bay intended empty. No issue |

### Interior (interior-artist) — verified via close-ups `qa-close-storefront/counter/rightside/alley` + back/high orbit
| Requirement | Status | Notes |
|---|---|---|
| Back-wall glowing drink cooler bank + cold-drinks header | **P** | colourful bottle wall visible through front & side; `qa-close-storefront` |
| Left-wall multi-deck bento/onigiri/sandwich case, header tags | **P (W at hero)** | present; "おにぎり" header readable in `qa-orbit-right`; detail reads best in zoom |
| Two low gondola shelves with dense colourful goods + category headers + end-caps promo boards | **P** | `qa-close-storefront`, `qa-close-counter`, `qa-orbit-back` |
| Counter along right wall: POS, card reader, acrylic partition, hot-snack warmer, oden pot, coffee machine, 100円 tag, donation box | **P** | `qa-close-counter` / `qa-close-rightside` (warm case, oden pot, coffee, registers all readable) |
| Front-zone magazine rack, ice-cream freezer "アイス", basket stack | **P** | `qa-close-storefront`, `qa-close-alley` (magazines, freezer, baskets) |
| Hanging promo lightboxes (HOT SNACK, おでん, おにぎり, 新発売, いちご等), wall posters (雨の日ポイント2倍, カフェラテ等), price tags | **P** | `qa-orbit-back` (HOT SNACK, おでん, いちご?), `qa-close-counter`, `qa-orbit-right` (posters) |
| 3 slim ceiling light bars on rails; tiny screens/LEDs; steam; no flicker-heavy gimmick | **P** | light bars seen in back/high views; `qa-orbit-back` |
| No people | **P** | none |

### Street / exterior (street-artist)
| Requirement | Status | Notes |
|---|---|---|
| Two glowing vending machines (warm cream+coral, cool teal+mint), drinks, buttons, prices, side panels | **P** | hero pair clearly readable `qa-close-storefront.png`, `qa-close-rightside.png`; glow pools on pavement |
| Recycling station: 3 bins もえるゴミ/かん・びん/ペットボトル + plate | **W→P** | clearly visible/labelled from right orbit `qa-close-rightside.png`; mostly hidden behind vending in hero view (`qa-crop-right-corner.png`) |
| Mama-chari bicycle: basket, rack+parcel, frames, spoke wheels, fenders, saddle, kickstand | **P** | `qa-close-alley.png` (lovely), `qa-crop-front.png` |
| Umbrella stand with 4–5 umbrellas near door | **W** | present beside door-left (`qa-close-alley.png` ~x 1250–1350, y 600–695; `qa-crop-front.png`); small/dark at hero scale |
| Corner street lamp: tall pole, curved arm, shade, warm bulb/halo, base, plate, direction board | **P** | `qa-close-storefront.png`; halo oversized in side orbits (D9) |
| Utility poles ×2 (hazard band, transformers, crossarms, insulators, plates), 5–7 sagging wires + telecom, above 5.1 m | **P** | `qa-orbit-back.png`, `qa-close-alley.png`, `qa3-default` |
| Far traffic signal: 3-lamp horizontal head, hoods, green→amber→red 16 s loop, glow, ped box | **P** (rear blank D4) | `qa-signal-green/amber/red.png`; front great, back blank |
| Guard rails front & right curb, posts, reflectors | **P** | `qa-close-rightside.png`, `qa-crop-front.png` |
| Notice board with roof, 6 original posters (秋祭り, 迷い猫, 雨の日は安全運転, 資源ごみの日, 防災訓練, child drawing), lamp | **P/W** | fully readable `qa-orbit-left.png`, `qa-close-alley.png`; heavily overlapped by pole/30/止まれ in hero (D8) |
| Alley: AC outdoor units, pipes, crates, wooden fence, potted plants/hydrangea, string lights, noren あまやどり横丁, lantern, cat?, crates | **P/W** | noren, lantern, string lights, plants, fence, crates clearly in `qa-close-alley.png`; AC units on store left wall exist (`street.js` ~2643) but are largely hidden behind the board/crates from tested orbits |
| Roadside: red postbox, 止まれ+STOP sign, 通学路 diamond, 30 disc, A-frame おでん sign, green utility box, pots, drain grates | **P** | `qa-close-alley.png`, `qa-close-storefront.png`, `qa-close-rightside.png` |
| Alley/notice-board lamp + warm pools | **P** | `qa-close-alley.png` |
| Optional kei car | **M (optional)** | skipped — allowed |

### Atmosphere / FX (fx-artist)
| Requirement | Status | Notes |
|---|---|---|
| Continuous rain (near/mid/far), wind slant, readable vs dark & lit | **P** | visible in all hero shots; sky diff 1.58–1.60 vs baseline 0.70; 14 FX objects |
| Eave drips from awning/gutter + impact rings/streams | **W→P** | systems present (`eave-drips`, `gutter-streams`, `eave-impact-rings`) and animating (diff); individual drops not resolvable in a still at hero distance (visible on close-up `qa-close-alley` droplets) |
| 8–12 puddles w/ ripples + neon sheen on road/sidewalk/alley | **P** | ~10 puddles readable; roadWet diff 3.73–3.99; ripple rings visible in `qa-close-alley`/`qa-close-storefront` |
| Rain on glass (front, gated off door; side) | **P** | glassFront diff 1.69–2.38; droplets visible on side window in `qa-close-rightside.png` / `qa-close-counter.png`; subtle at hero |
| Mist/haze, lamp light cone, floating motes | **P/W** | lamp cone + halo strong in side orbits; mist subtle; motes present (2 point clouds) |
| No heavy fog / whiteout; no post FX from modules | **P** | scene reads crisp |

### Interaction / deliverable / non-functional
| Requirement | Status | Notes |
|---|---|---|
| Drag to orbit, wheel/pinch zoom, optional right-drag pan, clamps, damping | **P** | all measured; see table above |
| Cursor feedback (grab/grabbing), context menu suppressed, pinch/gesture defaults suppressed | **P** | measured; `touch-action:none` |
| No persistent UI/HUD/buttons/overlays | **P** | DOM audit; only #stage + canvas |
| Transient loading state (no text/controls) | **P (code) / unverifiable paint** | `body::before` ambience present, bodyText empty; but main thread blocks and CDP cannot capture during load (D1) |
| Single self-contained HTML, loads offline, no network | **P** | preview.html 1.27 MB; file:// ready; no external requests |
| Deliverable at `index.html`; runnable `npm run preview` | **M** | D2 |
| Responsive desktop/landscape/portrait | **P / W** | desktop+landscape inside; portrait clips 7–8 px (D3) |
| Mobile touch + performance | **P** | 55 fps avg @DPR2 (p95 33.3), all touch gestures work |
| Performance (desktop) | **P (risk)** | 59.6 fps, p50/p95 16.7 ms; 2,432 calls, 1.21 M tris (D5) |

## Notes on evidence files
- **Final build (be9130d2):** `qa4-default-1600x1000.png`, `qa4-mobile-390x844.png`, `qa4-mobile-820x1180.png`, raw `qa4-report.json`; `qa-report.md` (this file).
- Earlier builds: `qa-report.json`, `qa-extra.json`, `qa2-report.json`; hero `qa3-default-1600x1000.png` (same H1 cam, previous sha).
- Hero: `shots/qa3-default-1600x1000.png` (latest cam), `shots/qa2-default-1600x1000.png` (prev cam), `shots/qa-1920x1080.png` (old cam), `shots/qa2-1920x1080.png` (prev cam).
- Mobile: `shots/qa2-mobile-390x844.png` (prev cam, fov 68) — latest measured −7px clip; `shots/qa2-landscape-844x390.png` (prev cam); latest landscape is inside per projection.
- Orbits: `qa-orbit-left/back/right/high.png`; close-ups: `qa-close-alley/storefront/rightside/counter.png`; crops: `qa-crop-front/door-closed/right-corner/left-corner/back-left.png`.
- Signals: `qa-signal-green/amber/red.png`; doors: `qa-door-closed.png`, `qa-door-open.png`, `qa2-door-open.png`; FX: `qa-fx-a/b/c.png`; offline: `qa-file-url.png`, `qa2-file-url.png`.
- Raw: `shots/qa-report.json` (first build), `shots/qa-extra.json` (cold variants + resize), `shots/qa2-report.json` (2nd rebuild: interaction, timeline, mobile, file), plus console output for `qa-latest.mjs`/`qa-perf2.mjs` in transcript.
