# Roadfinity driving checks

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
