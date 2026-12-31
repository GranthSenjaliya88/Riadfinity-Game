# Roadfinity traffic graphics

[Open the comparison gallery](graphics-review/traffic/index.html) to switch between the 5, 10, 25, 50, 75, 100, 150, 200 and 300 metre captures. The strip under the distant shots shows the same region enlarged with nearest-neighbour scaling. The individual PNGs are full frames from Chrome. The model sheets combine 400 × 250 renders, five views per row.

## What changed

The original pool had nine [CC0 Tevy families](public/traffic/CREDITS.md). It switched early to the cheapest source assets. The original sedan used its intermediate mesh by 10 m and the cheapest by 25 m. The latter stayed in use all the way to 300 m. At a distance, thin trim, static wheels, simplified windows and flat lamps were doing most of the work. The nine originals all loaded here. No missing network asset was needed to reproduce the problem. The old primitive fallback could also leave a substitute on screen after a loading failure.

| Family | Work visible in the inspection sheets |
| --- | --- |
| Five-door hatchback | Tapered roof and rear shoulders, paired rear light guides, grille and rack option |
| Sedan | More budget for reflective door and quarter panels, inset light strips and fitted front plate |
| SUV | Rear glass and pillars, taller lamp guides, exhausts and roof crossbars |
| Delivery van | Side graphics, dark glass, vertical lights and commercial trim |
| Commercial truck | Existing tow body, cab seats and headrests, stack and simplified distant equipment |
| City bus | Glazed cabin, front and rear light clusters, side branding and four retained wheel mounts |
| Pickup | Cab and bed profile, bumper inserts, vertical lights, optional rack |
| Taxi | Yellow fleet palette, side checks and roof sign |
| Muscle car | Long bonnet, external trim, lamp bands and optional spoiler |
| Sports fastback | Lower, swept cabin, sill extensions, intakes, wing and spoke wheels on sedan slots |

The sport model is a derivative of the sedan. It uses the same driving category. No new AI, route, physics or spawn rules were introduced. The other variations are trim and finish packages on the source models. The game still lacks distinct model generations for every category.

## Detail and shading

* The renderer fetches the compressed source once per family, uses Meshopt and KTX2 where present, and builds indexed reductions in a worker. It shares the results across pooled cars. If a primary fetch fails, it retries the matching secondary GLB. If both fail, drive preparation reports the problem. The worker has a main-thread fallback.
* The projected span accounts for the current projection, drawing-buffer height, body width, viewing angle and graphics tier. The reference thresholds are 53, 23, 11 and 5.3 pixels with 8% hysteresis. Complementary dither masks overlap for 160 ms. Teleports, inspection cuts and explicit forced levels skip the fade. The moving approach test recorded all four fades while checking wheel spin, braking and collider identity.
* Near rigs interpolate the existing wheel contacts and body suspension. Distant instances share a draw per visible family and level, with per-car pose, paint, lamps and transition state. Their tires use round geometry at the original hubs. Their glass uses baked gradients and seat silhouettes. Small components and truck equipment are simplified.
* Paint uses metallic, gloss, pearl, matte and weathered finishes. A separate deterministic paint sequence targets 25% white, 18% silver, 18% grey, 17% black, 8% blue, 6% red and 8% other, with yellow taxis. The finite pool and run order affect the actual mix. The atlas carries plates, glazing and two commercial designs. Grilles, light strips and trim are fitted against the source surfaces.
* The existing sun, fog, sky, wet road, tire spray, reflection probes and bloom continue to drive the scene. The update adds wet finishes, near tread normals and paint grain, contact patches and two shared short-range headlight beams on High and Ultra. The existing motorist signal and brake states drive the lenses. Reverse lighting uses negative signed speed.
* The preset pipeline retains ACES, sRGB display output, PCF shadows, a 0.1–680 m depth range, adaptive resolution on Auto, and 2× scene MSAA on Medium and High or 4× on Ultra where supported. Low and the direct fallback omit that postprocessing pass. Texture filtering uses mipmaps and up to 4× anisotropy for the new atlas and tread. No extra fog or depth blur was added.

### Geometry budgets

The ranges count the most detailed trim on each template. In-game totals depend on the options fitted. The truck is the most expensive LOD 3 model, at 1,666 triangles.

| LOD | Triangles per body including wheels | Sedan distances in the fixed 720p captures |
| --- | ---: | --- |
| 0 | 36,727–43,954 | 5, 10 m |
| 1 | 13,847–15,636 | 25, 50 m |
| 2 | 3,504–4,468 | 75, 100 m |
| 3 | 1,362–1,666 | 150, 200 m |
| 4 | 869–1,040 | 300 m |

## Measured results

Chrome on Intel Iris Xe, ANGLE D3D11, 1280 × 720 drawing buffer, Medium, 55° vertical field of view, seed 1. The matched lab uses the game road, vehicles, lighting, weather and postprocessing. It moves 50 vehicles along the same path with a scripted camera. It excludes the player model, UI, AI and solver time. Each result is the median of three 90-frame runs following 30 warm-up frames. FPS is limited by the display. CPU measures JavaScript frame submission, and draws and triangles include every scene pass.

| Metric | [Original](graphics-review/traffic/before/results.json) | [Upgraded](graphics-review/traffic/after/results.json) |
| --- | ---: | ---: |
| Mean FPS per run | 60.0 | 60.0 |
| Median frame time | 16.7 ms | 16.7 ms |
| 95th percentile | 16.9 ms | 16.9 ms |
| Median CPU submission | 5.5 ms | 4.4 ms |
| Draw calls | 498 | 333 |
| Submitted triangles | 594,376 | 535,812 |

The dense sample uses the same positions and palette, with the sports derivative filling the tenth slot of each group in the new fleet. The archived build lacked a sports variant, so the gallery compares only shared models and shows the sports car separately. Distances are measured along the road from the camera station to the car centre. The same lateral offset of 1.35 m is used for the 5 m shot in both builds. Background and camera settings are fixed per comparison. Weather and reflection effects can vary by frame.

### Full game on the same GPU

The [capture run](graphics-review/traffic/drive/results.json) and [repeat runs](graphics-review/traffic/drive/repeat.json) use the actual player, AI, road, UI, F6, 50 active vehicles and Medium settings. Each observation covers four seconds starting at 0.07 km on the alpine seed. The repeat sequence uses a fresh page for each mode followed by two restarts. The original capture run also tested a switch to High, which has a different GPU cost.

| Mode | Capture run | Repeat sequence | 95th percentile range |
| --- | ---: | --- | --- |
| Infinite, clear | 46.0 FPS | 52.0, 49.3, 60.0 FPS | 17.0–33.4 ms |
| Storm | 55.7 FPS | 53.2, 54.5, 59.5 FPS | 16.9–33.3 ms |

The first page took 15.9–16.4 s to enable Start in headless development Chrome. The second page took 4.1–4.5 s. These include all player and world assets, traffic preparation and shader setup. F6 estimated 40 MiB of fleet textures on this setup. The lab met the 60 FPS target, but live play still had stalls even after restarting. These short samples on one integrated GPU do not establish a sustained 60 FPS floor, mobile performance or a specific cause of the stalls.

At the longest ranges a car spans only a few pixels. Wheel spokes, edge details, model differences and lamp shapes become hard to read. Enlarged distant levels reveal angular panels and approximated interiors. The dither can show grain during a transition. The cabin glazing uses conventional tinted surfaces and the existing environment and local reflections. It has no true refractive volume or ray tracing.

## Collision verification

The fitted convex body is calculated once from the full structural shell, with the original belt-line rule for mirrors. The fit recognises the new tire and rim material IDs. Light inserts, added accessories, glass and effects stay out of the fit. Collision detection, the contact solver, AI, highway generator and F3 code are unchanged.

The [browser track run](graphics-review/traffic/track.json) measured all ten parked vehicles across Low → High → Low, with a maximum 1.184 mm difference between the four extrema of the LOD 0 structural mesh and its fitted footprint. A bus held alongside the player moved 0 mm during the preset change. The 150 km/h impact registered once and the shown separation was under 0.001 mm. The eight passes and two-sided gaps at 100, 150, 200 and 250 km/h cleared with 52 active vehicles, no hits and 100 health. [See the 250 km/h gap](graphics-review/traffic/gap250.png). The opposing-traffic, fence, median, ramp and underpass cases passed.

The final [keyboard drive](graphics-review/traffic/collision.json) showed a 4.50 mm separation on the sampled display frame, about 2.95 ms after contact. [F4 impact review](graphics-review/traffic/impact.jpg) showed 0.0000 m on the exact impact frame. An earlier run sampled a later separating frame at about 18.7 mm and missed the live tool’s 10 mm threshold. Both subsequent runs passed without changing that threshold or the solver. This display-frame check remains timing-sensitive.

All 103 Node tests passed, including the two new graphics checks. The production build passed. Vite still reports the existing large vehicle bundle and ignored React directives. The browser checks exercised all 18 paired gallery views and the lab’s distance selection, front steering, wheel spin, brakes and signals.

## Reproduce on Windows

Use a local Chrome install and the project dependencies. Start Vite in one terminal.

```powershell
npm.cmd run dev -- --port 5184 --strictPort
```

Open [the traffic lab](http://127.0.0.1:5184/tests/traffic.html) and select the model, camera, detail level, range and weather. A range change selects Highway. Drive animates the wheels, steering in the studio views, a pass in Overtake, or both carriageways in Dense traffic. The studio forces an uncluttered floor for inspection. Auto selects detail from the current camera.

Open [the game with traffic diagnostics](http://127.0.0.1:5184/play.html?mode=infinite&seed=alpine&trafficStats) or press **F6** during a drive. An asterisk marks a fade. Frame totals include all submitted passes. The vehicle row counts visible active cars, and reports both LODs during a fade. Texture memory is an estimate from unique traffic texture sources including mip levels, excluding shared render targets. GPU milliseconds use asynchronous WebGL timer queries when available. F3 and F4 retain their original controls.

In a second terminal, run the checks in sequence so the performance runs do not compete for CPU or GPU resources.

```powershell
$env:ROADFINITY_URL='http://127.0.0.1:5184'
node --test tests/*.test.js
npm.cmd run build
node tools/traffic-review.mjs review
node tools/traffic-drive.mjs
node tools/traffic-drive.mjs --repeat
node tools/verify-track.mjs traffic
node tools/live-collision.mjs traffic-check
```

The first capture command writes a new `graphics-review/traffic/review` directory. The archived baseline is protected by the tool. The live drive tools refresh the files in `drive`. The collision tools write to the system temporary directory under `roadfinity-final`.

## Files changed

| Area | Project files |
| --- | --- |
| Source model fitting, shaping, trim and asset credits | `src/coachwork.js`, `src/fleet-geometry.js`, `src/fleet-detail.js`, `src/footprint.js`, `src/assets.js`, `public/traffic/CREDITS.md` |
| Loading, wheel rigs, pooling, reduction and instancing | `src/fleet.js`, `src/fleet-worker.js`, `src/fleet-reduce.js`, `src/fleet-distance.js`, `src/traffic.js` |
| Shading, lighting and inspection | `src/fleet-materials.js`, `src/daylight.js`, `src/weather.js`, `src/main.js`, `src/traffic-inspection.js` |
| Tests, lab and capture tools | `tests/traffic-graphics.test.js`, `tests/traffic.html`, `tests/traffic-lab.js`, `tools/traffic-review.mjs`, `tools/traffic-drive.mjs`, `tools/track-drive.js` |
| Review | `TRAFFIC-GRAPHICS.md`, `graphics-review/traffic/` |
