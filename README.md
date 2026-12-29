# Roadfinity prototype

A React and Vite site with a standalone Three.js driving page. It runs locally and needs no account or backend.

## Start on Windows

1. Install Node.js LTS if it is not already installed.
2. Open a terminal in this folder.
3. Run `npm.cmd install` the first time.
4. Run `npm.cmd run dev` and open the local address shown in the terminal.
5. Press Ctrl+C in the terminal to stop the server.

Use `npm.cmd` instead of `npm` if PowerShell blocks npm scripts.

## Controls

- A/D or left/right arrows: steer
- W/up: accelerate; S/down: brake (the car accelerates automatically otherwise)
- Escape or the pause button: pause
- On touch devices, use the on-screen controls.

- C or the camera button cycles through Chase, Cockpit, Hood and Low rear.
- The start and pause menus include weather quality and weather audio. Low uses a sky reflection. Medium updates a reduced-resolution mirror every third frame. High updates a larger mirror each frame.
- In Vite development mode, choose a condition under **Dev weather** and start or resume. Select **Automatic** to restore the seeded forecast.

## Survival

Start with 100 HP. Impacts slow the car and cost health based on closing speed. Flooding costs 16 HP. At zero HP the drive ends and your best distance is saved. Choose Drive Again for a fresh run without reloading.

Earn one point per metre, plus 50 points and one coin for a clean overtake. Pass with less than 55 cm of clearance for 175 points and four coins instead. Coins are banked locally after each pass. A collision earns no pass reward.

Hazard notices appear up to 510 m in advance. Prepare to move to the indicated side when traffic permits. Wait for a gap before crossing. The indicated lane stays clear around the obstacle. Traffic spacing and event frequency change over the first 12 km.

## Garage and website

The garage uses the same vehicle asset as the driving page. Each upgrade has five levels costing 5, 10, 15, 20 and 25 coins. Daily Challenge uses the UTC date and stock performance. Night Drive holds 22:00 and Storm Survival starts a thunderstorm. Preferences and records are saved per browser origin.

Contact opens a draft in the visitor’s mail app. Set `VITE_CONTACT_EMAIL` in .env.local and restart Vite to provide a recipient. There is no mail server.

## Time of day

Drives begin at 08:00. A complete day takes 12 minutes of active play. Pausing stops the clock. Daylight changes the lighting, shadows, reflections and sky independently of vehicle handling.

Select **Relax Mode** before starting for a traffic-free drive without scoring. Set **Time** on the start or pause screen. **Hold time** freezes the selected hour while you drive. Leave it unchecked to advance from that time. Pause and choose **End drive** to return to the menu.

## Routes and conditions

Open [the game](http://127.0.0.1:5173/) for a fresh seed on each run or [the alpine challenge](http://127.0.0.1:5173/?seed=alpine) for a repeatable route. Replace `alpine` with any challenge name. Repeat the same driving inputs for the same traffic and weather timing. Best distance is saved locally.

The road uses a ring of ten 64 m chunks and a player-relative origin. Each route starts in a forest. The remaining six regions appear in a seeded order. Each region is 1,024 m long with a 320 m blend into the next. Scenery is seeded per chunk, including on later passes through the same region types.

Automatic weather changes every 30â€“90 seconds of driving. Incompatible weather fades to a local alternative on crossing a region boundary. A transition takes seven seconds. Weather affects acceleration, braking and steering, with full control restored near closing traffic. Wind changes steering effort only while steering. Visibility has a speed-dependent minimum. Audio starts with a user gesture and stops while paused.

Run `node --test tests/*.test.js` for route and weather checks. See [the driving test notes](DRIVING-TEST.md) for browser measurements.

To create a production build, run `npm.cmd run build`.
