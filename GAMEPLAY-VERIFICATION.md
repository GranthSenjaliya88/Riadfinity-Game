# Roadfinity collision verification

The first impact frame in the 150 km/h test showed **82.4 mm of open space** before the fix. Repeating the same approach reduced the separation between the displayed outlines to **less than 0.001 mm**. The simulation registered one impact at the same time and left 20 health in both runs. All eight clean passes retained 100 health.

| Before | After |
| --- | --- |
| [![Before, first contact with visible gap](graphics-review/collision-verification/before.png)](graphics-review/collision-verification/before.png) | [![After, first contact with aligned outlines](graphics-review/collision-verification/after.png)](graphics-review/collision-verification/after.png) |

[Original measurements](graphics-review/collision-verification/before.json) · [Measurements after corrections](graphics-review/collision-verification/results.json) · [Detail switch before correction](graphics-review/collision-verification/detail-before.json)

## How to review a collision

[Open Infinite Drive with F3 outlines and automatic review](http://127.0.0.1:5174/play.html?mode=infinite&seed=try19&colliders&replay) while the local server is running. Start driving. The first new contact pauses the game and plays an overhead diagram at quarter speed.

| Control | Action |
| --- | --- |
| F3 | Cycle through outlines, overhead view and off. Either visible mode records the approach. |
| F4 | Review the most recent recorded contact. With no clip, toggle recording for the next contact. |
| Shift + F4 | Toggle automatic review of the next contact, even if a clip already exists. |
| Space | Pause, continue or replay the clip. |
| Left and right arrows | Step 1/120 s at a time. |
| Slider or **Impact frame** | Inspect clearance or jump to the exact contact. |
| F4 or Esc during review | Return to the game. |

The recorder keeps up to three seconds of player and traffic poses in memory at 120 Hz while debugging or armed. An early impact or enabling recording partway through a drive gives a shorter clip. The final pose uses the solver's fractional time of impact within the tick. The white dot and red arrow mark the contact point and surface normal. Coordinates use world X and Z in metres. Clearance follows the struck vehicle or rail. Replay leaves the live simulation paused and discards the clip on drive reset.

## Live keyboard drive

Chrome ran Infinite Drive at 1440 × 810 on Low with seed `try19`. Browser automation used the start button, F3, Shift + F4 and W. An observer measured the game's transforms without setting vehicle speeds, positions or traffic. This run reached **50 active vehicles**.

| Recorded quantity | Result |
| --- | --- |
| Impact time from simulation start | 3.291381 s |
| Point X / Z | 10.022 / 86.729 m |
| Normal X / Z | −0.9294 / −0.3691 |
| Normal closing speed | 24.91 km/h |
| Clearance at impact | 0.0000 m |
| First displayed contact | 0.285 ms after impact, with 0.52 mm separation after correction |

The 3.00 s clip opened automatically. Playback advanced while the drive stayed still. Pause, jumping to impact, stepping back 8.33 ms, stepping forward and returning to a moving drive all worked. Exact results can vary with keyboard and frame timing.

[First rendered contact](graphics-review/collision-verification/first-contact.png) · [Approach in slow motion](graphics-review/collision-verification/review.jpg) · [Impact frame](graphics-review/collision-verification/impact.jpg) · [Live measurements](graphics-review/collision-verification/drive.json)

## Controlled driving in Chrome

A separate browser harness used Roadfinity's renderer, assets, vehicle simulation, traffic AI and F3 overlay. It set starting positions and velocities, then applied driving inputs in dry conditions. The Chiron was the driven model. The controlled cases use repeatable simulation time. They complement the keyboard run.

### Overtaking and two-sided passes

Each speed had a single overtake and a pass between two moving cars. The cars started 8 m ahead with 23 cm of side clearance and traveled at 59.56–59.98 km/h at crossing. **52 traffic vehicles stayed active** in each run, including the opposite carriageway. The traffic count includes vehicles beyond the camera view.

| Target km/h | Measured km/h | Overtake | Between two | Minimum physical gap, two-sided | Minimum gap at displayed poses |
| ---: | ---: | --- | --- | ---: | ---: |
| 100 | 100.06 | [Clear](graphics-review/collision-verification/pass100.png) | [Clear](graphics-review/collision-verification/gap100.png) | 226.48 mm | 226.47 mm |
| 150 | 150.29 | [Clear](graphics-review/collision-verification/pass150.png) | [Clear](graphics-review/collision-verification/gap150.png) | 226.65 mm | 226.68 mm |
| 200 | 199.82 | [Clear](graphics-review/collision-verification/pass200.png) | [Clear](graphics-review/collision-verification/gap200.png) | 227.23 mm | 227.21 mm |
| 250 | 249.41 | [Clear](graphics-review/collision-verification/pass250.png) | [Clear](graphics-review/collision-verification/gap250.png) | 227.50 mm | 227.48 mm |

The eight runs awarded 12 overtakes with zero contacts. Displayed gaps use fitted outlines transformed by the visible car poses. These are geometry measurements. The screenshots provide visual context and cannot resolve submillimetre differences.

### Fence, traffic and roadway

| Scenario | Observation |
| --- | --- |
| [Shallow fence scrape](graphics-review/collision-verification/fence.png) | Touched at 98.27 km/h with 0.553 m/s inward speed. Held steering for 367 ms and measured 97.10 km/h at countersteer. The 1.17 km/h drop includes coasting. One contact, zero hard impacts. |
| [Steering away](graphics-review/collision-verification/steer-away.png) | Positive separation after four ticks, 33.3 ms. Clearance reached 18.9 cm half a second after release. |
| [Oncoming approach](graphics-review/collision-verification/opposing.png) and [contact](graphics-review/collision-verification/opposing-hit.png) | Started at 95 km/h with 52 active vehicles. Adjacent traffic cleared. One head-on contact with an oncoming vehicle at 0.60044 s. |
| [Median opening](graphics-review/collision-verification/median.png) | Completed a 180° turn from 15 km/h across the opening near route metre 650. Reached the opposite carriageway without contact. |
| [Exit ramp and overbridge](graphics-review/collision-verification/ramp.png) | Followed the alpine interchange for 440 m, rose 8.09 m above the mainline and merged back without contact. |
| [Mainline beneath bridge](graphics-review/collision-verification/under.png) | Followed the same 440 m section underneath. No contact or change to deck elevation. |

The fence, opening and two bridge routes were isolated from traffic. These checks cover the sampled routes and approaches. The speed and oncoming cases used active traffic.

### Vehicle detail and moving bodywork

[Low on first load](graphics-review/collision-verification/detail-low.png) · [High](graphics-review/collision-verification/detail-high.png) · [Low after High](graphics-review/collision-verification/detail-low-again.png)

Checked the Chiron, GT-R, compact, sedan, SUV, van, truck, bus, pickup, taxi and muscle car. All 33 neutral-pose comparisons matched the fitted width and length within floating-point precision. Low after High retains already-loaded nearby meshes. The checks measured the active meshes at each setting. They cover structural bounds and exclude decorative parts such as mirrors.

During the fence run, body roll reached 1.19°, wheel compression reached 21.15 mm and steering reached 1.46°. At first rail contact, the maximum lateral difference between sampled lower-body and tire vertices and the fixed outline was 0.62 mm. No early impact appeared in the repeated passes or the fence test.

**Known limitation.** The median turn reached 13.05° of steering. At the sampled crossing, the turned tire geometry extended up to 63.2 mm beyond the fixed straight-wheel outline. The car cleared the opening. The existing hull was preserved because the run showed no false hit. Dynamic driving checks used the Chiron. The GT-R received the three neutral-pose comparisons.

## Reproduced problems and corrections

- **Impact timing.** In the paired test, the Chiron started at 150 km/h with a 60 km/h compact 9.39 m ahead. Contact feedback appeared while interpolation still displayed earlier positions. Both vehicles now use the current pose on a contact-entry tick. The solver reported the same fractional tick, 0.39405996, before and after.
- **Detail changes alongside the player.** A bus collider edge moved 82.19 mm when a newly loaded model replaced the nearby one. The model and its fitted collider now switch together once the vehicle is at least 12 m ahead or behind. The repeated alongside check measured 0 mm of movement.
- **Recycled vehicles.** Reused traffic models retained a previous wheel or suspension pose, shifting measured bounds up to 4.01 mm. They now return to a neutral pose when body data is absent.

The collision solver, handling and engine tuning are unchanged.

## Reproduce the checks

Start the server with `npm.cmd run dev`. The two Chrome scripts use `http://127.0.0.1:5174` by default. Set `ROADFINITY_URL` if Vite reports a different port. The browser runs save screenshots and JSON under `%TEMP%\roadfinity-final`.

| Command | Recorded result |
| --- | --- |
| `node tools/live-collision.mjs armed` | Passed the keyboard drive and replay checks. |
| `node tools/verify-track.mjs verified` | Passed the controlled browser scenarios and model checks. |
| `node --test tests/*.test.js` | 101 passed, 0 failed. |
| `npm.cmd run build` | Succeeded. Vite warned about the roughly 691 kB vehicle bundle. |
