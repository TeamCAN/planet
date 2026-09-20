# AI 봇(더미 캐릭터) 시스템 기획

> 개정 이력: 초안은 PeerJS P2P·클라이언트 authoritative 구조를 전제로 작성됐으나, `4966186 feat: migrate multiplayer to dedicated server` 이후 해당 전제가 모두 무효가 되어 현재 코드 기준으로 재작성함. 전제가 바뀌면서 1장의 결론도 뒤집혔다.

## 배경 (현재 구조)

P2P는 이미 제거됐다. `frontend/package.json`에 `peerjs` 의존성이 없고 `socket.io-client`만 남아 있다.

- **서버 authoritative, Socket.IO 기반**: Spring 백엔드의 `dedicated/` 패키지가 실시간 게임 서버다. `SocketIoConfig`/`SocketIoLifecycle`이 서버를 띄우고, `DedicatedSocketHandler`가 이벤트를 라우팅하며, `DedicatedRoomRuntime`(약 1,050줄)이 방 단위 게임 상태를 보유한다.
- **월드 틱**: `DedicatedSocketHandler`의 단일 `ScheduledExecutorService`가 `WORLD_STATE_INTERVAL_MS = 50`(20Hz)으로 `flushWorldStates()`를 돌린다. 이 안에서 `tickEnemies` → `tickEnemyMovement` → `tickProgression`을 순서대로 실행하고, 결과를 `world:state` / `enemy:state` / `item:state` / `enemy:death` / `player:damage` 등으로 방에 브로드캐스트한다.
- **플레이어 transform**: 클라이언트가 `network:message`의 `type: "transform"`으로 자기 위치를 올리면 `DedicatedRoomRuntime.apply()`가 `room.players`에 저장하고 `pendingPlayers`를 통해 다음 `world:state`에 실어 보낸다. 즉 **서버가 이미 모든 플레이어의 위치를 알고 있다.**
- **서버측 충돌/지형**: `CombatCollisionWorld.terrain()`이 지형 콜라이더를 서버에 들고 있고, `CombatStructures`, `CombatBudget`이 함께 쓰인다. 히트스캔 판정(`applyHitscanCandidate`), 접촉 데미지, 드롭 생성(`spawnDrop`)까지 서버가 처리한다.
- **적 AI가 이미 서버에서 돈다**: `tickEnemyMovement`가 `collectPlayerPositions` → `findNearestPlayer`로 추격 대상을 고르고, 적끼리 분리(separation)를 계산하고, `quaternionFromBasis`로 바라보는 방향까지 만들어 `EnemySnapshot`으로 내보낸다. 틱 델타는 `MAX_ENEMY_TICK_DELTA_SECONDS = 1/20`으로 클램프해 GC 스톨 시 순간이동을 막는다.
- **클라이언트 렌더링**: 원격 캐릭터는 `RemotePlayersRenderer` / `RemotePlayerRenderer` / `remotePlayerRegistry` / `useRemotePlayerStore`가 담당한다. 로컬 플레이어만 koota ECS + Rapier로 직접 시뮬레이션한다.
- **스폰 함수**: `features/spawn/playerSpawn.ts`에 `getRandomPlanetDirection()`(구면 랜덤), `getDirectionNearPlayer(anchorPosition, spawnRadius)`(기존 플레이어 근처 접평면 샘플링), `resolveSpawnPosition(direction, rapierWorld)`(레이캐스트 지표면 탐지)이 있다. **다만 이들은 THREE/Rapier에 의존하는 클라이언트 코드라 서버에서 그대로 못 쓴다** — 아래 4장 참고.

## 목표

플레이어 대신 자리를 채우는 더미 캐릭터(AI 봇)를 추가한다. 실제 플레이어 객체와 동일한 구조를 최대한 재사용하고, 봇 여부를 표시하는 식별자만 추가해 별도 제어 로직이 적용되도록 한다.

---

## 1. 상태 관리 위치

| 옵션 | 설명 | 장점 | 단점 |
|---|---|---|---|
| **A. dedicated 서버 authoritative (권장)** | `DedicatedRoomRuntime`이 봇을 방 상태로 보유하고 20Hz 틱에서 이동을 계산, 기존 브로드캐스트 경로로 전송 | 적 AI가 쓰는 파이프라인을 그대로 복제하면 됨. 모든 참가자가 동일한 봇 위치를 봄. 호스트 이탈 시 소유권 이전 문제가 아예 발생하지 않음. 지형 콜라이더·플레이어 위치가 서버에 이미 있음 | 서버 틱 부하 증가. 봇 수만큼 `world:state` 페이로드 증가 |
| B. 특정 클라이언트가 로컬 시뮬레이션 후 브로드캐스트 | 한 클라이언트가 봇을 돌리고 결과 transform만 올림 | 기존 지형/물리 자산(Rapier, `resolveSpawnPosition`)을 그대로 재사용 가능 | 서버 authoritative 구조에 클라이언트 권위 경로를 다시 뚫는 역행. 해당 클라이언트 이탈 시 봇 소유권 이전 로직 신설 필요. 봇이 서버 히트스캔/접촉 데미지 판정 대상이 되려면 결국 서버가 봇 위치를 신뢰해야 함 |
| C. 각 클라이언트가 독립 로컬 시뮬레이션(비동기 고스트) | 네트워크 동기화 없이 클라이언트마다 따로 존재 | 네트워크 부담 없음 | 참가자마다 봇 위치가 다름. 사격·충돌이 성립하지 않음. 목적에 안 맞음 |

**권장: A.**

초안은 "백엔드엔 실시간 통신도 게임 상태도 없으니 서버 authoritative는 오버엔지니어링"이라며 B를 골랐지만, 그 근거가 현재는 성립하지 않는다. 서버에는 이미 20Hz 틱 루프, 지형 콜라이더, 전 플레이어 위치, 그리고 **봇과 성격이 거의 같은 NPC(적) AI 구현체가 통째로 존재한다.** 봇을 `tickEnemyMovement` 옆에 `tickBots`로 얹는 쪽이 신규 코드가 더 적고, 초안이 "미결 사항"으로 남긴 호스트 이탈 시 소유권 이전 문제도 사라진다.

---

## 2. 봇 식별 방식

초안의 "`isBot` 필드 하나 vs 별도 trait" 비교는 클라이언트 ECS를 전제로 한 것이라 A안에서는 층위가 달라진다. 서버와 클라이언트를 나눠서 본다.

**서버 (권위 소재):** `DedicatedRoomRuntime.RoomState`에 봇 맵을 별도로 둔다. `room.players`에 섞지 않는다. 이유는 `room.players`가 `transform` 메시지로만 채워지고 `playerHealth`, `progression`, `transformAt`(타임아웃 판정)이 함께 걸려 있어서, 봇을 섞으면 연결 없는 엔트리에 대한 예외 처리가 전 경로에 퍼진다. 적이 `EnemySnapshot`으로 분리돼 있는 것과 같은 이유다. 대신 `BotSnapshot` record를 정의하고 봇 전용 맵으로 관리한다.

**클라이언트 (렌더링만):** 봇은 자기 시뮬레이션을 하지 않으므로 koota `Character` 엔티티가 필요 없다. 서버가 보내준 transform을 받아 그리기만 하면 되고, 이는 원격 플레이어와 완전히 동일한 요구사항이다. 따라서 `RemotePlayersRenderer` 경로를 재사용하고, 봇 여부는 레지스트리 엔트리의 플래그 하나로 충분하다. 별도 ECS trait은 필요 없다.

즉 "실제 플레이어 객체와 동일하게 취급"이라는 목표는 **클라이언트 렌더링 층에서 원격 플레이어와 동일 경로를 타는 것**으로 달성되고, 서버에서는 적과 나란히 별도 스냅샷으로 관리된다.

---

## 3. 이동/제어 로직: 분기(FSM) vs 학습(RL/ML)

이 절의 결론은 초안과 동일하게 유지된다. 권위 소재가 바뀌어도 판단 근거가 그대로다.

| 옵션 | 장점 | 단점 |
|---|---|---|
| **A. 분기 기반 (상태 머신/비헤이비어 트리) — 권장** | 결정론적이라 디버깅 쉬움. 계산 비용 거의 없음. 서버 틱에 얹어도 부하 예측 가능. 기존 `tickEnemyMovement`의 조향·분리 계산을 거의 그대로 재사용 | 정해진 규칙을 벗어나지 못함 |
| B. 학습 기반 (RL 등) | 더 유기적인 움직임 | 학습 파이프라인·보상함수 설계 필요. 서버 authoritative로 가면 JVM에서 추론해야 해 초안이 상정한 브라우저 ONNX보다 오히려 도입 비용이 큼. 비결정적 출력이라 지형 충돌 버그 재현이 어려움. "자리 채우기"라는 목적 대비 투자 효과가 매우 낮음 |

**권장: A.** 서버로 옮기면서 B의 단점이 더 커졌다. 적 AI도 FSM 수준으로 충분히 동작 중이니 같은 수준에서 출발하고, 필요해지면 상태를 추가하는 식으로 확장한다.

재사용 대상이 구체적으로 있다:
- `findNearestPlayer` — 추격/회피 대상 선정
- 적 분리(separation) 계산 — 봇끼리 겹침 방지
- `quaternionFromBasis` — 진행 방향으로 바라보게 하는 회전 생성
- `computeDeltaSeconds`의 틱 델타 클램프 — 스톨 시 순간이동 방지

---

## 4. 스폰

**초안의 전제가 여기서도 깨진다.** 초안은 기존 클라이언트 스폰 함수를 그대로 재사용하면 된다고 했지만, `resolveSpawnPosition(direction, rapierWorld)`은 Rapier `World`를 인자로 받는 클라이언트 함수라 서버에서 호출할 수 없다. `getRandomPlanetDirection`/`getDirectionNearPlayer`도 `THREE.Vector3` 기반이다.

**그럴 필요가 없다. 서버에 이미 완성된 지표면 스폰 경로가 있다.** `spawnEnemy()`가 쓰는 2단 구조를 그대로 복제하면 된다:

1. `randomSpawnPosition(reference, random)` — 기준점의 up 벡터로 접평면 기저(`tangentA`/`tangentB`)를 만들고, `distance / PLANET_RADIUS`를 중심각으로 삼아 구면 위 지점을 해석적으로 계산한다. 클라이언트 `getDirectionNearPlayer`의 접평면 샘플링과 같은 발상이고, 이미 Java로 포팅돼 있다.
2. `groundPosition(position, elite)` — `terrain().trace(radial * (R+150), radial * (R-150))`로 반지름 방향 레이캐스트를 해 실제 지표면을 찾고, 모델 바닥 보정(`elite ? 1.72 : 1.02`)을 더한다. 히트가 없으면 `PLANET_RADIUS`로 폴백한다.

**지형 일치 문제도 이미 해결돼 있다.** `CombatCollisionWorld`는 `/combat-terrain.bin.gz`를 읽는데, 이 파일은 클라이언트와 동일한 `Geometry`에서 `npm run export:combat-terrain`(`src/scripts/export-combat-colliders.ts`)으로 추출한 콜라이더 삼각형이다. 소스 주석도 "Immutable collider triangles exported from the same Geometry used by the client"라고 명시한다. 레이캐스트는 타일 AABB 컬링 + Möller–Trumbore이고, 20Hz 틱에서 임시 객체 할당이 없도록 스칼라로 작성돼 있다.

따라서 봇 스폰은 **`spawnEnemy`의 경로를 그대로 따르되 반경 상수만 봇용으로 분리**하면 된다. 적 상수는 `ENEMY_SPAWN_MIN_RADIUS = 18`, `ENEMY_SPAWN_MAX_RADIUS = 42`, `ENEMY_SPAWN_MIN_SEPARATION = 3.2`, `ENEMY_SPAWN_MAX_ATTEMPTS = 10`인데, 봇은 "플레이어를 추격하는 적"이 아니라 "자리를 채우는 동료"이므로 더 넓게 잡는 게 자연스럽다. 클라이언트 플레이어 스폰 상수(`PLAYER_SPAWN_RADIUS = 90`)에 맞추는 쪽을 제안한다.

`spawnMode` 옵션도 그대로 성립한다. `randomSpawnPosition`의 `reference` 인자만 바꾸면 된다:
- `'system'` → `averagePlayerPosition(room)`을 reference로 (적이 이미 이렇게 한다)
- `'random'` → 구면 균일 랜덤 방향을 reference로

`isClearOfEnemies`에 해당하는 겹침 방지도 봇/플레이어 양쪽을 보도록 확장해야 한다.

---

## 종합 방향

1. **상태 관리**: `DedicatedRoomRuntime`이 봇을 보유, 기존 20Hz `flushWorldStates` 틱에 `tickBots` 추가
2. **봇 식별**: 서버는 `BotSnapshot` 별도 맵(적과 동일한 분리 방식), 클라이언트는 원격 플레이어 렌더 경로 + 플래그
3. **이동 제어**: FSM 기반. `findNearestPlayer` / separation / `quaternionFromBasis` / 틱 델타 클램프 재사용
4. **스폰**: `spawnEnemy`의 `randomSpawnPosition` + `groundPosition` 경로 복제, 반경 상수만 봇용 분리, `spawnMode`는 `reference` 인자 교체로 구현

## 미결 사항

- 봇 전송 채널: `world:state`의 `players`에 합칠지, `bot:state`를 신설할지 (적이 `enemy:state`로 분리된 선례가 있음)
- 봇 최대 개수 및 `world:state` 페이로드 증가 허용치 — `CombatBudget`에 편입할지 여부
- 봇 스폰 트리거 조건 (세션 생성 시 자동 vs 수동)
- 봇이 전투 대상이 되는지: 히트스캔 판정 대상 포함 여부, 피격·사망 처리, 경험치(`PlayerProgression`) 지급 여부
- 봇이 적의 추격 대상(`collectPlayerPositions`)에 포함되는지 — 포함하면 적이 봇에게 몰려가 실제 플레이어 체감이 바뀜
- 세션 재시작/`DedicatedSessionRegistry` 리스 이전 시 봇 상태 복원 정책

## 봇 스냅샷 스키마

클라이언트 원격 캐릭터 경로가 기대하는 형태는 `NetworkTransform`이다 (`features/network/types.ts`, `useRemotePlayerStore` 기준):

```ts
{ position: { x, y, z }, rotation: { x, y, z, w }, isProne?: boolean }
```

`useRemotePlayerStore`는 `sameTransform`으로 position 3축·rotation 4축·`isProne`을 전부 비교해 동일하면 리렌더를 건너뛴다. 따라서 봇 스냅샷은 이 필드 집합을 정확히 맞춰 보내야 하고, 값이 안 변했을 때 굳이 흔들어 보내면 불필요한 리렌더가 발생한다.

서버측 `BotSnapshot`은 `EnemySnapshot`과 `NetworkTransform`의 교집합 형태가 된다:

```java
record BotSnapshot(String id, Position position, Rotation rotation, double moveSpeed, ...)
```

`Position`/`Rotation` record가 이미 `DedicatedRoomRuntime`에 정의돼 있어 그대로 쓸 수 있다.

수신 측은 `useServerNetwork`의 `handleInitial`/`handleWorld`에서 `payload.players`를 순회하며 `queueTransform(id, value)`로 넘기는 구조다. 봇을 별도 채널로 보낸다면 `queueEnemyServerState`/`queueItemServerState`와 같은 방식으로 `queueBotServerState`를 추가하고, `players`에 합친다면 `addConnectedPlayer`가 봇을 접속자 수에 포함시키는지(= UI 표기) 여부를 먼저 정해야 한다.

## 이 문서의 근거

`origin/dev` `8287c72` 및 PR #90(`feature/dedicated-enemy-item-authority/donghyeok`) 머지 이후 코드를 직접 읽고 작성했다. 주요 참조:

- `backend/.../dedicated/DedicatedRoomRuntime.java` — `apply`, `tickEnemyMovement`, `spawnEnemy`, `randomSpawnPosition`, `groundPosition`, `collectPlayerPositions`, `findNearestPlayer`, `quaternionFromBasis`
- `backend/.../dedicated/DedicatedSocketHandler.java` — `flushWorldStates`, `WORLD_STATE_INTERVAL_MS`
- `backend/.../dedicated/CombatCollisionWorld.java` — `trace`, `combat-terrain.bin.gz` 로딩
- `backend/.../dedicated/DedicatedSocketEvents.java` — 이벤트 이름 목록
- `frontend/src/features/network/hooks/useServerNetwork.ts` — `handleInitial`, `handleWorld`, `syncTransform`
- `frontend/src/features/player/stores/useRemotePlayerStore.ts` — `NetworkTransform`, `sameTransform`
- `frontend/src/features/spawn/playerSpawn.ts` — 클라이언트 스폰 상수·함수 (대조용)

관련 문서: `docs/dedicated-server-architecture.md`, `docs/dedicated-enemy-item-authority-validation.md`
