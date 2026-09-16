# Ember Planet 히트스캔 구현 — 상태 정리/피드백 보완 플랜 (v5, 최종)

커밋 예정 메시지: `fix: harden Ember weapon state cleanup and feedback`

이 문서는 `docs/ember-planet-hitscan-shooting-plan.md`(v7)에 따라 구현된 Ember Planet
히트스캔 슈팅 루프의 코드 리뷰 과정에서 발견된 상태 관리 결함과 기능 누락을 보완하기 위한
후속 플랜이다. 원본 v7 계획의 제품 스코프는 변경하지 않는다.

## 검증된 문제 4건 + 추가 보완 4건 (우선순위별)

- **P0-1**: ADS가 재장전/무기변경 중 완전히 해제되지 않고 다음 프레임에 복귀함
- **P0-2**: weapon input seq가 `reset()`에서 초기화되지 않아 씬 재진입 시 stale switch가 소비됨
- **P1-1**: 네트워크 상태 clear 시 `pendingWeaponFires` / `useWeaponFxStore`가 정리되지 않음
- **P1-2**: `pendingWeaponFires`가 소비자(`WeaponFireFxRenderer`) 언마운트 중에도 무제한 적재될 수 있음
- **P2**: GROUND/OBSTACLE 명중 시 로컬 임팩트 피드백이 없음 (v7 스코프 대비 기능 누락)
- **P3-1**: weapon input/HUD/FX 상태가 Ember 이탈 시 초기값으로 리셋되지 않음
- **P3-2**: `RemoteWeaponFireRenderer`가 로컬 FX도 같이 렌더하므로 이름이 실제 역할과 어긋남

## P0-1. ADS 해제를 "상태 정책"으로 재구현

store reset이 아니라, 전환을 소유한 시스템이 매 프레임 강제하는 방식으로 구현한다.

### 문제

`WeaponGameplayTick` 실행 순서는 `updateWeaponInputSystem` → `updateWeaponSwitchSystem` →
`updateReloadSystem` → ... 이다. `updateWeaponInputSystem`이 매 프레임
`weapon.isAiming = input.aimHeld`로 무조건 덮어쓰는데, `updateReloadSystem`은 "재장전을
새로 시작하는 프레임"에만 `isAiming=false`를 설정하고 이후 `isReloading===true`인
프레임들은 조기 return하며 `isAiming`을 건드리지 않는다. 다음 프레임에
`updateWeaponInputSystem`이 다시 `isAiming=true`로 덮어쓴다. `updateWeaponSwitchSystem`도
전환 "그 순간"에만 `isAiming=false`를 설정하고 지속되는 가드가 없어, 우클릭을 쥔 채로
무기를 바꾸면 바로 다음 프레임에 ADS가 복귀한다.

### 수정

1. `features/weapon/systems/updateReloadSystem.ts`
   - "재장전 시작 프레임"에만 `isAiming=false`를 주던 것을, `isReloading`이 true인
     "모든 프레임"에 계속 `isAiming=false`를 강제하도록 변경:
     ```ts
     if (weapon.isReloading) weapon.isAiming = false;
     ```
     (함수 상단, 다른 조기 return들보다 먼저 실행되도록 배치)
   - `updateWeaponInputSystem`(먼저 실행, `isAiming=aimHeld`) → `updateReloadSystem`(나중에
     실행, `isReloading`이면 다시 false로 덮음) 순서상 매 프레임 최종값이 항상 false로
     고정된다. 재장전이 끝나는 프레임에 자연스럽게 해제된다.

2. `features/weapon/systems/updateWeaponSwitchSystem.ts`
   - 전환 시점에 물리적 입력 상태 자체를 끊어서 다음 프레임 복귀를 막는다:
     ```ts
     import { useWeaponInputStore } from "@/features/weapon/stores/useWeaponInputStore";
     // ...
     weapon.isAiming = false;
     useWeaponInputStore.getState().setAimHeld(false);
     ```
   - 우클릭을 물리적으로 "떼고 다시 눌러야" ADS가 재개된다 — 무기 변경 시 조준 해제
     의도에 가장 부합한다.

## P0-2. weapon input store의 stale seq 방지

`features/weapon/stores/useWeaponInputStore.ts`

`reset()`에서 `triggerHeld`/`aimHeld`뿐 아니라 seq/요청값도 함께 초기화한다:

```ts
reset: () => set({
  triggerHeld: false,
  aimHeld: false,
  triggerPressSeq: 0,
  reloadPressSeq: 0,
  switchWeaponRequestSeq: 0,
  switchWeaponRequestId: "RIFLE",
})
```

호출자는 두 곳이다:
- (a) `useWeaponInputListener.ts`의 기존 호출(포인터락 해제/blur/visibilitychange)
- (b) P3-1에서 추가하는 `WeaponGameplayTick` unmount cleanup(씬 이탈)

두 경우 모두 `WeaponRef.currentWeaponId`는 안 바뀌므로 무기 선택 상태 소실은 없다.
unmount cleanup 시 store seq가 0으로 내려가도, 그 시점에 `WeaponRef` 엔티티(및
`lastConsumed*Seq`)도 `PlayerRenderer` 언마운트와 함께 destroy되므로 불일치 여지가 없다.

## P1-1 / P1-2. 네트워크 상태 clear 시 weapon FX 정리 + 무제한 적재 방지

### 역할 분리 원칙

- `useWeaponFxStore.clear()`는 store 자신의 상태(`fires`/`impacts`)만 비운다.
  `pendingWeaponFires`는 이 store가 소유한 상태가 아니므로 여기서 직접 건드리지 않는다.
- `clearRemoteNetworkState.ts`가 `pendingWeaponFires.length = 0`과
  `useWeaponFxStore.getState().clear()` 호출을 각각 책임진다 — 두 상태의 소유권을
  명확히 분리해서 "누가 무엇을 지우는지"가 파일만 봐도 드러나게 한다.

### 구현

1. `features/weapon/stores/useWeaponFxStore.ts`
   - `clear()` 액션 추가: `set({ fires: [], impacts: [] })`
     (`pendingWeaponFires`는 이 함수에서 절대 참조하지 않는다)

2. `features/network/networkEventQueue.ts`
   - `pendingWeaponFires` 배열은 그대로 두되, push 로직을 캡슐화한 헬퍼로 상한을 강제한다:
     ```ts
     const MAX_PENDING_WEAPON_FIRES = 200;
     export const pendingWeaponFires: WeaponFirePayload[] = [];
     export const queueWeaponFire = (payload: WeaponFirePayload) => {
       pendingWeaponFires.push(payload);
       if (pendingWeaponFires.length > MAX_PENDING_WEAPON_FIRES) {
         pendingWeaponFires.splice(0, pendingWeaponFires.length - MAX_PENDING_WEAPON_FIRES);
       }
     };
     ```
   - `features/network/hooks/useServerNetwork.ts`의 기존 인라인
     `const queueWeaponFire = (payload) => pendingWeaponFires.push(payload);` 로컬 정의를
     제거하고, `networkEventQueue.ts`에서 export한 `queueWeaponFire`를 import해서 사용하도록
     교체한다.

3. `features/network/clearRemoteNetworkState.ts`
   - import 추가: `pendingWeaponFires`(`networkEventQueue`), `useWeaponFxStore`
   - 함수 마지막에 추가:
     ```ts
     pendingWeaponFires.length = 0;
     useWeaponFxStore.getState().clear();
     ```
   - weapon 입력/HUD reset은 여기에 넣지 않는다 (P3-1이 전담).

## P2. GROUND/OBSTACLE 명중 시 최소 임팩트 피드백

파티클 시스템 없이 가볍게 구현한다.

1. `features/weapon/stores/useWeaponFxStore.ts`
   - `impacts` 배열 추가:
     ```ts
     export interface WeaponImpactFx {
       id: string;
       position: { x: number; y: number; z: number };
       receivedAt: number;
     }
     ```
     - state에 `impacts: WeaponImpactFx[]` 추가
     - `addImpact` 액션에서 id 생성 시 안전한 fallback을 포함한다:
       ```ts
       const id =
         globalThis.crypto?.randomUUID?.() ??
         `${Date.now()}:${Math.random()}`;
       ```
       (`crypto.randomUUID?.()`만 쓰면 `crypto` 전역 자체가 없는 런타임에서
       `ReferenceError`가 날 수 있으므로, `globalThis.crypto?.` 형태로 옵셔널 체이닝을
       한 단계 더 앞에 둔다)
     - `drainExpired`에서 `impacts`도 함께 오래된 것을 제거한다 (짧은 수명, 예 120ms)

2. `features/weapon/systems/updateHitscanFireSystem.ts`
   - target dummy가 아닌 hit(hit는 있으나 `targetId`가 null)에 대해서도:
     ```ts
     useWeaponFxStore.getState().addImpact({ x: _hitPosition.x, y: _hitPosition.y, z: _hitPosition.z });
     ```
   - 로컬 전용, 네트워크 전송 없음 (v7 Phase 4-8 그대로).

3. 렌더링: `WeaponFireFxRenderer`(P3-2에서 rename)에 impacts 렌더 블록을 추가한다.
   - 짧게 반짝이는 sphere/ring 하나 정도로 최소 구현
   - age 기반 opacity fade, tracer와 같은 `useFrame` 루프에서 함께 drain

## P3-1. WeaponGameplayTick unmount cleanup에서 input/HUD/FX 일괄 정리

1. `features/weapon/stores/useWeaponHudStore.ts`
   - `reset()` 액션 추가: 생성 시점 기본값(RIFLE, 24/INF 등)으로 되돌리는 `set(...)`

2. `features/weapon/lifecycles/WeaponGameplayTick.tsx`
   - 컴포넌트 unmount 시(`useEffect` cleanup) 아래를 순서대로 호출한다:
     ```ts
     useWeaponInputStore.getState().reset();
     useWeaponHudStore.getState().reset();
     useWeaponFxStore.getState().clear();
     ```
   - "Ember를 나가는 모든 경로"(방 나가기, 행성 이동, 연결 끊김)에서 공통으로 처리되어
     `clearRemoteNetworkState` 쪽에 HUD/입력 로직을 섞지 않고도 커버리지가 확보된다.
   - `useWeaponInputListener()` 자체의 cleanup(포인터락/blur 등)과는 별개의 타이밍이므로
     두 `reset` 호출이 중복돼도 무해하다(멱등).

## P3-2. RemoteWeaponFireRenderer → WeaponFireFxRenderer로 이름 정리

- 파일 rename: `features/weapon/RemoteWeaponFireRenderer.tsx` → `WeaponFireFxRenderer.tsx`
- default export 이름도 동일하게 변경
- import하는 곳(`EmberPlanetScene.tsx`) 갱신
- 기능 변화 없음, P2의 impact 렌더링을 이 컴포넌트에 추가하면서 같은 커밋에서 함께 처리한다.

## 적용 순서

1. P0-1 (ADS 상태 정책) — `updateReloadSystem`/`updateWeaponSwitchSystem`
2. P0-2 (input seq reset) — `useWeaponInputStore.ts`
3. P3-1 (WeaponGameplayTick cleanup) — `useWeaponHudStore.ts` + `WeaponGameplayTick.tsx`
4. P1-1/P1-2 (FX 큐 정리 + 상한, 소유권 분리) — `useWeaponFxStore.ts`,
   `networkEventQueue.ts`, `useServerNetwork.ts`, `clearRemoteNetworkState.ts`
5. P2 + P3-2 (임팩트 피드백 + 렌더러 rename) — 같은 파일들을 건드리므로 함께 처리

## 검증 항목

- **P0-1**: R로 재장전 시작 → 재장전 중 우클릭 계속 유지 → 크로스헤어/카메라가 재장전 끝날
  때까지 일반 상태로 유지(깜빡이지 않음) 확인. 우클릭 쥔 채 1/2로 무기 전환 → 전환 직후 ADS
  해제, 우클릭을 떼었다 다시 눌러야 재개되는지 확인(의도된 정책)
- **P0-2 / P3-1**: Ember 진입 → 2번으로 PISTOL 전환 → Ember 나갔다 재진입 → 시작 무기가
  RIFLE, HUD 탄약/무기명도 초기값으로 뜨는지 확인
- **P1-1/P1-2**: 멀티에서 방 나갔다 재접속 시 과거 tracer 잔류 없는지 확인. 콘솔에서
  `pendingWeaponFires.length` 로그로 상한(200)이 걸리는지 확인(재현 어려우면 임계값 낮춰서
  임시 테스트)
- **P2**: 지면/엄폐물 사격 시 짧은 임팩트 표시 확인. `addImpact`의 id가
  `globalThis.crypto`가 없는 환경에서도(수동으로 `crypto`를 `undefined`로 만들어 테스트)
  fallback으로 정상 동작하는지 확인
- **P3-2**: 빌드 통과 확인(단순 rename, 런타임 차이 없음)
- 전체: `npm run build`. backend 변경 없음.

## 스코프 외로 유지

- HP/데미지, 서버 권위 판정, 원격 플레이어 히트마커는 계속 제외
- 세션이 행성별로 실제 분리되는지에 대한 근본 조사는 별도 후속 과제로 유지

## 커밋 관련 안내

- rename(P3-2)이 포함되어 `git status`에 rename 또는 delete+add로 잡힐 수 있다.
- 구현 완료 후 `git status --short` / `git diff` 기준으로 정확한 pathspec 커밋 원라인을
  다시 잡아서 안내한다 (이번에는 파일 목록을 미리 확정하지 않는다).
