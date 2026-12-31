# Roadfinity vehicle audio report

[Open the local test panel](http://127.0.0.1:5174/tests/vehicle-audio.html) or [drive with the audio meter](http://127.0.0.1:5174/play.html?mode=relax&seed=audio&audioDebug&debug). The panel runs on the development server only. Start at idle, raise RPM, hold the slider steady and vary throttle. Change cars while playing to check the handoff. The GT-R starter plays on a stationary start. The highway drive starts in motion.

## Delivered recordings

Two source downloads from Wikimedia Commons total **4,666,041 bytes**. No purchases. No restricted demos or game audio were used. [audio_sources.json](audio_sources.json) ties every clip to its original filename, creator, URLs, license, source timestamps, estimated RPM when applicable, sample positions and local path. The [credit page](public/vehicle-audio.txt) ships with the game and is linked from the mixer.

| Source | Download | Cuts | WAV fallback | FLAC delivered per car |
| --- | ---: | --- | ---: | ---: |
| [Bugatti Chiron by aTOz](https://commons.wikimedia.org/wiki/File:Bugatti_Chiron_-_engine_and_exhaust_sound_%28YouTube_BtBU0O3j_ZE%29.opus) | 1,483,575 B | 11 loops, 2 probable shift transitions | 449,802 B | 268,387 B |
| [2016 Nissan GT-R R35 by FiExhaust](https://commons.wikimedia.org/wiki/Special:Redirect/page/203177710) | 3,182,466 B | 24 loops, 3 upshifts, 1 start | 855,120 B | 450,819 B |
| Total | 4,666,041 B | 41 clips | 1,304,922 B | 719,206 B |

The GT-R has an aftermarket Fi Race Version catback. Both the NISMO and Premium physics profiles use this R35 recording. Stock exhaust and trim-specific sound will differ. The Chiron source is a roadside recording with ambient noise. Exact vehicle identification relies on the publishers' descriptions.

Both file pages specify [Creative Commons Attribution 3.0 Unported](https://creativecommons.org/licenses/by/3.0/), which permits commercial use, editing and distribution in a browser game with credit, license link and identification of edits. Keep these credits accessible. Avoid suggesting endorsement or imposing restrictions on reuse of the licensed audio. The original [aTOz](https://www.youtube.com/watch?v=BtBU0O3j_ZE) and [FiExhaust](https://www.youtube.com/watch?v=FC-YlgfD7sc) listing metadata independently showed Creative Commons Attribution, reuse allowed. Both Commons pages had community license review pending. The rights statements are those of the uploaders. Music bookends, voices and unrelated sections were excluded from the game.

## Audible coverage

Only the gameplay limits come from the drivetrain. The Nissan limit agrees with [Nissan specifications](https://usa.nissannews.com/en-US/releases/release-7cbe21246a278271e35b71171c0103cc). The Chiron 6,800 figure is the current game calibration. No synchronized tachometer, throttle or gear log was available. All anchors and load labels below are listening and spectral estimates. Doppler and the choice of harmonic can affect the estimates.

| Car | Idle | Powered anchors in RPM | Trailing or steady anchors in RPM | Game limit |
| --- | ---: | --- | --- | ---: |
| Chiron | 850 | 1,540, 1,840, 2,260, 2,560, 2,920, 3,250 | 1,350, 2,000, 2,320, 2,720 | 6,800 |
| GT-R | 835 | 1,030, 1,240, 1,550, 2,030, 2,500, 3,000, 3,430, 3,930, 4,510, 5,000, 5,430, 6,010, 6,550, 6,870 | 920, 1,470, 1,750, 2,450, 2,910, 3,560, 4,020, 4,650, 5,280 | 7,100 |

- The engine follows the physical RPM through all gears. Equal-power interpolation spans adjacent RPM and load layers. Playback rate is current RPM divided by estimated anchor RPM through 1.5×. A soft limit below 2× avoids excessive pitch stretch above that, most apparent on Chiron overrun. The upper range uses transposed audio from the same car. Full redline takes and verified 500 RPM steps are missing.
- The R35 uses three different audible upshift cuts. The Chiron uses two road acceleration transitions with pitch drops consistent with upshifts. Their exact transmission origin is unverified. Gear edges rotate the clips, scale level with demand and prevent overlap. All six Chiron and five Nissan forward changes are supported without assigning a specific captured gear number. Downshifts use the physical RPM rise, brief load change and overrun audio.
- No isolated downshift, rev-match, gear engagement, per-gear, dedicated cruising versus aggressive shift, turbo release, spool, limiter, shutdown or separate intake/block/exhaust microphone tracks were found. There is no Chiron starter. The mixed engine and exhaust recordings retain natural induction noise. Boost controls gain and high-frequency balance. Shutdown fades the recorded signal. Other existing vehicles, traffic and environmental effects retain their previous synthesis. The two models never fall back to a synthesized engine.

## Research and better coverage

Freesound, Openverse, itch.io and OpenGameArt searches produced unrelated results or insufficient coverage outside the Commons material. Freesound included a vocal imitation and R34 brakes. The linked [Sonniss listing](https://sonniss.com/sound-effects/volvo-8/), Pixabay and Pole's own search were blocked by access checks. Unity search did not expose enough product detail to verify provenance. No account or payment was used.

- [Pole Position Production's 2012 R35 on A Sound Effect](https://www.asoundeffect.com/sound-library/nissan-gt-r-r35-2012/) lists synchronized exterior and onboard tracks, steady RPM, ramps and gearshifts. [Another GT-R collection](https://www.asoundeffect.com/sound-library/nissan-gt-r/) lists startup, idle, revs, acceleration and stop. Review the [library license](https://www.asoundeffect.com/license-agreement/) and browser extraction restrictions before acquiring either.
- [Skril Studio Exotic Car Sounds](https://skrilstudio.com/portfolios/exotic-car-sounds/) and its [Unity listing](https://assetstore.unity.com/packages/audio/sound-fx/transportation/exotic-car-sounds-270116) are W16 leads. The vendor lists an 8.0 L W16 and names both Chiron and Veyron in tags. Verify the exact donor and redistribution terms first. [JDM Engine Sounds](https://skrilstudio.com/portfolios/jdm-engine-sounds-vol-1/) likewise lacks clear R35 provenance.

## Build and implementation

Private stereo FLAC excerpts in the ignored, server-denied `.roadfinity/originals` directory preserve the engine material from seconds 14–85 and 19–210 respectively. To rebuild locally, set `FFMPEG` to the executable and run `node tools/prepare-recordings.mjs`. The generator uses high-pass and low-pass filtering, light spectral noise reduction, hand-selected boundaries, local sweep correction, correlated rising zero crossings, cosine crossfades, DC removal, RMS matching and peak protection. It emits mono 24 kHz 16-bit PCM and a lossless FLAC bank with wrap padding for browser resampling. The project ships both forms. Normal playback fetches only one FLAC per selected vehicle. Unsupported decoding falls back to the WAV files.

| Area | Modified or added files |
| --- | --- |
| Assets and rights | `assets/audio/vehicles/bugatti_chiron/`, `assets/audio/vehicles/nissan_gtr_r35/`, `audio_sources.json`, `public/vehicle-audio.txt`, `ASSET_LICENSES.md`, `VEHICLE-AUDIO.md` |
| Audio and UI | `src/audio.js`, `src/ambience.js`, `src/recorded-engine.js`, `src/recording-mix.js`, `src/engine-audio.js`, `src/menu.css` |
| Processing and tests | `tools/prepare-recordings.mjs`, `tools/recordings-check.mjs`, `tests/vehicle-audio.html`, `tests/audio.html`, `tests/engine-render.js`, `tests/recordings.test.js` |
| Earlier speed-dependent camera change | `src/camera.js`, `src/main.js`, `tests/camera.test.js` |

## Verification

- `node --test tests/*.test.js` passed 76/76, including clip length, seam discontinuity, headroom, source selection, blending, pitch response, drivetrain changes and camera motion. The audio changes do not write to physics.
- `npm.cmd run build` succeeded with existing bundler warnings about React directives and chunk size. Output contained both FLAC banks, 41 WAVs and the credits.
- With `ROADFINITY_URL=http://127.0.0.1:5174`, `node tools/audio-check.mjs` passed Chrome desktop drives for both models, all six cameras, accelerator lift, reverse, pause, mute, restart, wet traffic and 50 combinations of modes and weather. The offline tests checked output spectra, level differences at 4,000 RPM, previous source retirement, redline and shutdown. Maximum absolute sample across the last 50-case run was 0.493.
- `node tools/recordings-check.mjs --listen` passed at a 390 × 844 touch viewport in Chrome, with both FLAC banks and forced PCM fallback. No HTTP errors were seen. Desktop touch emulation does not establish physical Android or iOS playback. The 15-second left-channel driving renders measured −23.3 and −23.4 LUFS integrated, with true peaks of −9.7 and −9.5 dBTP respectively. No obvious loop clicks or clipping were heard in the sampled drives. The Chiron has more audible roadside noise and less upper-range detail.

## Existing environment audio

- `road-audio.js` uses wheel motion, slip, signed travel, moisture and the actual road location. It differentiates the shoulder, deck, wet or snowy pavement and ordinary asphalt. The tunnel and bridge sends follow the engine and gameplay sliders. The weather slider controls precipitation and wind from weather. The gameplay slider controls driving wind, rolling noise, spray and traffic.

- `traffic-audio.js` uses a bounded pool of panners, filters and gain paths. It estimates traffic RPM from class, speed and acceleration because the traffic planner has no gearbox. Positions include lateral lane offset, height, signed separation and player yaw. Doppler uses projected listener and source velocities in m/s.

Both carriageways spawn traffic. The return carriageway uses negative longitudinal velocity for Doppler calculations. The compact, sedan, SUV, van, diesel truck, bus, pickup and muscle car have separate tunings. The taxi uses the electric treatment as an audio design choice. The existing fleet has no dedicated supercar or EV model. A traffic source can set `userData.audioType` to `supercar`, `electric` or another key in `traffic-audio.js`. Oncoming audio accepts negative speed in km/h or `userData.oncoming` with positive speed.
