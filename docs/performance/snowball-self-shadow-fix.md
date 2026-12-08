# Snowball self-shadow refresh

The prior correction refreshed only CSM cascade zero every frame. Snow's camera
backs away with ball growth and dash speed, and a ball can receive a retained
middle/far shadow from its previous position or rolling pose. This resembles
shadow bias artifacts but changing bias does not correct stale map contents.

`CSMProvider` now requests full refresh every active frame in `PLANET` (Snow)
and `SNOW` (the separate test scene). Ember keeps near-every-frame and scheduled
distant refreshes. Bias and normal bias are unchanged. This restores additional
shadow rendering work on Snow; no user-session FPS improvement is claimed.

There was a separate `SNOW` test-scene issue: the shared background passed
`shadowsActive=false` because only the two gameplay planets were recognized.
That scene now explicitly activates its shadows, independently of the lobby
landing phase. Lobby/planet-select shadow suspension remains in place.

## Verification

`node scripts/audit-tps-followup.mjs --snowball-shadow` uses the real noisy
snowball geometry and `SnowballMaterial` (green tint for a foreground pixel
mask). It translates and rolls the ball at camera depths 10/40/90 and radii
0.5/3/5, with an explicit legacy near-only override for comparison.

On both `PLANET` and `SNOW`, legacy middle/far captures differ from a full-refresh
reference by 473/237 body pixels (maximum channel differences 138/88). The new
policy matches the reference with zero changed body pixels at every tested
distance. A full-refresh profiler counter verifies the production provider
request, including frames without a renderer-wide update request. Empty near
cascade draw lists at depth 90 are expected from caster frustum culling.

Raw results: `snowball-shadow-verification.json`; example captures:
`snowball-shadow-stale.png`, `snowball-shadow-reference.png`,
`snowball-shadow-fresh.png`. This controlled test reproduces the stale-shadow
mechanism; it is not a capture of the user's running scene.

The existing moving-player and full/near/full/near Ember cascade WebGPU tests,
TypeScript/production build, targeted ESLint and whitespace checks passed.
