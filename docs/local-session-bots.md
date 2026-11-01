# Local 20-player session check

## Leva controls (Snow and Ember)

Open **Multiplayer Test** in development mode after entering a session.
Select **소환 수** (default 19), then press **봇 랜덤 소환**. Each click adds
up to that many peers, capped by the current room's free seats. Bots remain at
random terrain-backed land positions across the selected planet; they do not
follow the player or fire weapons. Private rooms require the password field.
**소환한 봇 모두 제거** removes only peers created by this panel.

The same folder contains **순간이동 대상** and **대상 옆으로 순간이동**.
Targets are living players on the current planet, including spawned test bots.
Teleport placement checks free space and resets movement/camera state on Snow
and Ember. Progression/invulnerability controls remain in Ember's Gameplay Test.

The panel uses independent anonymous Firebase identities and real Socket.IO
sessions. Socket decoding/timers run in a dedicated Worker. The human login
is unchanged. Bots are cleaned up when changing rooms/planets, disconnecting,
leaving development mode, or after 30 minutes. Page exit cleanup is best effort;
an abruptly closed browser cannot guarantee completion of account deletion.
This feature requires no backend restart and also bundles into production builds
where development mode is available.

Validation: `npm run test:gameplay-leva` covers both teleport paths, capacity,
cancellation during signup, identity cleanup/retry and browser menu behavior.
The explicit integration command below creates isolated temporary rooms and
guests on the configured server (it does not enter the user's room). It passed
on Snow and Ember, observing the worker peer's transforms and deleting its
temporary identity:

```powershell
node scripts/test-gameplay-leva-browser.mjs --live-bots
```

## CLI runner

The temporary room default is 20 in both the frontend's explicit room creation
and the backend's automatic matchmaking. Restart the backend for the automatic
default to change. Existing rooms keep their stored capacity. Creating a new
room through the updated frontend sends `maxPlayers: 20` without a backend restart.

From `frontend`:

```powershell
npm run test:session-bots -- --inspect
npm run test:session-bots -- --wait-room
```

`--wait-room` waits up to ten minutes for exactly one public room with at least
20 seats and exactly one existing member. It then connects 19 independent
Firebase anonymous guests to that room for 30 minutes. If multiple rooms match,
select explicitly:

```powershell
npm run test:session-bots -- --session <session-id> --minutes 30
```

The script targets `http://127.0.0.1:9092` by default, accepts only loopback
hosts, and reads the public Firebase API key from the frontend's development
environment. Authentication is unchanged; tokens stay in memory. Anonymous
signup must be enabled, as for the game's guest entry. A run creates temporary
guest accounts in the configured Firebase project and deletes those identities
when it finishes normally or receives Ctrl+C. A forced process termination
cannot guarantee account cleanup.

Bots appear as `LoadBot01` through `LoadBot19`, renew activity leases, receive
world updates, and send transforms at 20 Hz. By default they remain stationary
around the first observed human position, allowing the human to walk away and
test distance culling. `--wander` makes them circle that fixed area; `--follow`
opts into following the human as in the original load test. Their altitude uses
the initial player's radius, without terrain collision.
Use `--spread` to distribute 19 stationary bots across the entire spherical map.
This samples the exported backend terrain triangles for ground height and covers
both hemispheres with a Fibonacci-sphere layout. Snow lake positions use at
least radius 500 for the ice surface. Trees, rocks and dynamic terrain changes
are not included in the placement calculation.
Use `--random-spread` instead of `--spread` to randomly rotate that evenly
spaced layout on each run and sample the terrain at the new positions.
For a TPS session, add `--shoot`: all bots send real server-validated rifle fire
events (9 rounds/sec, 24-round magazines, 1450 ms reloads). Bots aim at nearby
enemies when available and submit enemy hitscan candidates; otherwise they fire
along their facing direction. They use normal respawn requests after death.
Status includes accepted broadcasts for each shooter, so this mode verifies
server-relayed fire rather than merely counting attempted packets. Bots do not
submit player hit candidates. This is a synthetic stationary shooting workload,
not a complete movement/weapon AI or inventory simulation.
Without `--shoot`, bots do not fire or handle combat deaths. No mode renders
additional browsers or simulates snowballs.
This checks session membership, movement traffic, and remote-player rendering
on the human's browser; it is not a full combat or 20-device benchmark.

Stop a run from another terminal in `frontend`:

```powershell
npm run test:session-bots -- --stop
```

Run only one bot test at a time. Status is written every two seconds to
`frontend/node_modules/.cache/planet-session-bots/status.json` (ignored by Git).
Check `connectedBots: 19`, increasing `transformsSent` and `worldsReceived`, and
an empty `errors` array before interpreting frame-time results. All bots leave
the room on normal shutdown. The human's account and membership are preserved.
