# FREEWHEEL

An infinite, deterministic, procedural open-world first-person cycling game built with WebGL2, Web Audio, and vanilla JavaScript ES modules. No frameworks, no build step, and no external assets.

## How to run

Because the app uses JavaScript ES modules (`<script type="module">`), browsers block module loading over `file://`. Double-clicking `index.html` will **not** work. Serve the folder over HTTP instead:

```bash
python -m http.server 8000
```

Then open:

```
http://localhost:8000/
```

The original single-file version is preserved at `legacy/freewheel.html` for visual and behavioral comparison.

## Tests

Pure world-generation modules (`math`, `roads`, `terrain`) have no DOM or WebGL dependencies and are tested with Node's built-in test runner (Node 18+):

```bash
npm test
# or
node --test
```

## Controls

| Action | Key / Input |
|---|---|
| Pedal / Cruise | `W` or `↑` |
| Brake / Reverse | `S` or `↓` |
| Steer & Lean | `A` / `D` or `←` / `→` |
| Out-of-Saddle Sprint | `Shift` |
| Aero Downhill Tuck | `C` or `Ctrl` |
| Bunny Hop / Jump | `Space` |
| Shift Gears | `Q` / `E`, mouse wheel, or `1`–`8` |
| Toggle Auto-Shift | `G` |
| Free Look | Drag mouse (or `F` for pointer lock) |
| Reset Look | `R` |
| Ring Bell | `B` |
| Toggle Headlamp | `L` |
| Cycle Time of Day | `T` |
| Open / Close World Map | `M` (`Esc` closes) |
| Controls Popover | `?` (`/`) |
| Teleport to Nearest Road | `Backspace` |
| Toggle Debug Overlay | `F3` |

Touch controls appear automatically on coarse-pointer (mobile/tablet) devices once riding starts.

## Folder layout

```
index.html              App shell, HUD markup, modals, and module entry tag
styles.css              UI, HUD, map, modal, touch, and debug overlay styles
package.json            Module config and `node --test` script (no dependencies)
legacy/freewheel.html   Original single-file version for comparison
tests/
  world.test.js         Unit tests for math, roads, and terrain
src/
  main.js               Startup, resize handler, fixed-step loop, frame wiring
  core/
    math.js             clamp, lerp, smoothstep, noise, RNG, Mat4
    input.js            Keyboard, mouse drag/pointer-lock, wheel, touch input
    state.js            Shared game state and time-of-day presets
  world/
    roads.js            Procedural road/trail grid and nearest-road lookup
    terrain.js          Biomes, heights, surface types, normals
    landmarks.js        Named open-world landmarks
    chunks.js           Terrain/water chunk builder, deterministic prop scatter, streaming
  render/
    gl.js               WebGL2 context, shader compile, program link helpers
    atmosphere.js       Sun direction, sky, fog, and lighting interpolation
    meshBuilder.js      Procedural geometry builder (boxes, cylinders, tubes, wheels, cones)
    props.js            Sky cube, beacon shaft, and instanced world prop meshes
    bike.js             First-person cockpit meshes and live canvas GPS display
    renderer.js         Multi-pass WebGL2 renderer (sky, terrain, props, water, beacons, cockpit)
    shaders/            One ES module per GLSL shader pair
      sky.js
      terrain.js
      water.js
      instanced.js
      bike.js
      beam.js
  game/
    physics.js          Cycling physics, gears, collisions, gates, ramps, suspension, landmarks
  audio/
    audio.js            Procedural Web Audio (wind, tires, freehub, bell, birds, chimes)
  ui/
    hud.js              Compass, telemetry, speed lines, toasts, hints
    minimap.js          Heading-up circular minimap and shared terrain map colors
    worldmap.js         World atlas modal, stats, landmark list, click-to-teleport
    menus.js            Start ride, map/help toggles, time/light/bell/audio/teleport actions
    debug.js            F3 debug overlay (FPS, 2s worst frame, chunks, pose, speed, surface)
```
