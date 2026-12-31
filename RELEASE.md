# Roadfinity release audit

**Decision — private preview only.** No live deployment or ad integration was performed. The owner identified the CGTrader listing. The public GLB has been replaced by [protected delivery](VEHICLE_PROTECTION.md). Rights to the branded design remain under review. See [source notes](ASSET-NOTES.md). Physical phone performance remains open.

The performance numbers and distribution sizes below describe the earlier static release candidate. Protected delivery now requires a Node function, an encrypted resource and a server secret.

## Baseline before edits

The project already had a separate React site and Three.js driving entry, a deterministic player-relative road, ten recycled chunks, instanced vegetation and props, one directional shadow map, distance-based scenery, nine traffic types in a twelve-car pool, a pooled hazard set, KTX2 and meshopt traffic models, automatic resolution scaling and a dynamically imported garage. I retained those systems. Baseline tests passed 28 of 28. npm reported zero known vulnerabilities.

The site relied on hash routes, one shared site title and manual asset notes. There was no deployment manifest, sitemap or per-page preview metadata. The build copied the source GLBs directly. Low loaded every traffic detail level. Relax built unused traffic objects. Particle allocation used the highest capacity on every device. Offscreen buffers lacked a shared shutdown path. A failed player load could still allow Start. Stored camera and weather values could be invalid. The available art notes explicitly flagged the player vehicle rights and missing source textures. No advertising provider, analytics service, publisher credentials or trusted reward backend were present.

## Changes in this pass

Paths are relative to the project root. Pre-existing local changes and unrelated files are excluded from this list.

| Files | Purpose |
| --- | --- |
| `.gitignore`, `.env.example`, `package.json`, `package-lock.json`, `vercel.json` | Environment hygiene, locked build and test dependencies, scripts, static hosting and cache headers |
| `tools/pack.mjs`, `tools/pages.mjs` | Check files and wheel names, compress GLBs and textures, generate metadata, routes, sitemap, robots and license copies |
| `index.html`, `play.html`, `public/icon.svg`, `src/site.jsx`, `src/site.css` | Real page paths with legacy hash entry support, accessible labels and focus, privacy text and dormant menu placements |
| `src/placements.js`, `src/progress.js` | Deny-by-default placement policy and save validation |
| `src/assets.js`, `src/vehicle.js`, `src/fleet.js`, `src/traffic.js`, `src/world.js`, `src/quality.js` | Compressed asset decoding, Low fleet selection, Relax allocations, fog-aware visibility and conservative touch Auto preset |
| `src/main.js`, `src/showroom.js`, `src/dispose.js`, `src/optics.js`, `src/probe.js`, `src/precipitation.js`, `src/weather.js`, `src/wet-road.js` | Loading failures, resource cleanup, weather buffers, skipped reflection work and partial buffer updates |
| `tests/audio.html`, `tests/release.test.js`, `tools/browser-check.mjs`, `tools/weather-check.mjs`, `tools/journey-check.mjs`, `tools/drive-check.mjs`, `tools/benchmark.mjs` | Test icon, regressions, UI and audio checks, endurance and performance runners |
| `README.md`, `ASSET_LICENSES.md`, `MONETIZATION.md`, `RELEASE.md` | Setup, deployment, attribution, eligibility design and results |

## Asset measurements

File sizes in bytes, before HTTP transfer encoding. The vehicle uses WebP quality 91 with a 1024-pixel bound. The source was already at or below that size. The optimizer retains named nodes and material boundaries. WebP is lossy. Original files are untouched.

| Resource | Original | Production |
| --- | ---: | ---: |
| Player GLB | 7,519,116 | 4,281,864 |
| Embedded images inside that GLB | 1,288,201 | 381,300 |
| Roadside GLB | 2,506,688 | 957,920 |
| Traffic GLBs requested on Low | 13,010,116 | 1,049,056 |

Low loads nine simplified traffic meshes and omits close-up wheel animation and detailing. Medium and higher retain the full fleet with dynamic detail levels. Relax skips traffic. The first two GLBs together shrink by 47.7%. Traffic savings apply to requests on Low. The full distribution contains 70 files totaling 23,203,241 bytes.

## Build and regression results

- Windows, Node 24.19.0, Vite 7.3.8. A separate clean install from a copy of the required working files passed `npm.cmd ci`, build and all 32 Node tests. The public-origin test used the reserved example domain only for local output verification. Nine URLs are indexable in this configuration. The normal local build stays unindexed.
- The browser run used isolated profiles in headless Chrome 159.0.8154.113 and Edge 159.0.4402.78. Both are Chromium browsers. Portrait 390 × 844 and landscape 844 × 390 with simulated touch at DPR 2 were tested on the desktop GPU.
- Tested navigation across ten menu and information pages, direct page titles and descriptions, garage model and reset, all five driving modes, acceleration, steering keys, braking, pause, restart, camera fade interruption and touch input. A separate Chrome run saved the settings, earned five coins over five seeded crashes, bought a speed upgrade and reloaded the garage and records.
- All ten weather selections ran in development on Medium for at least 180 m each. Screenshots showed the changes after blending. Offline Web Audio checks passed 50 mode and weather combinations plus mute, restart, pause and individual buses. These are signal checks, not a listening panel.
- Node tests cover route continuity across chunk boundaries and long distances, collision and traffic logic, presets, local saves, disposal and placement eligibility. They do not prove every possible driving scenario or device.

## Open items

1. See [vehicle rights](ASSET_LICENSES.md) and [missing source maps](ASSET-NOTES.md). Keep access restricted. No public launch has been authorized or attempted.
2. Test physical Android and iOS hardware, Safari and Firefox. The 30 FPS mobile target is unverified. Browser JS heap excludes GPU allocations, and an endurance run cannot prove absence of leaks.
3. The deferred Three.js and vehicle chunk is about 676 kB minified, 177 kB gzip. Vite reports its size and ignores Lucide client directives. npm also warned about the esbuild postinstall allow-list on this host. Clean install and compilation completed. Asset downloads for higher graphics presets remain substantial.
4. Supply a production origin and a support mailbox. A blank mailbox leaves the recipient to the visitor. Saves are per origin and can be edited or cleared. No server validates rewards. Ads and ad tracking remain off. Review [the integration requirements](MONETIZATION.md) before adding a provider.
5. Ensure existing untracked project assets and modules are included when preparing a source commit. The build needs all files in the project map. Check the actual host and headers after a separately approved deployment.

## Continuous drive

Headless Chrome on Intel Iris Xe through ANGLE D3D11 ran the first compressed production candidate for 1,203 seconds at Low, 1280 × 720 CSS pixels, 998 × 561 drawing buffer. The seeded Relax run held W, reached 150 km/h and covered 49.77 km. It completed without a console error or stopped distance counter. The mean of 40 roughly 30-second frame callback samples was 59.57 FPS. The slowest window averaged 47.78 FPS. Other tests shared the machine during part of the run. This does not measure minimum instantaneous FPS.

| Elapsed seconds | Distance in km | Chrome JS heap in decimal MB |
| ---: | ---: | ---: |
| 30 | 1.21 | 33 |
| 303 | 12.26 | 42 |
| 603 | 24.76 | 58 |
| 903 | 37.27 | 54 |
| 1053 | 43.52 | 30 |
| 1203 | 49.77 | 49 |

Heap samples ranged from 30 to 58 MB with repeated declines. GPU memory was not sampled. Chunk continuity was checked separately by the Node tests. This run preceded the final fog culling, Relax allocation and save validation changes. The later build passed both browser suites and the checks below.

## Storm Survival benchmark on the final build

Headless Chrome on the same Intel Iris Xe laptop-class GPU with no concurrent endurance run. Each fresh profile drove with traffic and thunderstorm effects for a three-second warm-up and one 12-second sample. Desktop viewport was 1280 × 720. Phone emulation used 844 × 390 and DPR 2. Rates measure animation frame callbacks. Small differences across short runs do not rank presets. Time to Start includes local navigation, asset preparation and shader work, and varies with caching. It is not a download estimate for a hosted site.

| Preset | Drawing buffer | FPS | 95th percentile frame interval | Time to Start |
| --- | --- | ---: | ---: | ---: |
| Low | 998 × 561 | 59.01 | 18.0 ms | 8.18 s |
| Medium | 1280 × 720 | 59.08 | 22.0 ms | 9.89 s |
| High | 1280 × 720 | 60.02 | 21.8 ms | 4.21 s |
| Auto, emulated landscape phone | 658 × 304 | 60.00 | 17.8 ms | 1.38 s |

No browser console errors were detected in these runs. The mobile result uses the PC graphics hardware and cannot establish phone FPS.

## Protected vehicle follow-up

The protected build passed 35 of 35 Node tests and npm reported zero known vulnerabilities. Static output contained 69 files totaling 18,922,896 bytes, with the encrypted 4,281,872-byte vehicle package outside that output. The configured master key was absent from both public trees. Both local servers returned 404 for the former GLB and private resource paths and 405 for direct GET requests to the API. Tests exercised rejected origins, invalid keys, modified responses, distinct ciphertext across loads and temporary URL cleanup.

Headless Chrome and Edge passed the production preview checks for the garage, five modes, keyboard controls, camera fade interruption, restart and touch emulation. Chrome passed ten development weather selections, 50 offline audio combinations, five crash and restart cycles, a garage purchase and persistence after reload. This pass did not repeat the 20-minute benchmark, run on a physical phone or deploy to Vercel. Review [the new delivery and secret requirements](VEHICLE_PROTECTION.md) before any publication.
