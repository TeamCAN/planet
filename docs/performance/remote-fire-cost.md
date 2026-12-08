# Remote gunfire sound/FX investigation — 2026-11-01

The original investigation below measured the existing behavior. The subsequent
one-shot audio fix and its validation are recorded at the end.

## Findings

Gunfire uses the configured 250 m quadratic attenuation. An actual browser
request from approximately 502 m returned a playing positional voice whose gain
became zero. The one-second asset is loaded/cached, but every fire still creates
a new GainNode, PannerNode and AudioBufferSourceNode. All active spatial voices
continue through matrix/panner updates and distance-gain updates each frame,
including voices with zero gain.

Remote fire also always enters the weapon FX store. Its real renderer uses
fixed-capacity instancing (already a useful optimization), but the batches have
`frustumCulled = false`, and the per-fire loop has no view/distance rejection.
Thus offscreen distant fires still cause store notifications, instance matrix
and color writes, buffer uploads and draw submissions. Avatar culling does not
cover these independent FX batches.

## Isolated measurement

Eight four-second conditions, headless Chrome, a 256×256 WebGL fixture, actual
SoundService and WeaponFireFxRenderer. Nineteen rifles produce 171 shots/sec
without reload pauses, an upper-bound workload rather than the live bots' mean
rate. Far sources lie beyond 500 m and outside the camera frustum. Test-only
wrappers skip far audio, far FX, or both, then restore the original functions.

| Condition | Panners created in 4 s | Spatial-audio CPU mean/frame | FX update + empty-scene render mean/frame |
| --- | ---: | ---: | ---: |
| Idle | 0 | 0.001 ms | 0.103 ms |
| Near current | 683 | 0.801 ms | 0.110 ms |
| Far current | 684 | 0.829 ms | 0.102 ms |
| Far, audio creation skipped | 0 | 0.001 ms | 0.122 ms |
| Far, FX skipped | 683 | 0.876 ms | 0.065 ms |
| Far, both skipped | 0 | 0.001 ms | 0.085 ms |
| Far current repeat | 683 | 0.802 ms | 0.093 ms |
| Idle repeat | 0 | <0.001 ms | 0.085 ms |

Far-current spatial-update p95 was about 1.5–1.6 ms. Far FX still issued about
four draw calls per measured frame and about 34,000 instance-matrix writes over
four seconds. Skipping far FX removed those draws/writes and store notifications,
but its measured main-thread benefit was much smaller than the spatial-audio
work in this fixture. Do not subtract overlapping/noisy fixture scopes to claim
a precise whole-game FPS gain.

## Interpretation and limits

The audible-distance feature works; it is attenuation rather than voice
creation culling. Preventing clearly inaudible one-shot gunfire from creating
audio nodes is the first optimization candidate. Looping or attached sounds
need separate treatment because listeners can later move into range. Visible
tracers must not be discarded solely because their shooter is outside the
camera; their segments may enter the main or rear view.

These results do not establish that gunfire explains all of the user's TPS
70–100 FPS. This fixture excludes terrain, enemies, shadows, post-processing,
transport, and full gameplay rendering. Web Audio/HRTF work on other threads
is not directly timed here.

The audio clock ran slower under the many-panner cases (about 2.1–2.9 audio
seconds over four wall-clock seconds), then caught up when audio creation was
skipped. Several hundred silent active voices were observed under this headless
stress load. Those peaks and CPU costs are not predictions for a real output
device or the live workload with reload pauses. Frame cadence remained close to
the test machine's 180 Hz ceiling in the otherwise empty fixture, so the test
does not provide a whole-game FPS improvement percentage.

See [raw summarized measurements](remote-fire-cost.json). Reproduce from
`frontend`, without changing or restarting the user's game server:

```powershell
node scripts/measure-remote-fire.mjs
```

The script creates a separate Vite process and disposable browser profile, and
closes its own browser/server afterward. No game accounts or session membership
are created or modified by this fixture.

## Applied fix: skip inaudible one-shot gunfire

`playWeaponFireSound` now opts into `SoundService` range culling. For stationary
spatial one-shots, requests at or beyond 250 m from the listener's world position
return before buffer lookup/loading or Web Audio node allocation. Range is
checked again after an asynchronous asset load in case the listener moved.

The option does not discard looping/attached sources or non-spatial local
feedback. Existing attenuation, mute/unmute, replay, and node release logic are
preserved. This change does not modify the FX batches described above.

The same eight-condition fixture was rerun after the fix:

| Case | Shots before / after | Panner nodes before → after | Spatial CPU mean/frame before → after |
| --- | ---: | ---: | ---: |
| Near | 683 / 683 | 683 → 683 | 0.801 → 0.872 ms |
| Far | 684 / 684 | 684 → 0 | 0.829 → <0.001 ms |
| Far repeat | 683 / 684 | 683 → 0 | 0.802 → <0.001 ms |

Both far cases had zero active voices after the fix. These are isolated
headless measurements, not a forecast of whole-game FPS. See the
[post-fix report](remote-fire-cost-after.json); the original report is retained.
Rerunning the command now writes the post-fix report.

`npm run test:audio` passed real-browser checks for zero load/node creation
outside range, the exact 250 m boundary, near-range playback, listener world
transforms, movement during loading, local feedback, looping/attached sources,
quadratic attenuation, settings, replay, and cleanup. Production build also passed.
