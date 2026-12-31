# Roadfinity collision checks

[Gameplay verification, before and after screenshots, and F4 slow-motion controls](GAMEPLAY-VERIFICATION.md)

Open [Infinite Drive with collider outlines](http://127.0.0.1:5174/play.html?mode=infinite&seed=alpine&colliders). F3 cycles through overlays, overhead inspection and off. In a regular drive, the first press enables the overlay. The backquote key independently toggles physics telemetry.

Green follows the structural body, yellow marks a nearby surface with positive clearance under 0.55 m, red marks contact, and blue traces the rails. Crosses and arrows show impact points and normals. The panel shows vehicle and rail gaps within 16 m, pre-correction penetration and relative speed into the contact. Normal speed excludes sliding along the surface.

[Chase screenshot](graphics-review/handling/collision-chase.jpg) · [Top-down screenshot](graphics-review/handling/collision-overhead.jpg)

## What caused the early hits

- The previous swept rectangle combined the player's projected half extents with nominal traffic dimensions. It counted empty space near a rotated corner as solid, ignored traffic yaw and inferred side versus frontal contact from fixed margins. The response then used forward speed differences even for side brushes.
- A straight road stopped the vehicle at 6.44 m from the center. The rendered beam is centered at 6.65 m with maximum thickness 0.18 × 0.72 = 0.1296 m. Its inner face lies at 6.5852 m. The old limit was **145.2 mm too early**. A separate check could close the whole median at the end of the crossover. A timer allowed renewed damage while still leaning on the same wall.
- The new solver sweeps fitted, rotating convex outlines through the same tangent frame at 120 Hz. It advances toward a possible time of impact using translation and angular travel bounds and requires actual SAT contact. Positive gaps use closest points on edges. The existing impulse solver receives the contact point, normal and closing speed. It removes penetration along the measured normal. AI prediction and overtaking rewards remain separate from physical contact.
- Road and ramp rendering share two-metre beam sections with collision and debug drawing. The outer taper has a visible beam where the old lane limit had no visible counterpart. Joined beams use the continuous face normal at internal seams. The ends of a median opening remain physical only at the beam tips. The flyover and mainline are separate contact layers.
- A new contact can trigger a hard impact from 1.6 m/s of normal closing speed. Rails also require at least 1 m/s of normal impulse per unit vehicle mass. Continuing contact resists new inward velocity with zero restitution and a friction limit of 9.5% of the rail normal impulse. Scrape level follows sliding speed. Damage, crash sound and impact shake fire on hard entry only. Separation clears the contact independently of any residual spin.

## Fitted dimensions

Widths × lengths in metres, measured from transformed solid vertices with the game scale and wheel pivots applied. The offsets are measured from the model origin, with positive X to the right and positive Z forward. The footprint follows the selected visible model even when the player uses a different handling preset. Traffic uses its loaded close model throughout a pass, so a detail switch in the distance does not pop a collider.

| Vehicle | Detailed model | Low model | Detailed center offset X, Z |
|---|---:|---:|---:|
| Bugatti Chiron | 1.9430 × 4.5000 | same | 0, 0 |
| Nissan GT-R | 1.8294 × 4.5000 | same | 0, 0 |
| Compact | 1.7271 × 3.7000 | 1.7244 × 3.7000 | 0, 0 |
| Sedan | 1.8025 × 4.5962 | 1.8022 × 4.5894 | 0, +0.0269 |
| SUV | 1.9092 × 4.8500 | 1.8988 × 4.8500 | 0, 0 |
| Van | 1.8514 × 5.5000 | 1.8350 × 5.5000 | 0, 0 |
| Truck | 2.1975 × 8.5000 | 2.1803 × 8.4894 | 0, 0 |
| Bus | 2.3730 × 10.2581 | 2.4498 × 10.2529 | −0.0329, −0.1710 |
| Pickup | 1.8890 × 5.3000 | 1.8721 × 5.3000 | 0, 0 |
| Taxi | 1.7078 × 4.7000 | 1.6862 × 4.7000 | 0, 0 |
| Muscle car | 1.9051 × 4.9000 | 1.8860 × 4.9000 | 0, 0 |

The additional middle sedan mesh measures 1.8026 × 4.5999 m. Measurements use a convex plan view of rigid bodywork and tires. Mirror housings, decorative lights, shadows and effects do not count. Each asset has a measured belt height for excluding mirror projections. The outline preserves the four coordinate extrema and simplifies curved edges to within 1 mm. Concavities, suspension travel and mirror-to-mirror touches have no independent triangle-level collision. Static obstacles also use planar footprints, including the actual fitted sedan for a breakdown.

## Measured results

All 98 Node tests passed. Run `node --test tests/collision.test.js` for the dedicated tests or `node --test tests/*.test.js` for the whole suite. Clearances are between the fitted structural outlines. The 200 km/h tests call the gameplay traffic solver with prescribed straight-line player motion, so any change to its returned speed or position is a failure. Each distance covers both player models against 19 traffic detail variants for 75 ticks each. No pass registered damage, contact, scrape, impulse, displacement or collision-related speed loss. The game routes impact sound and camera shake from the impact and wall signals. Near-miss scoring remains enabled.

| Scenario | Result |
|---|---|
| 1. One metre | 38/38 clear, ordinary passes |
| 2. Fifty centimetres | 38/38 clear, near-miss rewards |
| 3. Ten centimetres | 38/38 clear, near-miss rewards |
| 4. Five centimetres | 38/38 clear, near-miss rewards |
| 5. Between two vehicles | 5 cm per side at 180 km/h, two near misses, zero impulse |
| 6. Parallel fence | Both fitted cars cleared both sides at 5 cm and 1 mm, 180 ticks each at 55 m/s |
| 7. Shallow scrape | Forced inward velocity of 0.6 m/s each tick for 1 s. One enter, 119 stays, no hard hit. Forward speed fell from 35 to 29.87 m/s under that continuous load |
| 8. Steer away | Exit on first separating tick. In a separate full simulation, the Chiron released from a curved rail and moved from 5.60 m to 2.59 m lateral offset, retaining 111.67 km/h from 120 |
| 9. Frontal impact | 150 vs 50 km/h became 96.35 vs 100.85 km/h with 93 HP damage. A separate 40 m sweep hit at 38.625% of the step with both endpoints clear. A centered rail tip impact stopped the inward velocity |
| 10. Side impact | Inward 4 m/s generated an opposing impulse. Zero further damage during stay. Exit and subsequent new hit detected |
| 11. Fast overtake | 152/152 clear at 200 km/h passing vehicles initially at 70 km/h |
| 12. Reverse | −23 km/h reverse contact opposed backward motion and registered damage |
| 13. Drift | Angled lateral impact with yaw transferred momentum. Empty rectangle corner rejected. Pure rotation detected contact between clear endpoint poses |
| 14. Curved highway | 5 cm nominal gap cleared on seed 12. Actual rail and vehicle contacts detected. A 4.5 s steering replay across rail seams registered one hard impact and reached 114.42 km/h while scraping, identical with F3 enabled and disabled |
| 15. Median | Crossed at −374, 650 and 1,674 m. No phantom wall between beam ends. Both player U-turn tests passed |
| 16. Render rate | 30, 60, 90 and 120 Hz each produced 30.62105 m, 102.22566 km/h, 57 HP and one impact after 1 s |

The contact geometry tests use fitted vehicles where indicated. Isolated impulse, rotation and end-cap tests use simple convex fixtures with known dimensions. Unit tests verify the effects signals. They do not measure perceived audio quality or a physical phone's frame rate.

## Browser check

The production build passed with the existing Vite warning for a vehicle bundle over 500 kB. Chrome 159 on Windows passed the keyboard, F3, overhead camera, reverse, handbrake, restart, wet traffic and memory checks. Run `npm.cmd run dev`, point `ROADFINITY_URL` at the development server and run `node tools/handling-check.mjs`. The browser test uses a temporary profile.

At 1280 × 720 on Low, the five successive five-second samples after closing F3 were 34.3, 53.3, 58.0, 60.1 and 60.2 FPS. Collected JavaScript heap was 29–30 MB. The storm sample on Medium showed 52 FPS, 50 traffic vehicles and 1.34 ms of physics per frame. The overhead screenshot showed 45 FPS with both debug panels enabled.

## Files changed for collisions

- `src/footprint.js`, `src/vehicle.js`, `src/fleet.js`, `src/traffic.js` measure and attach player, traffic, fallback and obstacle shapes.
- `src/collider.js`, `src/contact.js`, `src/impact.js`, `src/survival.js` handle separation, continuous testing, contact response, rewards and damage.
- `src/barriers.js`, `src/scenery.js`, `src/world.js`, `src/interchange.js`, `src/driving.js`, `src/simulation.js` share visible boundaries, handle contact and collect substep events. Engine, steering, spring, tire and AI planner tuning stay unchanged in this fix.
- `src/road-audio.js`, `src/ambience.js`, `src/collision-debug.js`, `src/main.js`, `src/drive.css` provide scraping, impact audio and F3 inspection.
- `tests/collision.test.js`, `tests/survival.test.js`, `tests/simulation.test.js`, `tests/handling.test.js` and `tools/handling-check.mjs` cover the regression scenarios. `DRIVING-TEST.md` includes the updated barrier measurements. The two linked screenshots are under `graphics-review/handling/`.
