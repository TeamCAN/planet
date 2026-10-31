# Audio assets and category audit

All currently enabled audio belongs to **SFX (효과음)**, multiplied by master volume.
Environmental loops are effects too. `musicVolume` is reserved for future BGM;
there is currently no active music track, so the settings UI exposes master and SFX only.

| Catalog entry | Actual use | Category / playback |
| --- | --- | --- |
| weaponFire | Local rifle/pistol/ballistic secondary fire; remote TPS fire | SFX; local 2D, remote 3D |
| laserFire | Local and remote laser fire, short energy pulses at 20Hz | SFX; local 2D, remote 3D |
| katanaSwing | Local and remote katana attacks | SFX; local 2D, remote 3D |
| grenadeExplosion | Local and remote grenade detonation, including missing projectile fallback | SFX; 3D |
| rocketExplosion | RPG and rocket-jump ROCKET skill events | SFX; 3D |
| playerHit | Local player receives damage | SFX; 2D feedback |
| jump | Snow player jumps | SFX; 2D |
| snowballHit | Offensive and defensive snowball collisions | SFX; 2D |
| snowballRoll | Moving, grounded snowball | SFX; 2D loop |
| itemGet | Item pickup and pickup result | SFX; 2D |
| planetEntry | Entering a planet | SFX; 2D |
| uiClick | Enabled clickable UI controls | SFX; HTML Audio, reads master/SFX |
| waterAmbient | Underwater loop, stopped on exit | SFX; previously classified as music and missing its file |
| leftSound / rightSound | SOUND developer test scene only | SFX; 3D test sources |

Remote gunshots use HRTF directional panning and quadratic attenuation: full volume
within 4 world units, one-quarter amplitude at 127, silent at and beyond 250 (game metres).
Gain is `clamp((250 - distance) / (250 - 4), 0, 1)^2`, updated as the listener moves.
The panner supplies direction with its own attenuation disabled for this curve.
Explosions use a 100m range with an 8m reference distance. Their source is
the detonation position; local gunshots provide direct feedback for the shooter.
LASER uses a synthesized electrical pulse (.085s) whose tail overlaps the next shot at 20Hz.
KATANA uses a synthesized air sweep with a restrained metallic tail (.34s).
Both use their own attack sound instead of ballistic gunshots, with the same
250m quadratic attenuation for remote attacks. Pulses end naturally when firing stops.

`snowballThrow` had neither a call site nor a file; its stale catalog entry was removed.
`dashBoost` had no call site; its catalog entry was removed. `sfx/booster.ogg` and
`ambient/wind.mp3` remain on disk as unused assets. Left/right clips are test-only.

The explosion, laser, katana, player-hit and
underwater WAV are original deterministic procedural syntheses, generated with
`python scripts/generate-audio-effects.py`. No external samples are required.
Explosions combine a short noise crack, descending bass, filtered rumble and debris tail.
These can later be replaced by recordings at the same URLs.

Volume settings subscribe directly to the audio service, including settings hydration.
Initial voice gain is set immediately before playback, preventing short transients
from leaking through Three's default gain smoothing when muted. Positional SoundObject
voices share this service, so changing a volume no longer restarts their loops.

Run `npm run test:audio` for real-browser asset decoding, live volume changes, remote
fire, spatial voice lifecycle, measured offline distance attenuation and explosion-event playback.

Water entry splashes and bullet impact/hit confirmation sounds are intentionally disabled.
The local player damage sound (`playerHit`) is retained. `sfx/water-splash.mp3` is unused.
