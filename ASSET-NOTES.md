# Vehicle asset notes

The player vehicle was extracted from the user-supplied `uploads_files_4478463_Underground+Garage+Scene.blend`. The supplied `bugatti.fbx` contained no scene objects. The extracted GLB contains car geometry and embedded textures; it includes recognizable Bugatti branding.

The owner identified [Bugatti Chiron super sports 300 by vasu30122009](https://www.cgtrader.com/free-3d-models/car/sport-car/bugatti-chiron-super-sports-300) as the download source. The listing describes an underground garage and a 74.3 MB Blender file, consistent with the local 77,857,327-byte file (74.25 MiB). This supports the match without independently establishing the download date or historical license.

The listing currently shows Royalty Free License (no AI). [CGTrader terms](https://www.cgtrader.com/pages/terms-and-conditions) sections 20.1, 20.3, 21A.2–3 and 21B.1 cover free downloads, third-party marks, incorporation into games, asset safeguards and the machine learning restriction. Keep the account download record and applicable terms. The public GLB was removed. See [vehicle protection](VEHICLE_PROTECTION.md) for the encrypted package, server requirements and limits. Confirm commercial rights to the design, branding and source material before release.

The Blender source referenced these image files that were not found in the supplied texture archive: Badge_ao.png, CalliperZone_diff.png, CalliperZone_gloss.png, CalliperZone_ref.png, Carbon_Fiber_001_normal.jpg, Grille1_ao.png, Grille2_ao.png, Grille3_ao.png, Interior_ao.png, Wheel1A_ao.png. Some may not be used by the exported materials. Blender also reported shader conversion warnings; visually inspect the model.

The exported GLB has 56 source meshes, 88 primitives, 186,684 triangles, 28 materials and 31 embedded images (1 to 1024 pixels per axis). The single-pixel image is a caliper material map. Duplicate mirrored right calipers were removed from the left assemblies. The four source wheels are separate. Steering pivots carry the calipers and rotating wheels independently. Tire bounds define each hub and radius.

The runtime uniform scale gives a length of 4.50 m, width of 1.92 m across the carbon body and 2.06 m including mirrors, and height of about 1.11 m. Forward is negative Z. The road surface is at Y = 0.04 m. The collision test uses the body without mirrors. The development-only /inspect.html page provides five fixed views and orbit controls. Blender renders and Node geometry tests do not verify browser rendering or mobile performance.

## Reflection environment

[Industrial Sunset 02](https://polyhaven.com/a/industrial_sunset_02) from Poly Haven, 1024 x 512 Radiance HDR. [CC0 license](https://polyhaven.com/license) permits commercial use. This covers the environment only. The supplied car and its textures have separate, unverified rights.

## Roadside scenery and traffic

The shipped scenery bundle and textures are local to public/scenery. Source notices are in public/scenery/licenses.

- Kenney [Car Kit](https://kenney.nl/assets/car-kit), [City Kit Commercial](https://kenney.nl/assets/city-kit-commercial), [City Kit Roads](https://kenney.nl/assets/city-kit-roads) and [City Kit Industrial](https://kenney.nl/assets/city-kit-industrial) are CC0. The four numbered notices correspond to this order. The adapted models include the truck, running gear, buildings, road equipment and utility props. Roadfinity supplies original coachwork for the other five vehicles, adapted proportions, material assignments, lighting, lettering and details.
- [EZ-Tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck supplies MIT-licensed tree generation and leaf maps. The reduced pine and oak meshes also provide the distant silhouettes. [Bark002](https://ambientcg.com/view?id=Bark002) by ambientCG is CC0 and resized to 512 pixels.
- The game loads the finished GLB directly. For optional offline regeneration run node tools/bake.mjs with the path to a staging directory. Extract the GLBs with filenames prefixed by their pack number and a hyphen. Stage the trusted EZ-Tree sources tree, branch, options, enums, rng and trellis and the oak_small and pine_small JSON presets with a 5- prefix. The converter writes temporary modules to this directory and uses the project Three.js version.

## Active traffic fleet

The nine Tevy CC0 vehicles supersede the earlier traffic meshes. The earlier meshes serve as fallbacks if a vehicle fails to load. See [traffic credits](public/traffic/CREDITS.md) for sources and decoder licenses. The project ships every model and decoder locally.
