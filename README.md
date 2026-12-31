# Roadfinity

A React and Vite site with a standalone Three.js driving page. It needs no player account. A same-origin Node function supplies the encrypted player vehicle. Vite runs this function locally.

**Release status** — Private testing only. The CGTrader source is documented. The public player GLB has been removed. Review the [vehicle safeguards and outstanding rights checks](VEHICLE_PROTECTION.md). Read [the asset register](ASSET_LICENSES.md), [release report](RELEASE.md) and [advertising handoff](MONETIZATION.md) before publication.

## Start on Windows

1. Use Node.js 24 with npm and a WebGL 2 browser. The tested Node version was 24.19.0.
2. Open a terminal in this folder. The private model key is already installed on the original workstation. On another machine provision it as described in [vehicle setup](VEHICLE_PROTECTION.md).
3. Run `npm.cmd ci` the first time.
4. Run `npm.cmd run dev` and open the local address shown in the terminal.
5. Press Ctrl+C in the terminal to stop the server.

Use `npm.cmd` instead of `npm` if PowerShell blocks npm scripts.

## Controls

- Use A/D or the left and right arrows to steer. The wheel centers progressively on release. At speed, steering assist helps the car settle parallel to the road.
- To take Exit 12 at cruising speed, steer right as you pass the overhead sign at 0.04 km. Cross the dashed line and release steering when the sign says **On exit**. Follow the ramp over the highway, check the gap on your right and merge into the left lane. Stay on the main road to pass underneath.
- Hold W/up to accelerate or S/down to brake. Keep holding the brake after stopping to select reverse. W brakes in reverse and then selects drive. With auto-acceleration enabled, release both in drive to cruise at 75 km/h.
- Hold Space for the rear handbrake or H for the horn. L switches the headlights manually. Lights start in automatic mode each drive.
- Escape or the pause button pauses the drive.
- On touch devices, hold the steering and pedal buttons. P applies the handbrake.
- On a standard gamepad, steer with the left stick and use the right and left triggers to accelerate and brake. The bottom, right and top face buttons operate the handbrake, horn and camera. The left bumper switches headlights.

- C or the camera button cycles through Chase, Cockpit, Hood, Low rear, Cinematic and Bumper.
- Select the Nissan GT-R in Garage and choose Cockpit in Settings to start behind the wheel. The GT-R uses a custom driver’s cabin with animated steering and live speed, gear, RPM and throttle gauges. Its exterior model retains the original tinted glass in the garage and other camera views.
- Press the backtick key or open `/play.html?mode=relax&debug` to show live wheel angles, suspension travel, slip, grip, speed, gear, RPM, ABS and traction-control activity, traffic count and timing. Open `/inspect.html` on the dev server and use A/D with the Front or Top view to inspect the model at low speed.
- The start and pause menus include Graphics quality and audio settings. Choose a preset to apply it immediately. While paused, select Resume Driving to continue the same journey. The first switch up from Low loads detailed traffic models in the background. Low uses a sky reflection. Medium updates a reduced-resolution mirror every third frame. High graphics updates a 576-pixel mirror every other frame and Ultra uses 704 pixels every other frame. Weather detail follows the graphics preset.
- In Vite development mode, choose a condition under **Dev weather** and start or resume. Select **Automatic** to restore the seeded forecast.

## Driving model

The simulation runs at 120 Hz with interpolation between ticks and a maximum of 12 ticks per frame. It integrates forward and lateral velocity and yaw in a road-relative frame. Separate tire forces, load transfer, spring and damper travel, and a speed-sensitive steering rack drive the model. Low-speed turns use rolling constraints. The player starts at 65 km/h as before. Reverse movement cannot earn distance twice.

In **Garage → Driving physics**, **Match vehicle** selects Chiron or GT-R NISMO handling with the corresponding body. Choose any of the nine presets to try a different drivetrain and chassis with the same visual model. Selecting a body restores its matching physics. The collision footprint follows the visible body.

The 80/20 balance is a design target. Wheel loads, grip, torque, gear changes, drag and yaw use the physics simulation. Speed-sensitive steering, countersteering, stability control and cruise assistance help with keyboard control. Turn off auto-acceleration in Settings to coast under engine braking. The player remains on the existing three-lane highway or flyover. The simulation does not model rollovers or structural damage.

Edit [the vehicle profiles](src/vehicle-profiles.js) to tune handling. Run `node tools/profile-check.mjs` to reproduce [the measurements](DRIVING-TEST.md#vehicle-physics-profiles).

## Graphics

Open Settings on the website to select Auto, Low, Medium, High or Ultra before driving. Auto uses reported hardware and measured performance from previous drives. In Auto, resolution adapts during gameplay. Touch devices start on Low and can advance to Medium. Manual presets retain their selected resolution budget. Motion blur is available on High and Ultra. Reduce motion disables it along with camera shake, speed zoom and camera sway. Reduce lightning flashes keeps the storm audio and rain.

The game needs WebGL2. When floating-point color targets are unavailable it draws directly with ACES and skips screen effects. Use HTTPS or localhost for Web Crypto. Build with `npm.cmd run build` and serve the API alongside the site. Static-only hosting cannot load the car. See ASSET-NOTES.md before public or commercial use.

## Audio

Open **Audio settings** before starting or while paused. Master, Engine, Weather, Gameplay effects and Music persist on this browser, alongside the website settings. Gameplay effects include menu clicks, road noise, passing traffic, impacts and rewards. Music starts at zero. Raise Music to enable **Afterglow**, an original instrumental score played by the browser. Its rhythmic accents respond to road speed. It works offline with the game and requires no audio file. Set Music to zero to disable it.

All vehicle and environmental sounds are original procedural Web Audio synthesis. No recordings are bundled. **Driving physics** in the Garage selects both the drivetrain and sound. Match vehicle selects the Chiron W16 or GT-R NISMO V6. An override changes the engine while keeping the selected body. In the drive mixer, **Audio quality** sets nearby traffic detail. Low uses up to two voices within 36 m, High uses six within 72 m and Auto uses two on Low graphics or four within 52 m otherwise. The player keeps the full engine bank at every setting.

The journey starts at 65 km/h, so the start sound blends into the moving drivetrain. Disable auto-acceleration and brake to a stop for idle. Hold S longer to reverse. A finished journey plays shutdown. Pause fades the current mix and suspends its clock. Resume continues the same engine.

Open `/play.html?mode=relax&audioDebug` to inspect RPM, gear, throttle, load, normalized boost, firing frequency, engine bus RMS, surface and nearby voice count. A plus marks a powered layer and a minus marks a coasting layer. Omit `audioDebug` to remove the panel. Press C to compare camera mixes.

With `npm.cmd run dev` on port 5173, run `node tools/audio-check.mjs` in another terminal. It runs the offline Web Audio suite at `/tests/audio.html` and drives both cars through Chrome with a temporary browser profile. See [vehicle audio](VEHICLE-AUDIO.md) for sound design, recording replacement and test coverage.

## Survival

Start with 100 HP. Impacts slow the car and cost health based on closing speed. Flooding costs 16 HP. At zero HP the drive ends and your best distance is saved. Choose Drive Again for a fresh run without reloading.

Earn one point per metre, plus 50 points and one coin for a clean overtake. Pass with less than 55 cm of clearance for 175 points and four coins instead. Coins are banked locally after each pass. A collision earns no pass reward.

Hazard notices appear up to 510 m in advance. Prepare to move to the indicated side when traffic permits. Wait for a gap before crossing. The indicated side avoids the obstacle. Check for moving traffic before merging. A pool of 40 vehicles covers nine body types. Drivers adjust following gaps for traffic, the player and the weather. Nearby vehicles use per-wheel contact forces and suspension. Distant vehicles update driving decisions less frequently. Traffic cycles between quiet stretches and congestion.

## Garage and website

The garage uses the same vehicle asset as the driving page. Each upgrade has five levels costing 5, 10, 15, 20 and 25 coins. Daily Challenge uses the UTC date and stock performance. Night Drive holds 22:00 and Storm Survival starts a thunderstorm. Preferences and records are saved per browser origin.

Contact opens a draft in the visitor’s mail app. Set `VITE_CONTACT_EMAIL` in .env.local and restart Vite to provide a recipient. There is no mail server.

## Time of day

Most drives begin at 08:00. Night Drive holds 22:00. A complete day takes 12 minutes of active play. Pausing stops the clock. Daylight changes the lighting, shadows, reflections and sky independently of vehicle handling.

Select **Relax Mode** before starting for a traffic-free drive without scoring. Set **Time** on the start or pause screen. **Hold time** freezes the selected hour while you drive. Leave it unchecked to advance from that time. Pause and choose **End drive** to return to the menu.

## Routes and conditions

Open [the game](http://127.0.0.1:5173/) for a fresh seed on each run or [the alpine challenge](http://127.0.0.1:5173/?seed=alpine) for a repeatable route. Replace `alpine` with any challenge name. Repeat the same driving inputs for the same traffic and weather timing. Best distance is saved locally.

The road uses a ring of ten 64 m chunks and a player-relative origin. Each route starts in a forest. The remaining six regions appear in a seeded order. Each region is 1,024 m long with a 320 m blend into the next. Scenery is seeded per chunk, including on later passes through the same region types. Forest, countryside and desert sections have a drivable flyover. The bridge and main road share a longitudinal distance marker. Highway traffic continues below the deck and interacts with the player again at the merge.

Automatic weather changes every 30–90 seconds of driving. Incompatible weather fades to a local alternative on crossing a region boundary. A transition takes seven seconds. Weather changes tire grip, braking and steering response even near other vehicles. Wet pavement drains gradually. Wind changes steering effort only while steering. Visibility has a speed-dependent minimum. Audio starts with a user gesture and stops while paused.

Run `node --test tests/*.test.js` for route and weather checks. See [the driving test notes](DRIVING-TEST.md) for browser measurements.

The driving notes separate current controller results from earlier endurance runs. See [the release report](RELEASE.md) for release requirements.

## Build and verify

Run these commands in the project root. In shells outside Windows replace `npm.cmd` with `npm`.

```powershell
npm.cmd ci
node --test tests/*.test.js
npm.cmd audit
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1
```

Open [the preview](http://127.0.0.1:4173/). Use the full build script to run Vite, pack the scenery, validate the encrypted vehicle and generate the static pages, runtime license files, sitemap and crawler policy. Never open the HTML directly from disk. Keep the player source and key outside the project. Traffic already uses meshopt and KTX2 with a local transcoder. The homepage loads no 3D scene. The garage imports Three.js on demand. The game loads scenery and the vehicle before enabling Start.

With the preview running on port 4173, use a second terminal for the following checks. The browser runners use separate temporary profiles with installed Google Chrome and Microsoft Edge through playwright-core. They do not use your existing saves. Keep the PC awake and avoid competing GPU workloads when benchmarking.

```powershell
npm.cmd run check:browser
node tools/handling-check.mjs
node tools/live-graphics-check.mjs
node tools/journey-check.mjs
node tools/drive-check.mjs 1200
```

- For a single browser run `node tools/browser-check.mjs chrome` or `node tools/browser-check.mjs msedge`. The runner prints a temporary screenshot folder.
- The handling check uses Chrome to exercise reverse, both steering directions, acceleration, lights, the horn, the handbrake, cockpit, restart and storm mode. It then samples five 5-second Low traffic windows and measures retained JavaScript heap after forced collection. Set `ROADFINITY_URL` to override the preview address for the browser, handling, journey and benchmark scripts.
- The journey check earns coins in seeded drives, restarts after crashes and checks the garage purchase and records.
- The endurance check uses the real accelerator, a fixed seed, Low graphics and Relax Mode. It reports frame callback rate, JavaScript heap, distance and speed at 30-second intervals. The argument is the minimum duration in seconds.
- With `npm.cmd run dev` on port 5173 run `npm.cmd run check:weather` separately. This exercises the development weather selector and offline audio checks. Production omits the selector.
- Physical device sign-off still needs a phone. Check touch targets in both orientations, audio unlock, thermal throttling, WebGL context loss, night driving and heavy precipitation. Record device, browser, resolution and sustained FPS. Aim for 30 FPS or better on supported phones.

## Configuration and privacy

Copy `.env.example` to `.env.local` for local configuration. Restart Vite or rebuild after changes. Values prefixed with `VITE_` are public. Never place secrets there.

| Variable | Purpose | Default |
| --- | --- | --- |
| `ROADFINITY_MODEL_KEY` | Required server and build secret, set as an environment variable through the host or process | Local fallback in the private user folder only. Keep it out of Vite env files. |
| `VITE_SITE_URL` | Canonical HTTPS origin without a path, set only for the approved production domain | Blank. Preview uses localhost canonical links, noindex, a disallow rule and no listed URLs. |
| `VITE_CONTACT_EMAIL` | Public destination for mail drafts | Blank. The visitor supplies the recipient. |

Roadfinity keeps progress in `roadfinity-progress-v1` and graphics measurements in `roadfinity-auto-tier`. It also reads legacy best distance, paint and weather preferences. Site data is origin-specific. A preview, localhost and the final domain have different saves. Clearing site data removes these records. No login, analytics, ad SDK, cloud sync or payment service is configured. [Advertising readiness](MONETIZATION.md) describes the consent and verification work needed before any future integration.

## Vercel deployment

1. Resolve the asset clearance and physical-device checks listed in [RELEASE.md](RELEASE.md). Keep test access restricted until cleared. Crawler directives do not provide access control.
2. Use a private repository. Include `api/`, `server/` with `vehicle.rfv`, the lockfile, `tools/`, and the complete `public/` tree including traffic, scenery, WASM and notices in the source repository. Several supplied files began outside version control. Do not push local settings, credentials or review captures.
3. Import the repository root as a Vite project. Choose Node 24. Set the secret `ROADFINITY_MODEL_KEY` for the build and function in each trusted environment before building. [vercel.json](vercel.json) sets `npm ci`, `npm run build` and `dist`. Use root hosting with the generated HTML files. A catch-all rewrite to the homepage would break the game and page metadata.
4. Configure the approved site origin in Production only. Set a monitored contact address if available. Test a restricted preview first. Verify direct requests for `/garage/`, `/help/`, `/play.html?mode=relax`, the public scenery, traffic and decoder. Check the vehicle POST succeeds in game and a direct GET is denied. Confirm the real production sitemap, canonical URLs and Open Graph image before promotion.
5. Publish only after sign-off. If a regression appears, restore the last verified deployment and retest the affected path. Only content-hashed files under `/assets/` receive immutable caching.

See [Vercel’s Vite documentation](https://vercel.com/docs/frameworks/frontend/vite) and [static configuration reference](https://vercel.com/docs/project-configuration/vercel-json).

## Project map

| Location | Purpose |
| --- | --- |
| `index.html`, `src/site.jsx`, `src/site.css` | Navigation, modes, settings, records, garage and information pages |
| `play.html`, `src/main.js`, `src/*css` | Driving entry point, HUD, controls and lifecycle |
| `src/world.js`, `route.js`, `scenery.js`, `assets.js` | Seeded terrain, pooled chunks, instancing and LOD |
| `src/vehicle.js`, `fleet.js`, `traffic.js`, `motorists.js`, `survival.js` | Player rig, pooled traffic, driver planning, contacts and scoring |
| `src/simulation.js`, `dynamics.js`, `driving.js`, `controls.js`, `telemetry.js` | Fixed stepping, interpolation, forces, vehicle controller, inputs and diagnostics |
| `src/quality.js`, `optics.js`, `weather.js`, `daylight.js`, `dispose.js` | Rendering budgets, weather, lighting and resource ownership |
| `src/audio.js`, `ambience.js`, `audio-nodes.js`, `music.js` | Audio controls, buses, effects and opt-in music |
| `src/vehicle-audio-profiles.js`, `engine-state.js`, `engine-synthesis.js`, `engine-audio.js` | Per-drivetrain calibration, crank loops and live engine mix |
| `src/road-audio.js`, `traffic-audio.js` | Surfaces, reflections and spatial traffic |
| `src/progress.js`, `placements.js` | Local wallet, settings and disabled ad eligibility |
| `public/`, `tests/`, `tools/` | Shipped assets, regression tests, offline processing and browser checks |
| `server/`, `api/vehicle.js`, `src/vehicle-resource.js` | Encrypted vehicle, server function and shared in-memory loader |
| `dist/` | Static portion of deployment, including eleven pages and runtime notices |

For a short storm and traffic benchmark, run `node tools/benchmark.mjs` against the preview. It samples 12 seconds after a three-second warm-up at each preset and prints frame callback rate, 95th-percentile frame interval and drawing buffer size. The last sample emulates phone layout on the desktop GPU.
