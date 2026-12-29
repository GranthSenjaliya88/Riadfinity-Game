# Vehicle asset notes

The player vehicle was extracted from the user-supplied `uploads_files_4478463_Underground+Garage+Scene.blend`. The supplied `bugatti.fbx` contained no scene objects. The extracted GLB contains car geometry and embedded textures; it includes recognizable Bugatti branding.

License and permission for commercial use were not included with the supplied files and have not been verified. Obtain appropriate permission before publishing or monetizing the game with this vehicle.

The Blender source referenced these image files that were not found in the supplied texture archive: Badge_ao.png, CalliperZone_diff.png, CalliperZone_gloss.png, CalliperZone_ref.png, Carbon_Fiber_001_normal.jpg, Grille1_ao.png, Grille2_ao.png, Grille3_ao.png, Interior_ao.png, Wheel1A_ao.png. Some may not be used by the exported materials. Blender also reported shader conversion warnings; visually inspect the model.

The exported GLB has 56 source meshes, 88 primitives, 186,684 triangles, 28 materials and 31 embedded images (1 to 1024 pixels per axis). The single-pixel image is a caliper material map. Duplicate mirrored right calipers were removed from the left assemblies. The four source wheels are separate. Steering pivots carry the calipers and rotating wheels independently. Tire bounds define each hub and radius.

The runtime uniform scale gives a length of 4.50 m, width of 1.92 m across the carbon body and 2.06 m including mirrors, and height of about 1.11 m. Forward is negative Z. The road surface is at Y = 0.04 m. The collision test uses the body without mirrors. The development-only /inspect.html page provides five fixed views and orbit controls. Blender renders and Node geometry tests do not verify browser rendering or mobile performance.

## Reflection environment

[Industrial Sunset 02](https://polyhaven.com/a/industrial_sunset_02) from Poly Haven, 1024 x 512 Radiance HDR. [CC0 license](https://polyhaven.com/license) permits commercial use. This covers the environment only. The supplied car and its textures have separate, unverified rights.
