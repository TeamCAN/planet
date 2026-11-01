# Moving player self-shadow correction

Follow-up: Snow now refreshes all cascades every active frame because growing
and dashing snowballs can leave cascade zero. See `snowball-self-shadow-fix.md`.
The near-only/distant schedule described below remains in use on Ember.

The previous shadow cadence optimization retained every cascade on alternate
frames. Animated or moving characters could then receive their own shadow from
the previous pose, producing dark flickering strips on the body. This change
does not adjust shadow bias or normal bias.

The nearest cascade now renders every active frame. Distant cascades retain
the existing update schedule, with their light and target positions frozen to
match their retained maps. Camera discontinuities still force a full refresh.
Rear-view staggering uses the full-refresh marker, allowing rear updates during
near-only frames.

## Verification

The real WebGPU reproduction moves the rounded player body between captures.
Against a full-refresh reference, frozen shadows changed 750 of 27,854 body
pixels (maximum channel difference 136). With the near cascade refreshed,
zero body pixels differ from the reference. See
`moving-player-shadow-verification.json` and `moving-shadow-*.png`.

The cascade browser test verifies full/near/full/near submissions (28/17/28/17
draws), frozen distant transforms, and full refresh after a teleport.

Refreshing the near map every frame restores correctness at an additional
rendering cost compared with freezing every map. Distant maps still skip work.
The new offline TPS A/B capture is `tps-near-shadow-p95-ab.json`: staggered
samples measured CPU averages 5.74/5.59ms, P95 7.7/7.0ms and rear updates at
20Hz, with no full-shadow/rear overlap. These synthetic samples do not measure
the user's session FPS or isolate the cost of this correction.

The full-scene runner's clean-console assertion still fails on two previously
observed destroyed ShadowDepthTexture startup errors. Its per-cycle GPU
validation passed; the dedicated moving-shadow and cascade tests passed.

Production build, TypeScript, targeted ESLint, shadow/rear schedule tests,
rear-view behavior tests, and preparation unit checks passed.
Rear-view rendering/preparation integration also passed on WebGL2 and WebGPU.
