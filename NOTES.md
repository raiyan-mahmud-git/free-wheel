# FREEWHEEL — Notes & Baselines

## Step 3: Performance Optimizations & Measurements (2026-12-31)

**Test machine:**
- CPU: 12th Gen Intel(R) Core(TM) i5-12450HX
- GPU: NVIDIA GeForce RTX 3050 6GB Laptop GPU / Intel(R) UHD Graphics
- RAM: 15.7 GB

### CPU Benchmarks (Node v26.15.1) — Before vs After (Main Thread Work)

| Operation | Step 2 (Main Thread) | Step 3 (Main Thread) | Off-Thread (Worker) |
|---|---:|---:|---:|
| World map `260×260` | 57.6 ms blocking | **0 ms** (async + cached) | 51.5 ms |
| Minimap tile update | 5.7 ms (`96×96` every 8 m) | **0 ms** (cached tile draw) | 3.26 ms (`64×64` per 256 m tile) |
| Chunk terrain+normals (`18×18`, LOD 0) | 1.57 ms | **0 ms** (GPU upload only) | 7.19 ms (incl. props) |
| Chunk terrain+normals (`6×6`, LOD 1) | N/A | **0 ms** (GPU upload only) | 0.56 ms (incl. props) |
| Terrain triangles per chunk | 648 (all chunks) | 648 (LOD 0) / **72 (LOD 1, 9× fewer)** | — |
| Prop instance uploads per frame | All visible props (`DYNAMIC_DRAW`) | **0** (static per-chunk `STATIC_DRAW`) | — |
| `Mat4` temp allocations per frame | `new Float32Array(16)` per op | **0** (shared scratch buffers) | — |

### In-Browser 2-Minute Riding Test Status

- **Approved by owner (2026-12-31)** and merged into `main`.
- **Automated run:** The built-in browser subagent hit `RESOURCE_EXHAUSTED (code 429)` (quota exhausted), so no automated FPS numbers were captured.
- **Manual FPS / worst frame time readings:** None pasted yet — record `FPS`, `Worst (2s)`, and `Qual` from a 2-minute fast road ride here when available.

### Invisible Collider Fix During Review (`44d4497`)

- Found that `propDensity < 1.0` (`Low`/`Med`) and `LOD 1` hid `pine`, `broadleaf`, and `rock` meshes while still emitting their `colliders`.
- Fixed in `src/world/chunkData.js` so only non-colliding decorative `tuft` props are thinned by quality/LOD; all collidable props, gameplay objects (`gates`, `ramps`, `windmills`), and `colliders` are identical across every preset and LOD (verified by `tests/perf.test.js`).

## Step 4: Riding Feel, Physics & Controls (2027-01-02)

- All tuning constants centralized in `src/game/tuning.js` with live `F4` debug slider panel (`src/ui/tuningPanel.js`).
- Pure mechanics helpers extracted to `src/game/mechanics.js` and covered by `tests/riding.test.js` (**23/23** tests passing across the suite).
- Caught and fixed one bug via unit test: on a sustained 12% climb, flat-ground `pedalRecover` offset `climbDrain`, keeping stamina around `0.065`; climbing now suppresses flat-ground recovery so empty-stamina exhaustion actually triggers cleanly (slowing power to `0.52×` without stopping the rider).
- **For later steps:** Real AI/peloton drafting (currently drafting recovery triggers on aero tuck/coasting at speed above `9 m/s`); skybox cube seam directly overhead spotted in Step 2; true touch joystick steering if desired after mobile testing.

## Step 1: Baseline Performance (2026-12-30) — UNRELIABLE

> **WARNING: Unreliable baseline.** During this automated 60-second run, the rider left the road and became stuck in Shallow Water against a bank (~0.2 km/h for part of the run), so chunk streaming churn was much lower than real riding. **Must be re-measured while riding fast on a paved road before Step 3.**

Measured in the built-in browser view on `http://localhost:8000/` with the `F3` debug overlay enabled over **60.15 s** of riding (`KeyW` held in three ~20s legs; 119 loaded chunks):

| Elapsed | FPS | Worst Frame (2s) | Chunks | Position (x, y, z) | Speed | Surface |
|---:|---:|---:|---:|---|---:|---|
| 0 s | 144.0 | 7.1 ms | 119 | 89.2, 10.9, -18.0 | 13.2 km/h | Meadow Grass |
| 10 s | 144.0 | 7.4 ms | 119 | 89.6, 8.8, -38.7 | 0.2 km/h | Meadow Grass |
| 20 s | 144.0 | 7.5 ms | 119 | 90.4, 6.3, -58.8 | 38.6 km/h | Meadow Grass |
| 30 s | 144.0 | 7.4 ms | 119 | 82.8, -0.5, -151.8 | 13.0 km/h | Shallow Water |
| 40 s | 144.0 | 7.4 ms | 119 | 75.7, -0.5, -180.8 | 0.2 km/h | Shallow Water |
| 50 s | 144.0 | 7.4 ms | 119 | 75.1, -0.5, -181.3 | 0.2 km/h | Shallow Water |
| 60 s | 144.0 | 7.5 ms | 119 | 74.8, -0.5, -182.0 | 0.4 km/h | Shallow Water |

- **Observed FPS range:** 144.0 FPS (capped at display refresh rate; 143.5 FPS right after screenshot capture)
- **Worst frame time (2s window):** 7.1–7.5 ms during riding (13.8 ms spike right after screenshot capture)
- **Caveat:** Because the automated test held `W` without steering along the road, it crossed meadow grass and hit a steep bank in Shallow Water (~0.2 km/h for part of the run), which exercises fewer chunk loads than continuous high-speed road riding. Re-measure by hand on a fast road sprint across biomes for a worst-case streaming baseline.

## Step 1: `findNearestRoad` Test Result

- Tested 200 deterministic random starts (`mulberry32(0x12345678)`) in `[-2000, 2000]^2` via `tests/world.test.js`.
- **Result:** 200 / 200 passed (`dRoad < 2.5`). No failures to record.

## Observations for Later Steps (Not Changed in Step 1)

- **Lagoon Causeway landmark teleport:** *(Fixed in Step 2 — moved to `(252, -250)` on a real `SURF.BRIDGE` timber bridge deck above water.)*
- **Map generation cost:** `src/ui/worldmap.js` allocates a new `260×260` offscreen canvas and samples `sampleWorld` synchronously each time the map opens.
- **Per-frame matrix allocations:** `src/render/renderer.js` calls `Mat4.create()` inside the per-frame windmill and cockpit rendering passes (`mm`, `mvpM`, `leverM`, `forkM`, `wheelM`, `gpsM`).
- **Instanced batch cap:** `drawInstancedBatch` in `src/render/renderer.js` caps each prop type at `2500` instances per frame (`scratchPos` / `scratchRot` / `scratchTint`).
- **CSS file size:** `styles.css` is 724 lines (copied verbatim from `freewheel.html` plus `#debug-overlay`). All JS modules under `src/` are under 340 lines.
- **Original `freewheel.html` kept at root:** Both `freewheel.html` (original untouched commit) and `legacy/freewheel.html` exist; later steps can decide whether to remove the root copy once everyone uses `index.html`.
- **GitHub push:** Remote `origin` is configured (`https://github.com/raiyan-mahmud-git/free-wheel.git`). Not pushed automatically pending approval.
- **Console warnings:** The automated browser HUD reports console errors (`0`), but does not separately list non-error `console.warn` messages. Double-check DevTools Console manually once.
