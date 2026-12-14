# あまやどりマート — Art direction & UX review
Reviewer: art-director (task-4) · reviewed preview.html rebuilt 20:42:52, 14 Dec 20:43 (matches shots/full-12.png).
Evidence screenshots are in shots/review-*.png; scripts in shots/qa-artdir-*.mjs.

## Verdict
The piece is already strong: unmistakably a rainy-night Japanese combini diorama, with a genuinely lovable, richly stocked interior and a collectible plinth. No blocking bugs: clean boot, zero console errors/warnings, no DOM/UI text, OrbitControls drag + wheel work, and no clipped highlights (measured 0 px >242 in fascia/interior/zebra regions; maxima 232–247). The remaining work is polish, not rescue.

## P0 — blocking
None.

## P1 — high-impact polish (recommended before lock)

### 1. Default framing is now safe but a little too far/calm — the storefront & interior lost hero scale
Current build: CAM_START (14.5, 15.73, 25.2) → effective target (0, 0.55, 0.32), FOV 31. Measured: lit diorama ≈ 975×706 px (spans x≈306–1281, y≈178–884 of 1600×1000 by blurred threshold; plinth ≈ x 200–1340 / y 155–935). That is ~70% width, fine margins (≈L13% / R17% / T~11% / B~7%) and the whole plinth is safely in frame — the earlier bottom-clipping is fixed.
BUT the store is now only ~440 px wide (27.5% of frame; fascia title ≈28 px tall), so at 1600×1000 and 1440×900 the interior reads as a warm glow; the shelf/price/counter detail only appears after zooming. The calmer wide shot is a valid 'object in a dark field' look, but it under-sells the best asset.
Recommendation (evidence: shots/review-28-camH-recheck.png): split the difference — lookAt([12.7, 11.6, 22.2], [0.2, 0.55, 0.30]) (same FOV 31). Measured diorama ≈ 1177×841 px (≈82%×84% of frame, margins ≈L90/R180/T85/B50), store ≈+14% larger, and the lower 22° elevation shows more glass/interior and a much more legible wet reflection while the plinth still reads as a clean square/diamond. If you prefer the current elevation, shots/review-16-camB.png (12.0, 13.4, 20.9)→(0.15, 0.55, 0.25) also fills the frame better.
Note: CAM_TARGET.y is 0.22 in src/engine.js but clampTarget() raises it to 0.55 at runtime (camera y also gets +0.33), so the source constant is misleading; set CAM_TARGET.y = 0.55 (or lower the clamp minimum to ~0.1) if you want a lower aim.

### 2. Portrait (820×1180) framing is still far too small
At aspect 0.695 the resize() branch sets FOV 68° with the same camera distance, so the diorama only fills ~64% width × ~33% height, floating in a huge empty navy field (above and below ≈400 px each). Evidence: shots/review-13-portrait-820x1180.png.
Fix: asp < 0.72 ? 50.0 (one constant). Tested: FOV 50 at 820×1180 fills ~92% width × ~40% height, centered and confident (shots/review-30-portrait-fov50.png). Inherently a wide diorama on a tall screen, so ~40% height is near the practical max without cropping the plinth.
Landscape 844×390: verified fit, ~58% width × ~80% height, plinth fully inside — OK (shots/review-29-landscape-844x390.png). 1440×900, 1024×768, 1024×800 all fine for clipping.

### 3. Hero vending pair is covered by the street-lamp post + its two plaques (street.js)
At default and especially when zoomed (the way people will inspect it), the lamp pole stands in front of the teal cold machine's left third and the two hanging plates cross both machines: the rounded '雨宿り町 三丁目' plate hits the teal machine's 'つめた〜い' header and the 'あまやどりマート ←' arrow plate sits across the lower middle of both fronts. The A-frame 'おでん' board covers the orange machine's lower-left. Net effect: the two vending machines read as glowing slabs at default; their hero canvases (bottles, prices, 雨宿りサイダー, ラムネ) are only fully readable from the side orbit. Evidence: shots/review-crop-right.png, shots/review-19-wheel-zoomed.png, shots/review-21-minzoom.png; compare shots/review-06-right.png where they are unobstructed and gorgeous.
Fix (cheap, no collision risk): move lamp base from (3.42, 2.78) toward the outer corner to ≈(3.68, 2.98) (or +0.28 x, +0.16 z); move the two plaques up the pole to y ≥ 2.25 (above the vending tops at 2.06) or onto the store-facing side; shift the A-frame from its current spot to ≈(1.72, 1.95) between door and corner post. Re-check default + wheel-zoom.

### 4. Warm wet-road reflection turns muddy/contour-banded at the higher default elevation
In the default view the shop's reflection in front of the store becomes a large ochre-brown smear with topographic swirl/quantisation rings that reads like an oil slick; it swallows the P2 bay edge and the lane dash and is the least 'clean cel' surface in the frame. Evidence: shots/review-crop-road.png (current build). From the low orbit the same reflection is superb — clear mirrored mullions, sign glow and lamp pillar (shots/review-20-low-orbit.png) — so this is angle/blur, not a broken mirror.
Fix if there is time: reduce ripple amplitude / blur by ~25–35%; shift the warm multiply tint from brown toward amber–peach (lighter, more saturated highlights, cooler/deeper navy troughs); add a touch more vertical streak structure so window/sign shapes survive. Lowering the default camera (P1 #1) also improves this for free.

## P2 — quick wins / nits (in priority order)
- **Fascia subline clipped at the right corner** (store-art): '年中無休・ATM・COFFEE・COPY' loses the Y behind the right corner mullion — reads '…COP'. Visible at default, in facade close-up and door-open zoom. Evidence: shots/review-crop-sign-right.png, review-crop-door-open.png. Shrink the subline ~8% and/or right-pad it ~24 px, or drop 'COPY' (『年中無休・ATM・COFFEE』).
- **Left-cluster overlap at default**: the 止まれ triangle sits directly over the notice board's left half, the 30 limit sign over the utility pole, and 通学路 over the stop pole. Lively, but the charming posters (夏祭り / 迷い猫 / 防災訓練) are unreadable from the hero view. Evidence: shots/review-crop-left.png vs the lovely shots/review-04-left-alley.png. Move the stop-sign post ~0.25 m toward the camera/right, or nudge the notice board 0.3–0.4 m left (+0.1 y) so all posters clear the triangle.
- **Ceiling rig reads as heavy black bars**: the rail beams crossing the open top are thick and near-black; at default and top-down they slice the glowing interior into quadrants and compete with the slim lamp bars. Evidence: shots/review-07-top.png, review-01-default.png, review-28-camH-recheck.png. Slim them ~25–30% and/or lift to deep teal (#1e3d47) with a subtle highlight so they read as structure, not slats.
- **Traffic signal inactive lenses too saturated**: when green is lit the red and amber lenses still read as bright coloured dots — at default the head looks slightly 'all lit'. Dim the two inactive lenses ~25–30% (or desaturate to dark lens colour) so the active phase reads at a glance. Evidence: shots/review-crop-topstrip.png, review-01-default.png.
- **Bicycle silhouette loses the frame at default**: the teal step-through / basket / paper bag are lovely in the low and left views, but at default the dark wheels + dark teal frame sink into the dark glazing. Evidence: review-20-low-orbit vs review-crop-interior.png. A small warm rim/bounce or slightly lighter frame teal (e.g. #2f8f90) and tyre (#2a3440) would keep the icon readable without losing the night mood.
- **Rear orbit wall is a large flat dark-teal plane** with a muddy gold halo on the back parapet from lamp bloom and a mirrored 'あまやどり横丁' noren at the far right. Evidence: shots/review-05-rear.png. If time allows: one horizontal cladding seam, a small stencilled logo/address plate or service poster, and slightly lift the rear lamp; render the noren back as plain indigo (separate back-side plane).
- **Side-road puddles read as violet cloud-shaped stains** (two near the 止まれ area) more than wet pools; a slightly tighter edge falloff and a hint of the signal/lamp colour in them would help. Minor.

## What is working — keep it
- **Storefront & interior**: warm full shelves, dense tidy colour-block products, magazines, ice-cream freezer, coffee/oden/hot-snack counter, staff door, posters, queue decals, ceiling lightboxes. Japanese copy is natural and correctly set; hero text is crisp at close range (review-02-facade.png, review-03-counter.png, review-19-wheel-zoomed.png).
- **Branding**: umbrella mark, cream + coral fascia, 24H pill, '雨の日も、まちの灯り。' — cohesive and ownable; side and blade signs tie in.
- **Plinth & wet street**: navy lacquer + brass pinlines + engraved plaques (雨宿りマート / 雨宿り町三丁目) sell the 'collectible resin diorama' premise; road markings, parking bays, manhole, 止まれ and zebra are crisp.
- **Low-orbit money shot** (shots/review-20-low-orbit.png) is a genuine anime key frame — worth keeping in mind as the emotional target for the default.
- **Depth-edge ink + bloom discipline**: clean indigo outlines with no noisy line clutter; bloom is restrained (no clipping measured); palette indigo/teal night vs cream/amber/coral interior holds together.
- **Living motion, calm**: layered rain reads clearly without white noise, eave drips + expanding sidewalk rings, puddle ripples, green→amber→red signal, auto doors opening every 17.5 s with LED red→green and warm spill, subtle fascia stutter, fans. No UI: body text is empty; only a grab cursor. Drag orbit / wheel zoom behave; min-zoom (13.6 dist) close-up is excellent.

## Files
Screenshots: review-01-default.png (current default), review-02-facade.png, review-03-counter.png, review-04-left-alley.png, review-05-rear.png, review-06-right.png, review-07-top.png, review-08-nofx.png, review-11-default-1440x900.png, review-12-default-1024x768.png, review-13-portrait-820x1180.png, review-14-door-open-default.png, review-19-wheel-zoomed.png, review-20-low-orbit.png, review-21-minzoom.png, review-22-topdown.png, review-28-camH-recheck.png (recommended framing), review-29-landscape-844x390.png, review-30-portrait-fov50.png (portrait fix), review-crop-*.png.
Scripts: shots/qa-artdir.mjs, qa-artdir-crops.mjs, qa-artdir-ux.mjs, qa-artdir-extremes.mjs, qa-artdir-cams.mjs, qa-artdir-cams2.mjs, qa-artdir-recheck.mjs, qa-artdir-last.mjs.
