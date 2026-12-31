# Roadfinity driving checks

The [collision test report](COLLISION-TEST.md) covers the subsequent guardrail and vehicle contact update, the latest browser samples and the F3 inspection controls.

## Momentum and two-way highway

The old controller applied steering corrections toward a road or ramp target and limited the heading. These corrections interfered with coasting through a bend, reversing and recovering a slide. The steering input now moves the rack. Contact forces change the velocity and yaw. Releasing the control centers the wheels, so use a short opposite input to finish a lane change. Disable auto-acceleration to coast below cruise speed.

### Measured handling tests

Run `node --test tests/handling.test.js` for the instrumented scenarios and `node --test tests/*.test.js` for the full suite. The tests use the game's 120 Hz solver. These are simulated measurements with stock tuning. The flat pad removes elevation, texture, traffic and automatic throttle to isolate the handling. Wet braking uses a fixed grip multiplier of 0.65. Stopping distances start at pedal input and exclude driver reaction time.

| Scenario | Chiron | GT-R NISMO |
|---|---:|---:|
| 1. Full throttle, 0–100 / 0–200 km/h | 2.63 / 6.16 s | 3.35 / 10.11 s |
| 2. Emergency stop from 100 km/h | 32.67 m | 36.65 m |
| 3. Lateral travel after lane change at 120 km/h | 3.71 m | 3.60 m |
| 4. Peak lateral acceleration turning from 200 km/h | 1.144 g | 1.116 g |
| 5. U-turn at about 15 km/h, distance across median | 23.27 m, 0 hits | 22.99 m, 0 hits |
| 6. Reverse after holding brake from rest for 2 s | −23.97 km/h | −23.56 km/h |
| 7. Peak sideways speed, handbrake from 80 km/h | 1.53 m/s | 3.25 m/s |
| 8. Residual sideways speed after counter-steering, at 2 s | 0.00008 m/s | 0.00014 m/s |
| 9. Wet stop from 100 km/h | 47.91 m | 52.40 m |
| 10. Front left peak compression on uneven ground | 26.86 mm | 30.69 mm |
| 12. Speed 2 s into a guardrail scrape test from 125 km/h | 116.41 km/h | 116.42 km/h |

Both cars coasted above 180 km/h one second after lifting at 200 km/h. For the lane change the driver applied equal right and left pulses, 60 ticks each in the Chiron and 55 each in the GT-R, then released. Displacement was sampled at 2.5 s. The high-speed corner used 100 ticks of full input. Both U-turns started at 650 m on seed 12 and ended facing back along the other carriageway. Reverse steering also changed yaw in the expected direction.

For the slide test the driver steered right for 43 ticks, held the rear handbrake for the first 36 ticks, then counter-steered from tick 43 until tick 100. Rear left slip fell below −0.90 and recovered to within 0.01 of zero. The uneven-ground test used a 230 mm right depression and a 25 mm left bump at 50 km/h. The front right tire lost contact, generated zero tire force while airborne and regained contact.

**11. Vehicle impact.** An isolated off-center impact between 1,995 and 1,750 kg bodies changed their longitudinal speeds from 126 and 61.2 km/h to 95.34 and 96.15 km/h. The normal impulse was 16,988 N·s. Linear momentum error was below 10⁻⁸ kg·m/s on each axis, with energy dissipated and rotation induced.

**13. Highway at 200 km/h.** A scripted driver targeting 200 km/h in the GT-R covered 7,497.06 m in 135 s on seed 12. Maximum offset from the center was 0.704 m rounded up. The test driver supplies steering corrections in the test suite only. All nine profiles also completed the Exit 12 climb, crossing and remerge without hitting a barrier at both 1.0 and 0.62 grip on the alpine route.

**14. Car comparison.** The Chiron reached 200 km/h 3.95 s sooner. Under identical steering and handbrake timing, the GT-R developed about twice the peak sideways speed. The table below covers the full fleet.

**15. Frame consistency.** Four seconds of identical timed inputs at 30, 60, 90 and 120 render updates per second gave exactly equal distance, lane offset, speed, rack angle and body roll for each of the nine profiles. The solver ran 480 ticks per replay. This tests simulation repeatability independently of graphics throughput.

### Browser and build

The production build and all 86 Node tests passed. On Windows with headless Chrome 159 at 1280 × 720, `node tools/handling-check.mjs` measured 47.4, 56.9, 58.6, 60.1 and 60.1 FPS over successive five-second intervals on Low. Post-collection JavaScript heap samples were 27, 28, 28, 28 and 28 MB. A Medium storm sample showed 53 FPS, 50 traffic vehicles and 0.53 ms of physics work per rendered frame. These are single-machine measurements. Physical phones were not tested.

`node tools/audio-check.mjs` passed 50 mode and preset combinations plus in-game checks for the two recorded engines, reverse, all six cameras, pause, mute, restart and wet traffic. Set `ROADFINITY_URL` to the local development server for browser tests.

The wheel probes sample the analytic road height at each contact. The solver models suspension, pitch and roll around a road-following chassis with planar collision impulses. It does not simulate full free-flight rollovers. Grip and suspension are game calibrations.

### Nine vehicle profiles

Run `node tools/profile-check.mjs` to reproduce the following measurements. This run includes the fine pavement variations, so distances differ slightly from the flat pad. Peak roll is measured during a steering-corrected lane change from 100 km/h. The truck uses a gentler steering sequence. Its 112 km/h governor rules out two measurements.

| Handling | 0–100 s | 0–200 s | 80–120 s | Dry stop m | Reduced-grip stop m | Peak roll ° |
|---|---:|---:|---:|---:|---:|---:|
| Chiron | 2.63 | 6.16 | 1.22 | 32.70 | 47.88 | 0.29 |
| GT-R NISMO | 3.35 | 10.11 | 2.11 | 36.67 | 52.36 | 0.37 |
| GT-R Premium | 3.49 | 10.68 | 2.22 | 37.42 | 54.52 | 0.41 |
| Lamborghini | 2.93 | 8.28 | 1.62 | 34.02 | 49.81 | 0.27 |
| BMW M4 | 5.18 | 12.61 | 2.28 | 37.29 | 54.76 | 0.41 |
| Toyota Supra | 5.16 | 14.23 | 2.51 | 38.68 | 56.77 | 0.40 |
| Range Rover | 5.69 | 22.18 | 3.99 | 45.72 | 64.61 | 1.42 |
| Family sedan | 8.82 | 39.44 | 5.89 | 43.80 | 64.01 | 0.94 |
| Heavy truck | 23.75 | — | — | 54.44 | 73.60 | 0.83 |

The engine reference points come from [Bugatti's Chiron launch specifications](https://newsroom.bugatti.com/en/press-releases/geneva-international-motor-show-2016) and [Nissan's GT-R trim comparison](https://usa.nissannews.com/en-US/releases/release-7cbe21246a278271e35b71171c0122dd-2023-nissan-gt-r-pricing-starts-at-113540). Torque interpolation, boost response, tire and suspension values, aerodynamic coefficients, drivetrain losses and steering response are gameplay estimates. The remaining presets represent driving styles without a specific model year.

# Archived flyover and controller checks

The following results predate the momentum update. The keyboard sequence for the previous steering controller is included for historical reference.

## Exit 12 flyover

All 55 Node tests and the production build passed. The new checks cover the two road levels, road markings, steering, merge gaps and collision isolation. To replay the Chrome drive, run `node tools/flyover-check.mjs` with the development server running. Set `ROADFINITY_URL` to the server address if it differs from `http://127.0.0.1:5174`. Use `node tools/flyover-check.mjs storm ridge Low` for the storm run.

Both 1280 × 720 runs finished the [exit](graphics-review/handling/flyover-exit.jpg), [crossing](graphics-review/handling/flyover-bridge.jpg) and [merge](graphics-review/handling/flyover-merge.jpg) with [100 HP on the highway](graphics-review/handling/flyover-back.jpg). After restart, each run stayed on the highway and passed underneath. The storm run took damage in traffic during that second pass.

## 120 Hz controller and highway update

The production build and 51 Node tests passed. Run `node --test tests/*.test.js` to repeat the tests. Fixed-step replays at 30, 60, 120 and 144 Hz check the same inputs before and after reset. The traffic sweep covers twelve seeds at 17 km per seed. It checks vehicle separation, hazard avoidance, merge speed and density. Separate scenarios check player interactions and collisions.

### Original stock vehicle before profile tuning

The player model measured 2.557 m between axles, 1.647 m front track, 1.576 m rear track, and tire radii of 0.323 m front and 0.337 m rear. The inside front wheel reaches 35° at rest. The dry level-road run reached 238.0 km/h in 50 seconds. The simulation starts these measurements on level ground with no traffic and auto-acceleration disabled. Each weather preset is fully established.

| Weather | 0–100 km/h | 100–0 km/h |
| --- | ---: | ---: |
| Sunny | 5.55 s | 38.7 m |
| Light rain | 5.88 s | 45.0 m |
| Heavy rain | 6.40 s | 57.8 m |
| Thunderstorm | 6.58 s | 62.2 m |
| Snowfall | 7.13 s | 73.5 m |

### Chrome 159 on Windows

The browser checks covered all five modes, six cameras, pause, restart, desktop input, touch input, two phone orientations and garage navigation. The offline audio test passed all 50 mode and weather combinations, bus isolation, loop, pause and mute checks. In-game capture links show [steering angles in reverse](graphics-review/handling/reverse.jpg), [the cockpit](graphics-review/handling/cockpit.jpg), [rain and traffic](graphics-review/handling/rain.jpg) and [the overpass](graphics-review/handling/crossing.jpg).

`node tools/handling-check.mjs` used a 1280 × 720 viewport. On Low, five consecutive 5-second traffic samples measured 49.3, 60.2, 58.1, 60.1 and 57.5 FPS. After forced garbage collection, retained JavaScript heap measured 20, 19, 19, 20 and 20 MB. This short sample excludes GPU allocations and cannot establish long-term memory stability.

`node tools/benchmark.mjs` sampled 12 seconds of storm traffic after a three-second warmup. These are frame callback rates on the test machine.

| Preset | Drawing buffer | Mean FPS | 95th percentile frame time |
| --- | ---: | ---: | ---: |
| Low | 998 × 561 | 56.87 | 20.4 ms |
| Medium | 1280 × 720 | 56.94 | 29.6 ms |
| High | 1280 × 720 | 57.28 | 28.1 ms |
| Auto, emulated phone | 658 × 304 | 60.01 | 19.2 ms |

The phone layout used the desktop GPU. Physical phone performance, thermal behavior and a physical gamepad remain unverified. Test those separately before release.

---

# Historical checks on earlier builds

## Procedural world

The in-app browser ran the seeded alpine route for 1,200.011 seconds of continuous simulation, covering 49.967 km. The temporary test driver held the accelerator, kept the middle lane clear by spawning traffic in the outside lanes, and disabled live input. The run used the existing chase camera, vehicle, rendering and collision loop. This test preceded integration of the weather effects.

The test compared both ends of each adjacent road mesh seam when the current chunk changed. It also compared the car reference point to the interpolated road surface on each animation frame. The maximum seam separation was below 0.000001 m across 7,029 comparisons. Maximum vertical error was 0.2272 mm. Average frame rate was 60 fps.

| Wall time (min) | Browser JS heap (MiB) | Renderer geometries | Textures |
|---:|---:|---:|---:|
|0|56.5|193|40|
|1|35.3|212|40|
|2|31.5|212|40|
|3|26.3|212|40|
|4|33.8|216|40|
|5|26.6|216|40|
|6|33.5|216|40|
|7|30.2|220|40|
|8|30.4|220|40|
|9|32.0|224|40|
|10|33.4|224|40|
|11|47.1|224|40|
|12|43.6|226|40|
|13|24.9|226|40|
|14|31.5|226|40|
|15|40.8|226|40|
|16|47.5|226|40|
|17|24.3|226|40|
|18|40.2|226|40|
|19|25.3|226|40|
|20|45.4|226|40|

Heap was sampled using performance.memory.usedJSHeapSize. This is a browser estimate and excludes GPU allocations. Renderer counts came from renderer.info.memory. Resources warmed up as the pooled chunks encountered different environments. No sustained heap growth was apparent during this run.

## Weather

The integrated game ran a separate 110-second clear-center-lane test. Each interval included a seven-second blend. The browser reported no console errors or warnings during the successful run. FPS figures apply only to the tested device and scene.

| Condition | Quality | Average FPS |
|---|---|---:|
| Thunderstorm | Medium | 53 |
| Snowstorm | High | 49 |
| Sandstorm | Low | 56 |
| Dense fog | Medium | 54 |
| Light rain | High | 45 |
| Heavy rain | Low | 55 |
| Snowfall | Medium | 60 |
| Cloudy | High | 56 |
| Sunny | Low | 60 |
| Automatic | Medium | 60 |

An analyser on the weather audio output detected a nonzero signal during a thunderstorm. The audio context suspended on pause. The temporary browser test pages were removed after testing.
