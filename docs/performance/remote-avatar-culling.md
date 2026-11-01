# Remote avatar culling — 2026-11-01

Remote avatars now use main-camera frustum and conservative planet-core
occlusion checks, distance-based detail/shadow reduction, and a separate
temporary visibility pass for the rear-view camera.

## Behavior

- Beyond 90 camera-space meters, hide eyes and hats. Restore them inside 75 m,
  retaining the body silhouette at longer visible distances. Name tags have a
  separate range: hide beyond 225 m and restore inside 187.5 m (2.5× the original).
- Stop remote body shadows beyond 55 m; restore inside 45 m. Nearby offscreen
  casters remain available for shadows without rendering unnecessary details.
- Hide an entire avatar when outside the padded frustum and not needed as a
  nearby shadow caster, or when its padded bounds are safely behind the inner
  radius-400 planet core. The core check is disabled inside that core.
- Use a seven-unit bounding margin for accessories, stun effects, motion, and
  screen edges. View checks run after camera/pose updates each frame, preventing
  a low-frequency visibility timer from delaying fast camera turns.
- Suspend hidden hit/blink and stun-effect work. Fully hidden animation stops;
  nearby offscreen shadows retain 15 Hz animation. Existing distant animation
  LOD continues to apply.
- Keep all remote rigid bodies, colliders, interpolation, network state, and
  hit-test position registries. Snowballs retain their existing independent
  rendering/physics behavior; this change targets avatars.
- Re-evaluate avatars for rear rendering, then restore main-pass visibility and
  shadow/detail flags in `finally`. Rear-visible avatars continue visual updates.
- Restore all visual flags for inactive gameplay/GPU preparation trees.

## Controlled before/after measurement

Same isolated Chrome/WebGPU browser, 960×640 development build, eight-second
samples after stabilization. Synthetic peers enter the production event drainer
at 20 Hz. Culling is disabled/enabled within the same run. These figures describe
client visual processing, excluding socket decoding and combat; they are not an
absolute FPS guarantee for another viewport or machine.

| 19 remote peers | Before | After | Main-view draws before → after |
| --- | ---: | ---: | ---: |
| Near, all visible | 8.34 ms | 8.17 ms | 164 → 162 |
| Approximately 141–150 m from local player | 7.44 ms | 5.90 ms | 164 → 86 |
| Approximately 296–305 m from local player | 7.04 ms | 5.62 ms | 166 → 90 |
| Camera turned away, nearby casters retained | 5.70 ms | 5.65 ms | 58 → 52 |

Far-case frame time fell approximately 20%. Near-case differences are small
relative to run-to-run variation: the optimization preserves nearby appearance
and does not solve the cost of displaying 19 detailed nearby avatars. Initial
solo baseline was 5.61 ms and final baseline 5.86 ms. Returning near after the
far/offscreen tests restored all 19 avatars' detail and shadow flags.

The culling CPU scope averaged about 0.006–0.007 ms per frame for 19 peers.
At the two far distances, shadow draws fell from 105/84 to the solo level of 67.
The harness verified 19 mounted avatars and 19 enabled rigid bodies throughout
every populated condition. No gameplay-phase browser exceptions or console
errors occurred. The temporary measurement guest was cleaned up.

The report separately records a canvas event-source `addEventListener` mount
exception during startup, before fixtures were installed. It is not counted as
a clean startup; gameplay assertions begin after successful entry. GPU timestamp
queries have not been validated as whole-frame GPU time.

## Validation and reproduction

- `npm run test:remote-culling`: frustum/horizon checks, distance hysteresis,
  shadow retention, rear-only visibility and restoration after render failures,
  re-entry, inactive preparation, and the existing terrain rear-culling tests.
- `npm run build`: TypeScript and production bundle passed.
- `npm run measure:session-client -- --culling`: 11 browser conditions passed,
  including body retention, far detail/shadow reduction, and near re-entry.

See [the compact browser report](session-20-client-culling-webgpu.json). Detailed
captures are in the ignored frontend cache paths listed in that report. The
earlier [20-player assessment](session-20-assessment.md) documents the baseline
investigation and server measurements.
