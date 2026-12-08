# Snow stutter investigation — 2026-10-31

The initial investigation below left game implementation unchanged. A subsequent
conservative fix and its verification are recorded at the end. The browser profiling
script now supports Snow movement, dash, jump, respawn, local blizzard controls,
and the existing `?skidmarks=off` diagnostic option. It records pipeline object
paths and stops sampling before CPU-profiler stop/serialization.

## Actual development-server captures

Fresh temporary guest per run, actual local backend, Vite dev server on port
3000, headless Chrome, WebGPU, 960 × 640. GPU tests and source edits did not run
concurrently with the captures. Movement was applied through the game's input
store and verified by changed player positions. All action markers were alive;
the injected death went through the real respawn UI and backend approval.

| Scenario | First movement → dash, maximum interval | Dash → jump, maximum interval | Death request → end of post-respawn sample, maximum interval |
| --- | ---: | ---: | ---: |
| Default Snow | 277.8 ms | 55.4 ms | 644.4 ms |
| Additional local blizzard scenario | 277.6 ms | 627.8 ms | 633.3 ms |
| Existing skidmarks-off option | 16.7 ms | 327.8 ms | 677.8 ms |

No interval ≥ 1 s occurred in these three post-reveal samples. This does not
mean Snow is stutter-free: the 0.28–0.68 s interruptions are observable and repeat.
Spawn positions differ, so these are diagnostic comparisons, not exact speedup
benchmarks. Entry times were 24.54/25.28/25.70 s respectively.

## Findings

1. **First movement: snowball skid marks miss preparation.**
   `SnowballSkidMarks.tsx:createTrail` builds a hidden mesh with no gameplay
   preparation opt-in. The ordinary batch preparer traverses visible objects,
   so this mesh is omitted until the first actual trail appears. Both enabled
   runs created its `MeshStandardNodeMaterial` pipeline during first movement;
   the disabled run created no pipeline in that window and its maximum interval
   was 16.7 ms. The default run's slow frame used 78 ms in render/post and a GPU
   queue fence took 274.9 ms. This supports first render preparation/upload as
   the cause of the first-movement hitch, rather than just steady trail clipping.
   The six main geometry arrays contain 589,824 vertices × 14 four-byte values,
   totaling 31.5 MiB before auxiliary arrays and the generated texture.

2. **Respawn: Snow destroys and recreates the local player tree.**
   `SnowPlanetScene.tsx` uses `localSpawnPosition && <PlayerRenderer
   key={localSpawnKey}>`; spawn resolution sets the position to null and changes
   its key. This recreates character materials, snowball visuals, wind effects
   and trail resources. Ember instead retains its player and passes a spawn
   sequence/pending state. The Snow captures show new character/snowball and
   wind pipelines around respawn, with changed object/material identities.
   With trails disabled the hitch still reached 677.8 ms and a GPU fence took
   486.6 ms. Therefore trail work alone does not explain or fix respawn stutter.

3. **Entry: the remote-player effect container mounts late.**
   Snow still gates `<RemotePlayersRenderer />` on `networkActive`, rather than
   mounting its inactive visuals during loading as Ember does. New Sprite and
   MeshBasicNodeMaterial pipelines under `remote-player-visuals` appeared after
   activation even though the test room contained zero remote players: this
   container also mounts the stun particle systems. Actual peer arrival remains
   an additional untested case. Startup also showed a late local character
   shadow pipeline. Default transition intervals reached 427.9 ms; the first
   interval crossing the world-reveal marker was 222.2 ms.

4. **Weather: distinguish particles from the visible lightning mesh.**
   Snow's resident weather already warms its five particle systems during
   loading. The forced 25 s blizzard window had no interval ≥ 50 ms and no new
   render pipeline. However, a real lightning strike was not confirmed: strikes
   require a suitable visible tree. The separate hidden lightning cylinder
   group at `LowPolyWeather.tsx` is not opted into gameplay preparation. This is
   a code-level first-use preparation gap, not a measured lightning hitch.

5. **Dash interruptions need separate attribution.**
   The 627.8 ms and 327.8 ms dash-window gaps had no newly created render pipeline
   in those windows. They must not be assigned to shader compilation merely
   because the other hitches involve shaders. Further investigation is needed
   to explain those variable gaps.

The previous common light-list, stable Fog and inactive bounce-injection fixes
also apply to Snow. No world-wide shader invalidation like the original Ember
capture was observed. Snow has additional lifecycle and first-use paths of its own.

## Reproduction and limits

From `frontend`, set `AUDIT_ORIGIN=http://127.0.0.1:3000`, choose a unique
`AUDIT_REPORT_TAG`, and put `AUDIT_ARTIFACT_DIRECTORY` outside the repository:

```text
node scripts/test-tps-gameplay-browser.mjs --webgpu --stutter --snow
node scripts/test-tps-gameplay-browser.mjs --webgpu --stutter --snow --snow-weather
node scripts/test-tps-gameplay-browser.mjs --webgpu --stutter --snow --no-skidmarks
```

Compact metrics and pipeline paths are in `snow-stutter-investigation.json`.
Raw captures/CPU profiles are under
`C:/Users/jino9/.codex/visualizations/2026/10/31/01a19019-120f-7863-89c2-630989eb7b2c/snow-stutter-investigation/`.
All three reports preserve the existing startup Canvas `null.addEventListener`
exception, so this is not an error-free end-to-end audit. These are short,
single-guest WebGPU dev captures; production, WebGL, live multiplayer collisions,
actual lightning and longer play have not been verified here.

Validation: profiling script syntax check and ESLint pass. No production build
was necessary because only the test harness and investigation reports changed.

## Subsequent conservative fix

Changed only the confirmed first-trail preparation and respawn reconstruction
paths. Dash, weather/lightning, remote-player startup and entry transition logic
remain outside this fix.

- Opt the hidden skid-mark group into the existing bounded gameplay preparation.
- Use Snow's existing retained spawn position/sequence API, retaining player and
  snowball visual resources across pending/ready transitions.
- Start a new life-local Snowball state/ID while retaining its rigid body; reset
  rolling history and collider radius, and disable the body while spawn is pending.
- Clear old tracks by resetting draw range and ring metadata, retaining buffers,
  material and texture. Existing behavior removed tracks with the previous life.
- Memoize the snowball emissive graph, so ordinary death/invulnerability rerenders
  do not replace the graph and overwrite the installed preparation modifiers.

Actual WebGPU development-server validation with trails enabled:

| Window | Initial default sample | After fix |
| --- | ---: | ---: |
| First movement → dash, maximum interval | 277.8 ms | 16.7 ms |
| Death request → end of post-respawn sample, maximum interval | 644.4 ms | 166.6 ms |
| Entry time | 24.54 s | 25.89 s |

The player model/material identities, snowball rigid body, and trail mesh,
geometry and material identities were retained. Trail draw count reset from
193536 to 0; snowball score/radius reset to 50/0.5 with a new life ID; player
collision was enabled with exactly one controller. No trail/player/snowball
pipeline was created in the first-movement or respawn windows. Wind/celestial
pipelines and smaller frame gaps still occurred. Spawn positions differ between
samples, so this is not a controlled loading-time or frame-rate benchmark.

Validation:

- `node scripts/test-tps-gameplay-browser.mjs --webgpu --stutter --snow --assert-snow-retained`
  (actual local server; raw captures outside the repository).
- `node scripts/test-tps-render-preparation-browser.mjs --snow-respawn`: four
  lives on each WebGL/WebGPU backend; fixed-rock collision remains correct,
  pending bodies are disabled, one snowball/controller exists, score/motion and
  tracks reset, and GPU resources remain retained.
- Gameplay preparation regression suite; Snow respawn, snowball score and ground
  tests; TypeScript/Vite production build; changed-file ESLint.

Compact follow-up evidence: `snow-stutter-fix-verification.json` and
`snow-retained-player-collision.json`. The baseline limitations, including the
existing startup Canvas exception, still apply.
