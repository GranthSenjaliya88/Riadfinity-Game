# Roadfinity asset register

**Publication blocked pending player vehicle clearance.** Keep previews private. A successful build does not establish rights to publish, distribute or monetize.

| Shipped material | Origin and status | Evidence or action |
| --- | --- | --- |
| `server/gtr.rfv` | [Nissan GT-R R35 NISMO Special Edition 2022 by NznCG](https://www.cgtrader.com/free-3d-models/car/sport-car/nissan-gtr-r35-nismo-special-edition-2022). CGTrader lists Royalty Free License (no AI). | Converted from the FBX and texture archive with `tools/pack-gtr.mjs`. Exterior only. Keep the sources private and review model and brand permissions before publication. |
| `server/vehicle.rfv` including embedded textures and logos | Extracted from the supplied Underground Garage Scene Blender file. Owner identified [vasu30122009 on CGTrader](https://www.cgtrader.com/free-3d-models/car/sport-car/bugatti-chiron-super-sports-300). The listing shows Royalty Free License (no AI). | [Source and missing textures](ASSET-NOTES.md). Retain download evidence, review the [vehicle safeguards](VEHICLE_PROTECTION.md) and check third-party branding rights. Recheck the garage label, wheel rig, material selectors, cameras and bounds if replaced. |
| `hero.webp`, `modes.webp`, `drive-cover*.webp` | Project-generated promotional art. The five driving menu covers depict mountain dusk, a coastal sunset, a thunderstorm, a city highway at night and a desert canyon. No third-party stock license is recorded. | Keep the creation history and review any depicted marks or vehicle likenesses before advertising. |
| `industrial_sunset_02_1k.hdr` | Poly Haven, Industrial Sunset 02, CC0 per project records | [HDR source](https://polyhaven.com/a/industrial_sunset_02) and [notes](ASSET-NOTES.md) |
| `scenery/roadside.glb` and scenery textures | Kenney Car and City kits and ambientCG Bark002 under CC0. EZ-Tree generation and leaf maps under MIT. Includes adapted geometry and project-created props. | Retain [scenery notices](public/scenery/licenses/) and [bake notes](ASSET-NOTES.md). |
| `traffic/*.glb` | Nine Tevy vehicle types, CC0 per supplied notices | [Model list and source URLs](public/traffic/CREDITS.md). Preserve Basis Universal Apache 2.0 and meshoptimizer MIT notices alongside their decoders. |
| Barlow and Barlow Condensed | The Barlow Project Authors, SIL Open Font License 1.1 | Production includes the two license files in `dist/licenses/`. |
| React, React DOM, Scheduler, Three.js and Lucide (including `menu-icons.svg`) | Runtime package licenses | The build copies the corresponding installed LICENSE files into `dist/licenses/`. |
| Chiron and GT-R engine recordings | aTOz and FiExhaust via Wikimedia Commons, CC BY 3.0. Excerpted, filtered, stabilized, crossfaded, resampled and dynamically mixed. | Ship [credits](public/vehicle-audio.txt) with the game and keep the mixer link. See [recording inventory](audio_sources.json). |
| Site mark, icon, procedural surfaces, remaining effects and Afterglow | Project code and graphics. Web Audio generates the soundtrack and procedural effects. | See `src/music.js`, `src/audio.js`, `src/ambience.js` and `public/icon.svg`. No external recording service or music download is used at runtime. |

The packer only converts build copies. Compression does not change source ownership. Keep original permissions with the project and review this inventory whenever a model, illustration, sound or dependency changes. Local reference images, offline source folders and review screenshots are outside the production output.
