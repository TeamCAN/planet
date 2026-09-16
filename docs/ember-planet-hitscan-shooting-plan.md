# Ember Planet TPS 히트스캔 기본 슈팅 루프 구현 계획 (v7)

## 확정 사항 요약

- 대상 슬롯: 기존 `EMBER_PLANET` 슬롯 재활용 (`locked: false`로 전환)
- 이름/테마: "Ember Planet" 유지, 성격 = TPS 히트스캔 사격 테스트 행성
- 스코프: 좌클릭 발사 / 우클릭 ADS / R 재장전 / 1·2 무기 변경 / 탄약 HUD / 발사 피드백
- 제외(이번 범위 아님): HP·데미지 반영, 킬로그, 픽업/드랍, 서버 검증, 탄도/관통, 랭킹
- 판정 권위: 클라이언트 권위 확정 (기존 sender-sanitize + relay 구조 유지)
- 무기: 최소 2종 — RIFLE(자동, hold-trigger) / PISTOL(단발, edge-trigger 성격)
- 월드: 구형 표면(`planetSettings.radius`) 유지, 바이옴/청크 없이 엄폐물·타깃·언덕 고정 배치
- 명중 이벤트 구조(`HitscanHit`)는 나중에 데미지를 붙일 수 있게 미리 잡아두되, 이번 스코프의
  필수 로직은 이 확장 필드에 의존하지 않음

## 코드 확인으로 검증된 전제 (구현 착수 전 확인 완료)

- `global/lifecycles/WorldTick.tsx`는 카메라/입력/light bounce/planetSnap과 함께
  `processOffensiveHit`/`processDefensiveHit`(스노우볼 히트 처리)를 무조건 호출한다.
- `global/lifecycles/PhysicsTick.tsx`(default export 이름은 우연히 `WorldTick`)는
  `updatePlayerMovement` + `updateSnowballSystem`을 무조건 호출한다.
  → 공통 Tick에 Snow 전용 로직이 섞여 있으므로 그대로 재사용하면 안 되고, 분리가 필요하다.
- `scenes/PlanetSelectScreen.tsx`의 `SelectablePlanet`은
  `isLocked ? 텍스처 placeholder 구체 : <SnowyPlanetWorldRenderer />`로 분기한다.
  `locked: false`로만 바꾸면 Ember도 Snow 렌더러를 쓰게 되므로 분기 자체를 수정해야 한다.
- `core/systems/updateSnowballSystem.ts`는 `collider.parent()?.handle` 비교로 대상을 구분하며,
  koota entity를 돌려주는 범용 `collider→entity` 매핑 유틸은 없다.
  → `HitscanHit`은 `targetEntity` 대신 `targetKind`/`targetId`로 설계한다.
- `global/constants.ts`의 `COLLISION_GROUPS`에서 `ITEM`과 `REMOTE_SNOWBALL`은 이미
  membership `0x0040`을 공유한다. 다음으로 비어있는 비트는 `0x0100` — `TARGET_DUMMY`에 사용.
- `features/player/remotePlayerRegistry.ts`에는 position/rotation 보간용 Map만 있고
  collider handle → peerId 매핑이 없다. → 원격 플레이어 히트마커는 이번 스코프에서 미지원
  (레이캐스트는 막히지만 `HitscanHit` 이벤트는 스폰하지 않음 — 관통이 아니라 "이벤트 없음").
- `frontend/src/features/network/types.ts`의 `NetworkMessage` 각 variant는 전부
  top-level `senderId?: string` 필드를 가진다 (`data` 내부가 아님).
- `Hud.tsx`는 `scenes/test/UiTestScene.tsx`에서만 쓰이고 실제 게임 씬에는 마운트되지 않는다.
  실제 상시 HUD는 `App.tsx`가 무조건 마운트하는 `<DebugHudManager />`이며, 이 컴포넌트는
  `document.body`에 `createPortal`로 `SnowHud` + `PositionDisplay`를 **씬 구분 없이** 띄운다.
  → Phase 7은 `DebugHudManager`를 씬 인지형으로 확장하는 방향으로 설계한다.
- `features/network/hooks/useServerNetwork.ts:89` 부근에 이미
  `if (!message?.senderId || message.senderId === mine) return;` 형태의 자기 발신(echo)
  무시 패턴이 존재한다. → `weaponFire`도 이 기존 패턴을 재사용한다.
- `NetworkTick.tsx`의 snowball sync는 `world.query(SnowballRef)` 결과가 있을 때만 동작하므로
  Ember(SnowballRenderer 없음)에서는 자연히 no-op이다. `NetworkEventDrainer.tsx`의 remote
  snowball drain도 세션/룸이 행성별로 분리되어 있다는 전제하에 Ember 세션에는 도달하지 않는다
  (이 전제는 구현 착수 시 재확인 필요 — 아래 "남은 기술 확인 사항" 참고).

## Phase 0. 구현 착수 순서

1. Tick 분리(Phase 1-A) + Snow 회귀 확인 — **최우선, 다른 모든 작업의 전제조건**
2. Ember 씬 진입/월드/스폰 + 프리뷰 분기 수정 (Phase 1)
3. WeaponRef + 입력 store/system + HUD (Phase 2, 3, 7)
4. 카메라 ADS (Phase 5)
5. 히트스캔 로컬 판정 (Phase 4)
6. 원격 weaponFire 시각 효과 (Phase 6, 6-A)
7. 백엔드 whitelist/test (Phase 6-4, 8-2)

## Phase 1. Ember 슬롯 잠금 해제 및 씬 연결

- `scenes/PlanetSelectScreen.tsx`
  - `EMBER_PLANET`: `locked: false`, description을 "TPS 히트스캔 사격 테스트 행성"으로 갱신
  - `SelectablePlanet` 렌더 분기 수정: `theme === "snow"`인 경우에만
    `<SnowyPlanetWorldRenderer />` 사용. Ember는 기존 locked 텍스처 placeholder를
    unlocked 상태에서도 그대로 재사용(전용 프리뷰 렌더러 제작은 후속 과제)
- `scenes/SceneManager.tsx`: `SCENES` 맵에 `EMBER_PLANET` → `EmberPlanetScene` 연결
  (`SceneType`은 `keyof typeof SCENES`로 자동 파생되므로 별도 타입 수정 불필요,
  다른 곳에 하드코딩된 union이 있는지는 구현 중 재확인)
- `scenes/EmberPlanetScene.tsx` (신규) 조립 목록:
  `WorldTick`, `PhysicsTick`, `NetworkTick`, `NetworkEventDrainer`, `PlayerRenderer`,
  `WeaponGameplayTick`, `EmberPlanetWorldRenderer`, `RemoteWeaponFireRenderer`
- `features/planet/ember/EmberPlanetWorldRenderer.tsx` (신규, `physics={true}`)
  - 행성 표면: 기존 `SnowyPlanetRenderer`/`IcePlateRenderer`의 실제 collider 구성 방식을
    구현 착수 시 확인 후 동일 패턴 적용
  - 엄폐물: `fixed RigidBody` + `CuboidCollider`, `OBSTACLE` 그룹
  - 타깃 더미: `fixed RigidBody` + `CuboidCollider`, `TARGET_DUMMY` 그룹(Phase 4-6)
- `features/spawn/hooks/useLocalPlayerSpawn.ts` / `playerSpawn.ts`에 Ember 스폰 지점 추가

## Phase 1-A. 공통/행성별 Tick 분리 (최우선 작업)

- `WorldTick.tsx`: 카메라/`useInputListener`(= movement input listener, 주석으로 명시)
  /light bounce/planetSnap만 남기고 `processOffensiveHit`/`processDefensiveHit` 제거
- `PhysicsTick.tsx`: `updatePlayerMovement`만 남기고 `updateSnowballSystem` 제거
- `features/snowball/lifecycles/SnowGameplayTick.tsx` (신규): 빼낸 두 로직 이동
- `features/weapon/lifecycles/WeaponGameplayTick.tsx` (신규): 무기 입력/발사/재장전 시스템 배치,
  내부에서 `useWeaponInputListener()` 마운트
- `SnowGameplayTick` 적용 대상 씬: `scenes/Game.tsx`, `scenes/test/PlanetTestScene.tsx`,
  `scenes/test/SnowTestScene.tsx`(snowball 사용 여부 확인 후 필요 시 추가) — 누락 시
  스노우볼이 조용히 동작 안 하는 회귀가 발생하므로 Phase 8에서 반드시 재확인

## Phase 2. 무기 상태 ECS trait

`core/traits/WeaponRef.ts` (신규) — 전체 필드:

```ts
// 런타임 상태
currentWeaponId: WeaponId
isReloading: boolean
isAiming: boolean

// 시간 기준 (전부 performance.now() 기준. 네트워크 payload의 firedAt만 예외로 Date.now())
reloadStartedAt: number
fireCooldownUntil: number
emptyClickUntil: number

// 탄약 (무기별 개별 저장 — 무기 전환해도 꼬이지 않도록)
ammoByWeaponId: Record<WeaponId, { magazineAmmo: number; reserveAmmo: number }>
// reserveAmmo는 이번 스코프에서 무제한 취급, 소모 로직 없음. HUD 표기는 "24 / INF"

// 발사 카운터
shotSequence: number  // 발사 성공 시에만 증가, 네트워크 shotId 생성에 사용

// 입력 seq 소비 상태 (모듈 전역 변수가 아니라 엔티티 필드로 — 리스폰/씬전환에도 안전)
lastConsumedTriggerSeq: number
lastConsumedReloadSeq: number
lastConsumedSwitchSeq: number

// 프레임 입력 버퍼 (updateWeaponInputSystem이 채우고, clearWeaponFrameInputSystem이 리셋)
triggerPressedThisFrame: boolean
triggerHeld: boolean
reloadPressedThisFrame: boolean
switchWeaponRequested: WeaponId | null
aimHeld: boolean
```

`PlayerRenderer.tsx`에서 `IsPlayer` 엔티티 생성 시 항상 attach (Snow Planet 플레이어에도
붙지만 `WeaponGameplayTick`이 없는 씬에서는 아무 시스템도 건드리지 않으므로 실질적 영향 없음).

`core/events/HitscanHit.ts` (신규):

```ts
ownerEntity   // 추후 공격자별 피드백/통계 확장용으로 유지, 이번 스코프 필수 로직은 미의존
targetKind: 'targetDummy' | null   // remotePlayer는 이번 스코프에서 이벤트 스폰 대상 제외
targetId: string | null
hitPosition
weaponId
ownerProcessed: boolean
targetProcessed: boolean
```

`features/weapon/weaponDefs.ts` (신규):
- 공통 필드: `fireMode: 'auto' | 'single'`, `fireRate`(shotsPerSecond,
  실사용 시 `fireIntervalMs = 1000 / fireRate`로 환산), `magazineSize`, `reloadTime`(ms), `range`
- RIFLE: `fireMode: 'auto'`, 높은 `fireRate`
- PISTOL: `fireMode: 'single'`, 낮은 `fireRate`, `range` 더 김

## Phase 2-A. 무기 입력 raw store

- `features/weapon/stores/useWeaponInputStore.ts` (신규, zustand)
  - 레벨(지속) 상태: `triggerHeld`, `aimHeld`
  - 엣지 이벤트는 시퀀스 카운터로: `triggerPressSeq`, `reloadPressSeq`,
    `switchWeaponRequestSeq` + `switchWeaponRequestId`
  - boolean만으로는 리스너 이벤트와 프레임 소비 타이밍이 어긋나면 클릭이 유실될 수 있어
    seq 카운터로 보정 (PISTOL 단발 발사에 특히 중요)
  - `switchWeaponRequestId`는 소비 여부와 무관하게 마지막 요청값을 그대로 보관해도 무방
    (seq가 증가한 경우에만 새 요청으로 소비하므로 stale id가 남아있어도 무해)
- `core/systems/updateWeaponInputSystem.ts` (신규)
  - store의 `triggerHeld`/`aimHeld`를 `WeaponRef`로 그대로 복사
    (이 시점에 `WeaponRef.isAiming = aimHeld`로 우선 반영 — Phase 4-1에서 override 여부 결정)
  - store seq와 `WeaponRef.lastConsumedXxxSeq` 비교해 각 `PressedThisFrame` 플래그 세팅

## Phase 3. 입력 리스너

`features/weapon/hooks/useWeaponInputListener.ts` (신규)
- `mousedown`/`mouseup`(좌/우클릭), `keydown`(R, 1, 2) → `useWeaponInputStore` 갱신
- 가드: `document.pointerLockElement` 확인 AND UI 포커스 없음(오버레이/입력창 비활성)
- 입력 버퍼 초기화 트리거: 가드 실패 진입 순간, 씬 언마운트, `window blur`,
  `document.visibilitychange`(hidden)
- `WeaponGameplayTick` 내부에서 마운트

## Phase 4. 히트스캔 판정 + 발사/재장전/무기변경

### 4-1. WeaponGameplayTick 실행 순서와 priority

- `useFrame` priority는 `WorldTick`(`-3`)보다 **큰** 값(예: `-2` 또는 `-1`)으로 설정한다.
  R3F의 `useFrame`은 낮은 priority가 먼저 실행되므로, 더 큰 값을 주면 `WorldTick`의 카메라
  업데이트 이후에 실행됨이 보장된다.
- 내부 실행 순서:
  1. `updateWeaponInputSystem` — `aimHeld` 반영 및 `WeaponRef.isAiming = aimHeld`로 우선 세팅
  2. `updateWeaponSwitchSystem` (신규) — 필요 시 `isAiming=false`로 override(정책이 input보다
     우선), 재장전 취소, `fireCooldownUntil` 리셋, 같은 프레임 `reloadPressedThisFrame`을
     강제 `false` 처리
  3. `updateReloadSystem` — 재장전 시작 시 `isAiming=false`로 override
  4. `updateHitscanFireSystem`
  5. `processHitscanFeedback`
  6. `clearWeaponFrameInputSystem` — 이번 프레임 처리된 `*PressedThisFrame`/
     `switchWeaponRequested`를 리셋
  7. `syncWeaponHudSystem` — `WeaponRef`의 지속 상태만 HUD store로 미러링
     (frame flag는 참조하지 않으므로 `clear` 이후 실행해도 무방)

### 4-2. updateWeaponSwitchSystem.ts (신규)

- `switchWeaponRequested`가 있으면 `currentWeaponId` 변경
- 재장전 중이었다면 `isReloading=false`로 취소(탄약은 무기별로 분리 저장되어 있어 자연히 보존)
- `isAiming=false`로 강제 해제
- `fireCooldownUntil = performance.now()`로 리셋(무기 변경 즉시 발사 가능)
- 같은 프레임 `reloadPressedThisFrame`을 강제 `false`로 지움(R+1/2 동시 입력 정책)

### 4-3. 동시 입력 정책 (테스트 명세용)

- **R+좌클릭** → 재장전 우선, 재장전 시작 프레임엔 발사 불가, 탄창 가득 시 재장전 입력 무시
- **1/2+좌클릭** → 무기 전환 후 새 무기로 즉시 발사(쿨다운 리셋 덕분)
- **R+1/2** → 무기 전환만 처리, 재장전은 4-2의 clear 정책에 의해 무시됨
- **R+1/2+좌클릭(삼중)** → `updateWeaponSwitchSystem`의 reload flag clear 정책(4-2)에 의해
  `reloadPressedThisFrame`이 강제로 `false` 처리되고, 그 결과로 무기 전환 후 새 무기로
  즉시 발사된다. (이 조합은 4-2에 이미 포함된 로직으로 커버되며, 별도의 추가 분기는 필요 없다)

### 4-4. 탄창 0 처리

자동 재장전 없음. 발사 입력은 무시하고 `emptyClickUntil` 갱신(HUD 경고 트리거). 재장전은
`R` 입력으로만 시작.

### 4-5. 레이캐스트 (updateHitscanFireSystem)

- `rapierWorld.castRay` 사용, 실제 `@react-three/rapier`/Rapier API 시그니처는 구현 착수 시
  재확인
- 가능하면 `excludeRigidBody`(로컬 플레이어)와 `collisionGroups` 필터를 함께 사용, sensor
  제외가 API로 불가능하면 hit 후 `collider.isSensor()`로 사후 필터링
- `range`까지, 가장 가까운 hit 1개만 처리

### 4-6. TARGET_DUMMY 콜리전 그룹 (신규)

`global/constants.ts`의 `COLLISION_GROUPS`에 추가:

```ts
TARGET_DUMMY: (0x0100 << 16) | 0xffff  // 다음 빈 membership 비트
```

ray filter 마스크에 `0x0100` 포함.

### 4-7. targetKind/targetId 획득

- **TARGET_DUMMY**: `core/traits/TargetDummyRef.ts`(신규) trait에 `id`, `colliderHandle`,
  `flashUntil`, `lastHitAt` 저장. 더미 스폰 시 collider handle을 기록하고, 레이캐스트 hit의
  collider handle과 koota query로 매칭
- **REMOTE_PLAYER**: 레이캐스트 대상 그룹에는 포함하므로 ray는 거기서 멈춘다(막힘).
  다만 `remotePlayerRegistry.ts`에 collider handle → peerId 매핑이 없으므로 이번 스코프에서는
  `HitscanHit` 이벤트를 스폰하지 않는다. 결과: **"ray는 막히지만 이벤트/히트마커/데미지는
  없음" (관통이 아님)**

### 4-8. 기타 판정 규칙

- GROUND/OBSTACLE 명중: 이벤트 없이 로컬 임팩트 파티클만
- `weaponFire`는 hit 여부와 무관하게, `magazineAmmo`가 실제로 차감된 모든 발사 성공 시에만
  emit(빈 탄창 클릭이나 재장전 중 무시된 입력에는 emit 안 함)
- `processHitscanFeedback.ts`: `targetKind === 'targetDummy'`면 `TargetDummyRef.flashUntil`
  갱신 + impact particle 스폰
- 로컬/원격 발사 이펙트 경로 분리: 로컬은 발사 성공 시 즉시 로컬 FX 전용 큐/스토어에 등록,
  원격은 `weaponFire` 수신 시에만 `pendingWeaponFires`에 적재(6-A)

## Phase 4-A. 구형 표면 배치 규약

- 배치는 방향 벡터 + 표면 반경 + 높이 오프셋으로 정의
- 오브젝트 `up`은 행성 중심→바깥 방향으로 정렬
- collider도 동일 transform 사용

## Phase 5. 카메라 숄더뷰(ADS)

- ADS 소스 오브 트루스: `WeaponRef.isAiming`
- `camera/constants.ts`의 `cameraSettings`에 `aimDistance`, `aimYOffset`, `aimFov` 추가
- `core/systems/updateBasicCameraPosition.ts`에서 `isAiming` 여부에 따라 기존 값 ↔ aim 값
  lerp 전환(기존 `dashDistanceOffset` 블렌딩 방식 재사용)
- FOV 보간 시 매 프레임 `camera.fov` 변경 후 반드시 `camera.updateProjectionMatrix()` 호출
  (Three.js 필수 스텝)
- 조준 시각 피드백은 카메라 전환 + 크로스헤어 상태 변화로만 표현

## Phase 6. 네트워크 동기화

### 6-1. weaponFire 스키마

```ts
{
  type: 'weaponFire';
  senderId?: string;  // NetworkMessage 공통 top-level 필드 (data 내부 아님)
  data: {
    shotId: string;        // `${localPlayerId}:${WeaponRef.shotSequence}`
    weaponId: WeaponId;
    origin: { x: number; y: number; z: number };
    direction: { x: number; y: number; z: number };
    firedAt: number;       // Date.now(), 디버깅/로그 전용. lifetime 계산 기준으로 사용 안 함
  }
}
```

### 6-2. 원격 트레이서/머즐플래시 수명

수신 시각 기준으로 로컬에서 새로 타이머 시작(`firedAt`을 네트워크 지연 보정 등에 신뢰하지 않음).

### 6-3. 구현 포인트

- `useNetworkStore.syncWeaponFire`, `useServerNetwork.ts`에 emit/handle 추가
- handleMessage에서 기존 자기 발신 무시 패턴 재사용:
  `if (!message?.senderId || message.senderId === mine) return;`
  (이미 `useServerNetwork.ts:89` 부근에 존재 — 신규 로직 발명 불필요)
  걸러진 뒤에만 `pendingWeaponFires`(원격 큐)에 적재

### 6-4. 백엔드

`backend/.../dedicated/DedicatedSocketHandler.java`
- `isSupportedMessage()`에 `'weaponFire'` 추가
- `sanitize()`는 message top-level `senderId`를 서버 인증 id로 override

## Phase 6-A. 원격 트레이서/머즐플래시

- `pendingWeaponFires` 큐(원격 전용), `RemoteWeaponFireRenderer`가 drain
- tracer 수명 80~140ms, muzzle flash 50ms, 수신 시각 기준 타이머

## Phase 6-B. NetworkTick/NetworkEventDrainer 재사용 여부

현재 설계상 **행성별 룸 분리를 전제로** `NetworkTick`/`NetworkEventDrainer`를 공용으로
재사용한다.
- `NetworkTick`의 snowball sync는 `world.query(SnowballRef)`가 있을 때만 동작하므로 Ember
  (SnowballRenderer 없음)에서는 자연히 no-op
- `NetworkEventDrainer`의 remote snowball drain도 세션이 행성별로 분리되어 있다면 Ember
  세션에는 해당 메시지가 도달하지 않음

이 전제(`DedicatedSessionRegistry` 등이 행성마다 별도 세션/룸을 생성하는지)는 **구현 착수 시
반드시 확인**하고, 만약 세션이 행성과 무관하게 공유되는 구조라면 `NetworkEventDrainer`(및
필요 시 `NetworkTick`)에 현재 씬 타입 기반 scene guard를 추가해 Ember에서 remote snowball
관련 처리를 건너뛰도록 한다.

## Phase 7. UI

### 7-1. 실제 마운트 구조 (코드 확인됨)

`App.tsx`가 무조건 `<DebugHudManager />`를 마운트하고, `DebugHudManager`는 `document.body`에
portal로 `PositionDisplay` + `SnowHud`를 씬 구분 없이 항상 표시한다. `Hud.tsx`는
`UiTestScene` 전용이고 실제 게임 경로에서는 쓰이지 않는다.

### 7-2. DebugHudManager 확장

- 현재 씬 타입을 구독
- `EMBER_PLANET` → `WeaponHud` + `Crosshair`
- `PLANET`/`GAME`(Snow) → 기존 `SnowHud`
- `ENTRY`, `PLANET_SELECT` 등 비-게임플레이 씬 → gameplay HUD 미표시
- **PositionDisplay 정책 확정**: gameplay 좌표 표시로 취급해 씬 조건에 포함
  - 비-게임플레이 씬: `PositionDisplay` 미표시
  - Snow Planet: `PositionDisplay` + `SnowHud`
  - Ember Planet: `PositionDisplay` + `WeaponHud` + `Crosshair`
  - 향후 실제 FPS/디버그 오버레이가 추가되면 그것만 씬 무관 상시 표시로 별도 취급

### 7-3~7-6.

- `features/weapon/systems/syncWeaponHudSystem.ts`(신규): `WeaponRef`의 지속 상태만
  `useWeaponHudStore`로 미러링
- `features/ui/components/WeaponHud.tsx`(신규): 무기명 / "24 / INF" / 재장전 진행 바 /
  탄창 0 시 경고색 펄스(`emptyClickUntil` 기준)
- `features/ui/components/Crosshair.tsx`(신규): 기본 ↔ ADS 두 비주얼
- `features/ui/styles/weapon-hud.css`(신규)

## Phase 8. 검증

### 8-1. 싱글 클라이언트

- Ember 진입 시 Snow 렌더러가 아닌 Ember 프리뷰/월드 사용
- Ember 진입 시 `SnowHud`가 사라지고 `WeaponHud`/`Crosshair`만 보임
- RIFLE 홀드 연사 / PISTOL 클릭당 1발
- 탄창 0 → 발사 무시 + `emptyClickUntil` 펄스, 자동 재장전 없음
- 동시 입력 4종 시나리오(R+좌클릭, 1/2+좌클릭, R+1/2, 삼중) 모두 Phase 4-3대로 동작
- 재장전 중 무기 변경 → 취소, 탄약 무기별 개별 유지
- ADS 전환/해제(재장전·무기변경·포인터락 해제 시 자동 해제) + `updateProjectionMatrix` 반영
- 타깃 더미 피격 시 플래시/파티클
- 원격 플레이어를 향해 발사 시: ray가 막히는 것(뒤 오브젝트에 안 맞음)과 히트마커/이벤트가
  발생하지 않는 것을 함께 확인(관통 아님)
- Snow Planet 회귀: 이동/카메라/눈덩이 성장/충돌/히트/SnowHud 모두 정상

### 8-2. 멀티 클라이언트

- `weaponFire` 브로드캐스트, 트레이서/머즐플래시가 수신 시각 기준 수명대로 표시
- 로컬 발사자 화면에 자기 발신 echo로 인한 중복 FX 없음
- backend: `weaponFire` 화이트리스트/`senderId` override 테스트

### 8-3. Definition of Done

- [ ] Ember 프리뷰가 Snow renderer로 폴백되지 않음
- [ ] Ember Planet 잠금 해제 후 진입 가능
- [ ] Ember 진입 시 `SnowHud` 대신 `WeaponHud`/`Crosshair` 표시
- [ ] Snow Planet에서 이동/카메라/눈덩이 성장/충돌/히트/`SnowHud` 모두 정상
- [ ] 발사/재장전/무기변경/ADS/HUD 싱글 정상(4가지 동시입력 조합 포함)
- [ ] 멀티에서 발사 시각 효과만 동기화, 자기 echo 중복 없음
- [ ] 원격 플레이어: ray 차단되지만 히트마커/데미지 없음(관통 아님)
- [ ] 자기 자신 오발사 없음
- [ ] Ember 세션에 snowball 관련 메시지가 유입되지 않음(6-B 세션 분리 전제 확인)
- [ ] `npm run build` 통과
- [ ] backend `gradlew test` 통과 (weaponFire 화이트리스트/sanitize 테스트 포함)

## 이번 계획에 포함하지 않은 것 (명시적으로 후속으로 미룸)

- HP/데미지 반영 및 HitscanHit 네트워크 동기화
- 서버 측 사격/명중 검증
- 무기 픽업/드랍, 3종 이상 확장
- 탄도(중력/낙하)나 관통
- 킬로그/랭킹/스코어보드
- Ember 전용 프리뷰 렌더러 제작(현재는 기존 locked placeholder 재사용)

## 구현 착수 시 재확인할 순수 기술 사항 (제품 스코프 결정은 모두 확정됨)

1. Rapier `castRay` 필터 인자의 정확한 시그니처(버전에 따라 다를 수 있음)
2. 기존 행성 표면 collider 구성 방식(`SnowyPlanetRenderer`/`IcePlateRenderer`) —
   `EmberPlanetWorldRenderer`가 따라야 할 패턴
3. 세션이 실제로 행성/룸 단위로 분리되는지(`DedicatedSessionRegistry` 등) —
   미분리 시 Phase 6-B의 scene guard 추가 필요
