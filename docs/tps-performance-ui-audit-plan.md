# TPS 행성 성능·버그·커서/UI 조사 및 개선 계획
> 최신 상태 (2026-10-26): 계획한 코드 구현과 로컬 자동 검증을 완료했다. 실제 WebGL2 서버 승인 리스폰 100회, WebGPU 3회, 선택창 복귀·재입장, 2인·다른 행성·별도 방 전환을 검증했다. Snow 최초 준비 60초 초과는 재현했고 재시도 복구까지 확인했으며, 지연 개선 완료로 판정하지 않는다. [통합 결과와 직접 확인할 항목](performance/tps-gameplay-audit-results.md)을 최신 기준으로 사용한다. 아래 초기 조사와 체크포인트의 대기 표시는 당시 이력이다.

- 작성일: 2026-10-25 (Asia/Seoul)
- 대상: TPS 행성 `EMBER_PLANET`, 공통 플레이어·네트워크·UI 경로
- 요청: 리스폰 지연, 신규 멀티플레이 입장 렉, GPU 사용률 하락을 동반한 스터터링, 리스폰 후 설정창 표시, 기타 버그와 커서/UI 충돌 조사
- 작업 범위: 소스 읽기, 기존 테스트 실행, 설치된 Rapier 최소 실험, 이 문서 작성. 게임 코드 수정 없음.
- 아래 개선안은 실행 전 계획이다. 수정·브라우저 재현·실서비스 부하 측정을 완료했다는 뜻이 아니다.

## 1. 판정 기준과 조사 한계

| 표기 | 의미 |
|---|---|
| 확인 | 해당 코드 구조·누락·최소 실험 결과를 직접 확인 |
| 유력 | 증상과 연결되는 경로가 있지만 실제 게임에서 인과·비용 측정 필요 |
| 조건부 | 특정 이벤트 순서·설정·세션 구성에서 발생 가능; 재현 필요 |

GPU 사용률 하락만으로 CPU 병목을 확정하지 않는다. 메인 스레드 지연, GC, 셰이더/파이프라인 준비, 드라이버 대기, 프레임 제한을 프레임 타임라인으로 구분한다. 서버 지연은 원격 이동·판정 지연을 설명하지만, 로컬 렌더링 정지까지 자동으로 설명하지 않는다.

이번 조사는 아래에 명시한 경로 중심의 정적 검토다. 전체 프로젝트의 모든 버그가 발견됐다고 보장할 수 없다. 실제 브라우저의 리스폰·2인 입장 이벤트 캡처와 서버 로그는 아직 확보하지 않았다.

## 2. 우선순위 요약

| 순서 | 항목 | 이유 |
|---|---|---|
| P0 | U01~U03: 리스폰·설정 메뉴·잠금 해제 상태 충돌 | 사용자 관찰 증상과 직접 연결 |
| P0 | B01: 예측 피해가 서버 사망으로 연결 | 게임 결과 자체가 잘못 확정될 위험 |
| P1 | P01~P03: 재생성·셰이더 준비·컨트롤러 누수 | 리스폰/신규 입장 공통 후보 및 실험 확인된 누수 |
| P1 | U04~U09: 커서 복귀·입력 소유권·포커스 | 조작 불능·메뉴 뒤 이동·UI 입력 충돌 |
| P1 | P04~P07: 후방 렌더·적 처리·공통 잠금 | 스터터링 및 멀티플레이 확장 비용 |
| P2 | 나머지 상태 정리·렌더 가시성·준비 실패 경로 | 조건부 버그와 부하 증폭 요인 |

## 3. 성능 병목 및 기존 조사 항목

### P01. 리스폰 시 로컬 플레이어 전체 재생성 — 확인 / 영향 유력

- 근거: [useLocalPlayerSpawn.ts](../frontend/src/features/spawn/hooks/useLocalPlayerSpawn.ts), [EmberPlanetScene.tsx](../frontend/src/scenes/EmberPlanetScene.tsx), [PlayerRenderer.tsx](../frontend/src/features/player/PlayerRenderer.tsx).
- 요청 시 위치를 `null`로 만들고 새 좌표를 설정한다. 플레이어 컴포넌트가 제거·생성되며 바디, 콜라이더, 컨트롤러, ECS, 모델·재질, 등장 준비, 카메라·무기 초기화가 반복된다.
- 영향: 리스폰 프레임에 CPU 초기화와 렌더 자원 준비가 집중될 수 있다. 월드 전체를 매 리스폰 재생성한다고 확인한 것은 아니다.
- 확인: 승인 수신 → 이전 플레이어 제거 → 새 위치 결정 → React commit → 컨트롤러 준비 → 첫 표시까지 구간별 시간 측정.
- 개선 계획: 재생성이 꼭 필요한 상태를 먼저 분리한다. 측정 결과에 따라 바디/모델 유지 또는 재생성 비용 분산을 선택하며, 위치만 바꾸는 방식으로 성급히 전환하지 않는다.

### P02. 로컬·원격 플레이어의 새 셰이더 그래프와 등장 효과 — 확인 / 영향 유력

- 근거: [ProceduralPlayerModel.tsx](../frontend/src/features/player/components/ProceduralPlayerModel.tsx), [RemotePlayerRenderer.tsx](../frontend/src/features/player/RemotePlayerRenderer.tsx), [injectDissolveShader.ts](../frontend/src/features/graphic/modifiers/injectDissolveShader.ts).
- `sharedShaders=false`가 기본이며 플레이어는 몸·눈·하이라이트 그래프를 인스턴스마다 생성한다. dissolve 주입은 재질을 갱신한다. 적은 공유 모드를 사용한다.
- 영향: 리스폰과 신규 원격 플레이어 입장 시 셰이더 빌드·파이프라인 준비 집중 후보.
- 확인: 첫 입장/재입장/동일 색상/다른 색상/반복 리스폰의 그래프 생성, 컴파일, 파이프라인 수와 시간을 비교한다.
- 개선 계획: 구조 공유와 인스턴스별 무적·등장 uniform을 분리할 수 있는지 검토한다. 무적 uniform까지 그대로 공유해 전원이 함께 깜빡이는 회귀를 피한다.

### P03. 캐릭터 컨트롤러 해제 누락 — 확인 / 최소 실험 재현

- 근거: [CharacterRef.ts](../frontend/src/core/traits/CharacterRef.ts), [PlayerRenderer.tsx](../frontend/src/features/player/PlayerRenderer.tsx).
- 생성은 `world.createCharacterController()`이며 정리에 대응하는 `removeCharacterController()`가 없다.
- 설치된 Rapier에서 바디 생성·컨트롤러 생성·바디 제거를 20회 반복: 바디 0, 콜라이더 0, 컨트롤러 20개 잔존.
- 영향: 동일 물리 월드에서 반복 리스폰할 때 컨트롤러/WASM 관련 자원이 누적된다. 컨트롤러가 남았다는 사실만으로 매 프레임 시뮬레이션 비용 증가까지 입증된 것은 아니다.
- 개선 계획: 컨트롤러의 단일 소유자와 정상 정리·부분 초기화 실패 시 정리 규칙을 정한다.
- 완료 기준: 100회 리스폰 후 컨트롤러 수가 생존 플레이어 수 수준으로 복귀하고 WASM 메모리 추세를 확인한다.

### P04. 후방 화면의 50ms 주기 전체 씬 순회와 추가 렌더 — 확인 / 영향 유력

- 근거: [RearViewPass.ts](../frontend/src/features/camera/rearView/RearViewPass.ts), [rearViewCamera.ts](../frontend/src/features/camera/rearView/rearViewCamera.ts).
- 활성 시 약 20Hz로 씬 전체를 순회해 숨김·그림자·물 상태를 모으고 후방 씬을 렌더링한다. 갱신마다 임시 배열·객체·Map도 생성한다.
- 영향: 씬 규모에 비례하는 CPU 순회·드로 제출·임시 할당 및 GPU 추가 패스. 낮은 해상도만으로 CPU 비용은 해결되지 않는다.
- 확인: 동일 장소·적 수에서 후방 화면 켬/끔, 갱신 프레임/비갱신 프레임 p95·p99 비교.
- 개선 계획: 측정 후 대상 레지스트리, 상태 변경 캐시, 갱신 주기, 후방 전용 가시성 관리 순으로 검토한다.

### P05. 클라이언트 적 스냅샷 비교 O(N²) — 확인

- 근거: [processEnemyServerStateSystem.ts](../frontend/src/features/enemy/systems/processEnemyServerStateSystem.ts).
- `current.every(... pending.some(...))`가 적 ID 구성이 유지되는 평상시에도 실행된다.
- 확인: 적 25/50/100/200개에서 snapshot 수신 직후 비교 시간과 긴 프레임의 상관관계 측정.
- 개선 계획: ID 인덱스로 비교하되 기존 엔트리 참조를 유지해 적 전체 React 재렌더를 막는 현재 성질을 보존한다.

### P06. 서버 적 분리 이동 O(N²) — 확인

- 근거: [DedicatedRoomRuntime.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedRoomRuntime.java), `tickEnemyMovement`, 전체 `enemyPositions` 순회.
- 각 적이 전체 적에 대해 거리를 계산한 뒤 근접한 적만 분리 방향에 반영한다.
- 영향: 방의 적 수가 증가하면 틱 비용이 빠르게 증가할 수 있다. 플레이어별 타깃 처리도 추가된다.
- 확인: 적 수별 이동 틱 시간, room 잠금 대기, 실제 전송 간격 측정.
- 개선 계획: 공간 분할 후보 검색을 검토하고 기존 분리 힘·접촉 피해·공격 슬롯 결과의 동등성을 검증한다.

### P07. Socket 핸들러 공통 잠금 — 확인 / 입장 렉 영향 유력

- 근거: [DedicatedSocketHandler.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedSocketHandler.java), `enterSession`, `message`, `sendRoomState`, activity probe.
- 방별 틱은 병렬화되어도 초기 스냅샷 작성·전송 요청, 메시지 처리, 상태 전송에는 공통 핸들러 monitor가 남는다.
- 영향: 큰 초기 스냅샷 또는 느린 처리 하나가 다른 메시지와 다른 방의 전송을 지연시킬 가능성.
- 확인: 신규 입장 중 기존 이용자의 RTT·서버 틱·잠금 대기를 함께 측정한다. sendEvent 호출이 실제로 어떤 부분까지 동기 처리하는지는 별도 확인한다.
- 개선 계획: 잠금 밖 스냅샷 구성/직렬화와 방별 순서 보장을 검토한다. sequence 발급과 전송 순서를 깨지 않도록 한다.

### P08. 세션 등록부 잠금 안의 외부 저장소 작업 — 확인

- 근거: [DedicatedSessionRegistry.java](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedSessionRegistry.java).
- 입장·생성·퇴장이 동기 monitor 안에서 lease 확인·저장소 transaction을 수행하며 list도 같은 잠금을 쓴다.
- 영향: 외부 저장소가 느리면 세션 작업과 목록 조회가 대기한다. 기존 이용자의 로컬 프레임 정지 원인이라고 단독 확정하지 않는다.
- 확인: 기존 `Session entry timing` 로그의 lockWaitMs / verifyLeaseMs / storeMs / initialSyncMs.
- 개선 계획: 저장소 일관성과 소유권 검증을 보존하면서 임계 구역 축소 가능성을 검토한다.

### P09. TPS 오브젝트 콜라이더 스트리밍 부재 — 확인

- 근거: [GameCanvas.tsx](../frontend/src/scenes/GameCanvas.tsx), [PlanetObjectColliders.tsx](../frontend/src/features/planet/objects/rendering/PlanetObjectColliders.tsx), [PlanetBackground.tsx](../frontend/src/scenes/PlanetBackground.tsx).
- 눈 행성의 상주 Canvas에는 ObjectColliderStreaming이 있고 TPS 전용 Canvas에는 없다. 컨텍스트가 없으면 나무·바위 콜라이더를 직접 생성하는 fallback을 사용한다.
- 영향: 초기 입장 콜라이더 생성량과 상시 물리 쿼리 부하 후보. 렌더 컬링은 콜라이더 제거가 아니다.
- 개선 계획: 실제 콜라이더 수·생성 시간·쿼리 시간을 먼저 측정한다. 스트리밍 도입 시 TPS 장면 판정·리스폰 anchor·순간이동·장거리 총격 쿼리를 함께 설계한다.
- 주의: 기존 ObjectColliderStreaming은 gameplay 판정을 `PLANET`에 맞추고 있어 TPS에 래퍼만 추가해서는 안 된다.

### P10. 적의 거리별 애니메이션 LOD 미사용 — 확인

- 근거: [EnemyRenderer.tsx](../frontend/src/features/enemy/EnemyRenderer.tsx), [useProceduralPlayerAnimation.ts](../frontend/src/features/player/hooks/useProceduralPlayerAnimation.ts).
- 원격 플레이어와 달리 적은 visualLod를 전달하지 않는다. 화면 밖이라도 적별 frame callback, 보간, 물리 목표 설정, 모델·체력바 처리가 남는다.
- 개선 계획: 시뮬레이션과 시각 갱신을 구분해 거리/화면별 제한을 검토한다. 조준·히트박스 정확도에 필요한 갱신은 유지한다.

### P11. 카메라 이동 중 컬링 재계산과 인스턴스 버퍼 갱신 — 확인 / 영향 측정 필요

- 근거: [PlanetCullingRoot.tsx](../frontend/src/features/planet/culling/PlanetCullingRoot.tsx), [updateCullingSystem.ts](../frontend/src/core/systems/updateCullingSystem.ts).
- 컬링 생략 조건은 시간·거리뿐 아니라 카메라 행렬의 정확한 일치를 요구한다. 이동·회전 중에는 매 프레임 계산할 수 있다. 가시 인스턴스 목록이 변하면 행렬을 다시 쓰고 업로드한다.
- 개선 계획: 카메라 회전/정지 시 후보 수, 컬링 시간, buffer upload량을 비교한다. 기존 공간 인덱스를 무시하고 항상 전수 검색한다고 해석하지 않는다.

### P12. 의도된 사망 대기와 저FPS에서 늘어나는 등장 시간 — 확인

- 근거: [PlayerDeathOverlay.tsx](../frontend/src/features/player/death/components/PlayerDeathOverlay.tsx), [useDissolveEntry.ts](../frontend/src/features/graphic/hooks/useDissolveEntry.ts), 서버 `requestPlayerRespawn`.
- 기본 사망 버튼 활성화 약 1.9초, 서버 사망 후 최소 1초. 둘은 겹칠 수 있어 단순 합산하지 않는다.
- 등장 시간은 프레임마다 최대 1/30초만 누적하므로 지속 15FPS에서는 2.6초 연출이 약 5.2초가 될 수 있다.
- 개선 계획: 사용자 대기를 네트워크/물리 준비/연출로 분리해 측정하고, 저FPS에서도 연출의 실제 경과시간 정책을 명확히 한다.

## 4. 기타 게임플레이·생명주기 버그

### B01. 예측 피해 사망이 서버 사망 요청으로 연결 — 확인 / 잘못된 사망 재현 필요

- 근거: [processRemoteWeaponFireSystem.ts](../frontend/src/features/weapon/systems/processRemoteWeaponFireSystem.ts), [PlayerDeathNetworkBridge.tsx](../frontend/src/features/player/death/components/PlayerDeathNetworkBridge.tsx), 서버 `requestPlayerDeath`.
- 원격 총격의 클라이언트 raycast 예측 피해가 0HP를 만들면 triggerDeath → playerDeathRequest → 서버 남은 체력 제거로 이어진다.
- 위험: 위치 보간·지연·서버 판정 차이로 예측만 치명적이었어도 실제 사망으로 굳을 가능성.
- 계획: 예측 결과와 authoritative 사망 확정을 분리한다. 서버가 거절하는 총격, 무적, 낮은 HP, 지연 상황을 재현한다.

### B02. TPS 돌진·점멸 전역 상태의 리스폰 잔존 — 확인 / 플레이 재현 필요

- 근거: [movementBurst.ts](../frontend/src/features/player/movementBurst.ts), [updateTpsPlayerMovement.ts](../frontend/src/core/systems/updateTpsPlayerMovement.ts), PlayerRenderer 리스폰 초기화.
- 남은 거리와 방향이 모듈 전역 상태다. clearMovementBurst 호출 경로를 찾지 못했다. 사망 중에는 이동 루프가 멈춰 남은 거리가 소모되지 않는다. 부스트 이전 입력·연타 시간도 전역이다.
- 계획: 사망/리스폰/장면 전환/복구 시 초기화 규약을 정하고 돌진 중 사망 후 자동 이동 여부를 확인한다.

### B03. 메인 카메라 컬링 결과를 후방 카메라가 재사용 — 확인 / 시각 재현 필요

- 근거: EmberTerrainChunkMesh의 frustumCulling, updateCullingSystem의 object.visible, RearViewPass.
- 메인 카메라 밖 지형을 visible=false로 만든 뒤 후방 카메라에서도 같은 씬을 사용한다. 후방 기준 가시성을 복원하지 않는다.
- 계획: 뒤쪽 지형·수풀·풀 누락과 회전 시 팝인을 확인하고 카메라별 가시성 전략을 정한다.

### B04. 원격 플레이어 장면 필터 누락 / 변환 비교 필드 누락 — 확인 / 조건부

- 근거: [RemotePlayersRenderer.tsx](../frontend/src/features/player/RemotePlayersRenderer.tsx), [useRemotePlayerStore.ts](../frontend/src/features/player/stores/useRemotePlayerStore.ts).
- 목록은 자신만 제외하고 transform.scene과 현재 행성을 비교하지 않는다. 같은 세션에 서로 다른 행성 플레이어가 있으면 다른 행성의 모델·바디가 나타날 수 있다.
- sameTransform은 scene/bodyScale을 비교하지 않아 해당 값만 바뀌면 store 갱신을 생략할 수 있다. 실시간 레지스트리는 별도 갱신되므로 모델 크기가 항상 멈춘다고 단정하지 않는다.
- 계획: 서로 다른 행성의 2인 세션과 정지 중 bodyScale 변경을 검증한다.

### B05. 등장 준비 예약 작업의 취소 반환값 무시 — 확인

- 근거: PlayerRenderer의 prepareInvisibleReveal, useDissolveEntry의 onReady 호출.
- 콜백은 두 예약 작업의 취소 함수를 반환하지만 호출자가 보관·호출하지 않는다. 준비 중 언마운트 시 이전 오브젝트 참조를 가진 작업이 남을 수 있다.
- 계획: 준비 세대/취소 소유권을 정하고 빠른 장면 전환·이탈·재진입에서 이전 작업이 실행되지 않는지 검증한다.

### B06. 플레이어 준비 실패와 스폰 복구의 종료 조건 부족 — 확인 / 조건부

- 근거: PlayerRenderer의 PLAYER_SETUP_MAX_ATTEMPTS, useLocalPlayerSpawn의 RESOLVE_RETRY_MS, playerSpawn의 planner 예외.
- 컨트롤러 준비 120회 실패 후 로그만 남기고 종료하며 ready/실패 UI로 전환하지 않는다. 지면 해석 경로는 8초마다 복구를 반복할 수 있다. planner 예외는 훅 안에서 처리하지 않는다.
- 주의: 정상 TPS respawn은 planEmberSpawn의 계획 좌표를 사용한다. 8초 raycast 경로를 정상 TPS 지연의 확정 원인으로 보지 않는다.
- 계획: 단계별 timeout·실패 상태·재시도/이탈 선택을 설계하고 부분 생성 자원 정리와 함께 검증한다.

## 5. 리스폰 설정창 및 마우스 커서/UI 추가 조사

### U01. 설정 메뉴에서 리스폰하면 기존 열린 상태가 생존 복귀 때 다시 드러남 — 확인 / 보고 증상 유력

- 근거: [EscapeMenu.tsx](../frontend/src/features/ui/components/EscapeMenu.tsx), handleRespawn, hidden/open 계산, playerSpawnStatus effect.
- handleRespawn은 triggerDeath만 호출하고 openedScene을 지우지 않는다.
- 사망 중에는 hidden=true로 메뉴를 숨길 뿐 열린 상태를 보존한다. approveRespawn은 handler 실행 직후 markAlive를 수행한다. 새 플레이어 준비가 끝나 ready가 된 뒤에야 별도 rAF로 openedScene을 지운다.
- 따라서 설정 메뉴 → 리스폰 화면 → 리스폰 승인 → alive/resolving 구간에서 이전 메뉴가 다시 표시될 수 있다. ready 이후에도 보이는 지속 문제는 U02/U03 등 별도 이벤트 순서를 확인해야 한다.
- 계획: 사망 시작·리스폰 시작·장면 이탈에서 메뉴 열림 상태를 명시적으로 정리한다. resolving 중 메뉴 자동 개방 금지 정책을 정한다.
- 완료 기준: 설정 메뉴에서 리스폰을 20회 반복해 준비 중/완료 후 원하지 않은 메뉴 표시가 0회.

### U02. 모든 포인터 잠금 해제를 설정창 열기로 취급 — 확인 / 일반 사망 경합은 조건부

- 근거: EscapeMenu의 onPointerLockChange, [PlayerDeathOverlay.tsx](../frontend/src/features/player/death/components/PlayerDeathOverlay.tsx)의 exitPointerLock.
- 잠금이 있다가 없어졌고 hidden=false이면 원인 구분 없이 openedScene을 설정한다. 사용자 ESC, 사망 오버레이의 의도된 해제, 브라우저 포커스/전체화면 변화 등 목적이 분리되지 않는다.
- hidden은 effect가 캡처한 값이다. 사망 시점의 effect 교체와 비동기 pointerlockchange 순서에 따라 구독자가 보는 상태가 다를 수 있다. 일반 사망마다 반드시 발생한다고 단정하지 않는다.
- 계획: 잠금 해제 사유와 최신 생존/스폰/장면 상태를 함께 판정한다. 사망·전환의 의도된 해제는 메뉴 열기로 연결하지 않는다.
- 확인 로그: 이벤트 시각, 실제 death status, playerSpawnStatus, currentScene, openedScene, 이전/현재 lock element, document visibility, 해제 의도.

### U03. ESC keydown과 pointerlockchange가 같은 메뉴 상태를 각각 변경 — 확인 / 순서 의존

- 근거: EscapeMenu의 두 이벤트 핸들러.
- ESC keydown은 잠금이 없으면 메뉴를 toggle하고, pointerlockchange는 잠금 상실 시 메뉴를 연다. 두 이벤트가 도착할 때의 lock 상태에 따라 같은 ESC 동작이 다르게 처리될 여지가 있다.
- 계획: 한 사용자 ESC에 하나의 상태 전이만 허용한다. 고정 시간 지연으로 가리는 방식보다 이벤트 소유권·상태 전이를 먼저 정의한다.
- 완료 기준: 잠긴 상태/안 잠긴 상태/메뉴 열린 상태 각각에서 ESC 1회당 의도한 전이 1회.

### U04. ESC로 닫기와 버튼으로 닫기의 커서 복귀 동작 불일치 — 확인

- 근거: EscapeMenu의 resume 대 onKeyDown.
- 닫기/게임으로 돌아가기/배경 클릭은 resume을 호출해 이전 Canvas 잠금을 요청한다. ESC 닫기는 openedScene만 지우며 잠금을 요청하지 않는다.
- 증상: 같은 메뉴를 닫아도 ESC로 닫으면 커서가 남고 시점 조작이 안 돼 Canvas를 다시 눌러야 할 수 있다.
- 계획: 닫기 경로를 통일하되 키보드 사용자 동작에서 브라우저가 잠금을 허용하는지 실제 검증한다. 실패 시 명시적인 클릭 복귀 상태를 제공한다.

### U05. 잠금 요청 실패를 숨기고 메뉴부터 닫음 — 확인

- 근거: EscapeMenu.resume, [requestCameraPointerLock.ts](../frontend/src/features/camera/requestCameraPointerLock.ts).
- resume은 비동기 요청을 기다리지 않고 메뉴를 닫는다. helper는 두 번의 요청 실패를 모두 삼키며 성공/실패를 반환하지 않는다.
- 이전 Canvas가 없거나 교체되어 isConnected=false여도 메뉴는 닫힌다. 잠금 없이 처음 메뉴를 연 경우에도 이전 Canvas가 없을 수 있다.
- 증상: UI는 게임 복귀 상태인데 커서는 계속 보이고 시점은 멈춘다. 재클릭으로 복구되더라도 상태가 명확하지 않다.
- 계획: helper의 결과/실제 잠금 획득을 구분하고 현재 활성 Canvas를 기준으로 복귀한다. 실패를 무한 재요청하지 않고 사용자 클릭으로 복구한다.

### U06. Canvas 클릭의 잠금 요청에 사망·준비·모달 상태 검사가 없음 — 확인 / 조건부

- 근거: [useCameraInput.ts](../frontend/src/features/camera/hooks/useCameraInput.ts), [useDebugCameraInput.ts](../frontend/src/features/camera/hooks/useDebugCameraInput.ts), GameCanvas의 inputEnabled.
- 활성 카메라의 Canvas click은 바로 잠금을 요청한다. TPS에서는 카메라 inputEnabled가 사망·스폰 resolving·설정 모달 상태와 직접 연결되지 않는다.
- 오버레이가 정상적으로 클릭을 가로채는 동안에는 보호되므로, 모든 UI 클릭이 잠금을 건다고 해석하지 않는다. 로딩/오버레이 교체 틈, Canvas 노출, 늦게 완료되는 잠금 요청이 조사 대상이다.
- 계획: 활성 Canvas·생존·준비 완료·최상위 UI를 기준으로 요청 허용을 통일한다. 요청 후 사망/장면 전환이 발생한 경우 늦은 성공도 검증한다.

### U07. 설정창/텍스트 입력 중 이동 입력이 게임으로 전달될 수 있음 — 확인 / UI별 재현 필요

- 근거: [useInputListener.ts](../frontend/src/features/player/hooks/useInputListener.ts), [progressionInput.ts](../frontend/src/features/progression/progressionInput.ts), EscapeMenu.
- 이동 입력은 active와 progressionBlocksInput을 검사하지만 설정창 열림, editable focus, pointer lock 여부를 검사하지 않는다. EscapeMenu는 로컬 openedScene만 갖고 이동 입력 해제 함수를 호출하지 않는다.
- 무기 입력에는 editable/pointer-lock 검사가 있어 이동과 무기의 차단 기준도 서로 다르다.
- 증상: 설정창 뒤에서 WASD 이동, 채팅 입력 문자가 이동으로 이어짐, 메뉴를 열기 전 유지한 입력이 남음. 채팅은 현재 debug/test UI이므로 운영 노출 경로를 구분한다.
- 계획: UI 입력 소유권과 즉시 release 정책을 공통화한다. 모든 이동을 단순히 pointer lock 여부만으로 제한해 모바일을 망가뜨리지 않는다.

### U08. ESC 설정창의 포커스 진입·순환·복원 처리가 없음 — 확인

- 근거: EscapeMenu 최상위 role=dialog / aria-modal; 사망 오버레이와 RearViewLayoutEditor에는 별도 focus 처리 존재.
- 설정창은 열린 직후 내부로 focus를 옮기거나 Tab을 가두거나 닫을 때 원래 focus를 복원하는 처리가 없다. aria-modal만으로 실제 입력 격리는 구현되지 않는다.
- 증상: Tab으로 배경 UI 이동, Enter/Space가 이전 버튼에 작동, 화면은 설정창인데 키보드 focus는 게임 쪽에 남는 문제.
- 계획: 최상위 모달만 focus를 소유하게 한다. 중첩 편집기 닫기는 부모 설정으로, 설정 닫기는 게임 복귀 대상으로 복원한다.

### U09. 사망 화면에서 커서 잠금을 해제한 뒤 리스폰 복귀 정책이 불명확 — 확인

- 근거: PlayerDeathOverlay는 마운트 시 exitPointerLock, cleanup 시 이전 DOM focus 복원. 리스폰 버튼/approveRespawn에는 잠금 복귀 처리가 없다.
- 네트워크 승인 콜백 시점은 사용자 직접 클릭 시점과 다르므로 자동 재잠금을 가정해서는 안 된다.
- 증상: 리스폰 후 설정은 닫혔어도 커서가 남아 카메라만 조작되지 않는 상태. U01의 메뉴 재등장과 별개로 분류한다.
- 계획: 리스폰 완료 → 사용자 클릭으로 게임 복귀하는 명확한 상태를 설계한다. 클릭이 재잠금뿐 아니라 발사/수류탄 투척으로 중복 소비되지 않도록 확인한다.

### U10. 포커스 상실/탭 전환 시 이동 입력 해제 정책 불일치 — 확인 / 잔류 재현 필요

- 근거: useWeaponInputListener에는 blur/visibility/pointerlockchange release가 있다. useInputListener에는 같은 정리 경로가 없고 키보드 컨트롤 구독에 의존한다.
- 증상 후보: W를 누른 채 Alt+Tab, 브라우저 포커스 이동, 설정 전환 뒤 이동 입력 잔류. 설치된 drei 키보드 컨트롤의 실제 blur 처리 여부까지 확인한 뒤 확정한다.
- 계획: 키보드·터치·무기·카메라 delta의 해제 조건을 명시하고, 복귀 첫 프레임과 keyup 누락 상황을 검증한다.

## 6. UI 상태 전이 설계안

현재 설정 메뉴의 로컬 열림 상태, 사망 store, loading store, progression 상태, 실제 pointer lock이 독립적으로 변한다. 우선 아래 의미를 정의한 뒤 구현 범위를 정한다.

| 상태 | 커서/입력 정책 | 설정창 자동 표시 |
|---|---|---|
| 플레이 준비 중 | 게임 입력 중지, 커서 사용 가능 | 금지 |
| 생존·플레이 잠금 중 | 활성 Canvas가 시점/전투 입력 소유 | 사용자 메뉴 요청만 허용 |
| 설정창 | UI가 입력·focus 소유, 게임 held 입력 해제 | 이미 열림 |
| 사망 화면 | 사망 UI가 입력 소유, 의도된 잠금 해제 | 금지 |
| 리스폰 승인/배치 중 | 게임 입력 중지, 이전 메뉴 상태 정리 | 금지 |
| 생존·클릭 복귀 대기 | 커서 표시, 복귀 클릭 의미 명확화 | 잠금 없음만으로 열지 않음 |
| 장면 전환/Canvas 교체 | 기존 요청·focus·held 입력 무효화 | 금지 |
| 중첩 배치 편집기 | 최상위 편집기가 ESC/Tab 소유 | 부모는 유지, 게임 복귀 금지 |

프로젝트 전체 상태 머신 신설이 반드시 필요한 것은 아니다. 위 정책을 만족하는 최소 변경부터 검토한다. 메뉴를 연다고 멀티플레이 월드 전체를 일시정지하는 정책은 이 계획에 포함하지 않는다.

## 7. 실행 순서와 단계별 완료 기준

### 단계 A — 변경 전 재현과 기준선

1. 실제 실행이 Vite 개발 모드인지 production 빌드인지, WebGPU/WebGL, 해상도/DPR, 그래픽 preset, 후방 화면 설정, 플레이어·적 수를 기록한다.
2. 단독 자연사 리스폰 / 설정 메뉴에서 리스폰 / 신규 2인 입장을 각각 5회 캡처한다. 첫 시도와 캐시가 있는 반복 시도를 구분한다.
3. 브라우저 Performance에서 긴 JS 작업, GC, React commit, 렌더 제출·셰이더 준비 구간을 확인한다. 프레임 p50/p95/p99와 최장 프레임을 기록한다.
4. 서버 입장 로그·틱 시간·RTT를 같은 시간축으로 수집한다. 다른 방의 영향도 분리한다.
5. 현재 SceneMonitor의 CPU 캡처 기능을 활용하되, 모니터 자체 오버헤드 비교도 남긴다. 필요한 세부 이벤트 계측 추가는 후속 코드 변경으로 취급한다.

완료 기준: 각 주요 증상이 UI 상태/브라우저 프레임/서버 대기 중 어느 구간인지 구분되고, 재현되지 않는 항목은 미재현으로 기록된다.

### 단계 B — 리스폰·커서/UI 우선 처리

1. U01의 메뉴 상태 잔존을 먼저 해결할 최소 변경을 정한다.
2. U02/U03의 잠금 해제 이유·ESC 중복 전이를 정리한다.
3. U04/U05/U09의 복귀 경로·실패 상태·재시도 UX를 통일한다.
4. U06~U08/U10의 입력 release·focus·활성 Canvas 검사를 적용한다.

완료 기준: 아래 UI 재현표를 모두 통과하고, 사망/메뉴 이벤트가 원하지 않은 발사·이동·잠금 획득을 만들지 않는다.

### 단계 C — 자원 생명주기와 치명적 판정

1. P03 컨트롤러 정리와 부분 초기화 실패 정리.
2. B01 예측 피해와 서버 사망 확정 분리.
3. B02 TPS burst 및 입력 기록 초기화.
4. B05/B06 예약 취소·준비 실패 복구.

완료 기준: 반복 리스폰 자원 수가 안정적이고, 서버 거절 총격이 클라이언트 예측 때문에 사망으로 확정되지 않는다.

### 단계 D — 측정 순서에 따른 성능 개선

1. P01/P02 플레이어 생성·셰이더 준비의 측정된 상위 비용.
2. P04 후방 화면과 P05 클라이언트 스냅샷 비교.
3. P06/P07 서버 틱·전송 임계 구역.
4. P09/P10/P11 콜라이더·적 시각 갱신·컬링.
5. P08 외부 저장소 대기가 유의미한 경우 세션 작업 개선.

완료 기준: 동일 기준선에서 p95/p99·최장 프레임과 입장/리스폰 준비 시간이 개선되고, 메모리·게임 판정·전송 순서가 악화되지 않는다. 개선 목표 수치는 단계 A의 실측 후 정하며 임의의 FPS 보장을 하지 않는다.

### 단계 E — 시각·상태 정합성

- B03 후방 지형 가시성, B04 장면별 원격 모델·바디, P12 저FPS 연출을 검증한다.
- 모든 변경은 항목별로 나눠 원인과 효과를 비교한다. 여러 최적화를 한 번에 적용해 인과를 잃지 않는다.

## 8. UI·커서 재현/회귀 테스트 목록

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| T01 | 잠금 상태에서 자연사 → 버튼 리스폰 | 사망 UI만 표시, 준비 중/완료 후 설정창 자동 표시 없음 |
| T02 | 설정 → 리스폰하기 → 확인 → 재생성 | 이전 메뉴 상태가 되살아나지 않음 |
| T03 | 스폰 준비를 의도적으로 지연 | ready 전에도 설정창 노출 없음 |
| T04 | 서버 승인 지연·연결 끊김 후 재접속 | 중복 요청으로 상태 충돌 없음, 실패/대기 상태 명확 |
| T05 | ESC로 열기·닫기 20회 | 각 입력당 전이 1회, 버튼 닫기와 복귀 정책 일치 |
| T06 | 닫기 X / 돌아가기 / 배경 클릭 | 동일한 잠금 성공·실패 정책 |
| T07 | 잠금 실패·미지원 raw input | fallback 후 상태 일치, 실패 시 복귀 안내 유지 |
| T08 | Canvas 교체 후 이전 메뉴 복귀 | 분리된 Canvas에 요청하지 않음 |
| T09 | W 누른 채 메뉴·사망·Alt+Tab | 메뉴 뒤 이동과 복귀 후 stuck 입력 없음 |
| T10 | 채팅/설정 입력에서 WASD·Space·숫자 | 텍스트/UI 입력만 처리, 캐릭터/무기 오작동 없음 |
| T11 | 리스폰 완료 첫 클릭 | 잠금 복귀 클릭이 발사·투척과 중복 소비되지 않음 |
| T12 | 메뉴의 Tab·Shift+Tab·Enter·Space | focus가 최상위 UI 안에서 이동, 배경 버튼 작동 없음 |
| T13 | 후방 편집기 → ESC → 설정 → 복귀 | 편집기만 먼저 닫힘, 부모로 focus 복귀 |
| T14 | 잠금 요청 직후 사망/장면 이동 | 늦은 완료가 사망 UI의 커서를 숨기지 않음 |
| T15 | 디버그 카메라 전환·모바일/터치 | 활성 입력 경로 하나, 모바일에 잠금 강제 없음 |

테스트 방식: 상태 전이 단위 테스트와 실제 브라우저 사용자 입력 테스트를 구분한다. 합성 이벤트만으로 브라우저의 ESC·Pointer Lock 허용 동작을 검증했다고 간주하지 않는다.

## 9. 현재 검증 이력

앞선 조사에서 기존 스크립트 4개를 실행했고 모두 exit code 0이었다.

- `_test-snow-respawn.ts`: 눈 리스폰 지점 검증 통과. TPS 리스폰 UI/성능 검증은 아님.
- `_test-network-spawn.ts`: 최신 movement·removal·initial-sync replacement·spawn handoff 검증 통과.
- `_test-runtime-cpu-followups.ts`: terrain candidate·water visibility·설치 adapter 검사 통과.
- `_test-combat-authority.ts`: 전투 protocol·snapshot·pickup·health/approved respawn 계약 검사 통과. AudioManager 미준비 경고 반복 출력.
- Rapier 최소 실험: 바디/콜라이더 제거 후 컨트롤러 20개 잔존 확인.

이번 추가 조사에서는 UI/커서 경로를 정적으로 검토했으며 실제 브라우저 재현은 아직 수행하지 않았다. 기존 검사 통과는 위 성능 문제나 이벤트 순서 경합이 없다는 증명이 아니다.

## 10. 최종 작업 범위 기록

### 현재 진행 상태 — 코드 구현·로컬 자동 검증 완료 (2026-10-26)

- 사용자 요청에 따라 B06까지 구현·검증·코드 커밋을 마쳤다. B06 완료 커밋은 `e4065217`이다.
- 이후 보관했던 P01/P02 미커밋 변경이 브랜치 전환을 막아, 추가 요청에 따라 범위를 정리·검증하고 `ac8eed28`로 커밋했다. 이후 사용자 요청으로 `refactor/tps-system-fix/donghyeok` 브랜치에서 작업을 재개했다.
- 재개 시 백미러 기능 브랜치의 작업 트리가 깨끗함을 확인하고 기존 TPS 수정 브랜치로 전환했다. 사용자는 이후 남은 계획의 코드 구현을 먼저 끝내고 실게임 테스트를 나중에 모아서 진행하도록 범위를 확대했다. 이후 실제 로컬 서버와 headless Chrome 검증까지 확대했으며, 결과는 체크포인트 34와 통합 결과 문서에 정리했다.
- 아래의 완료 표시는 구현과 각 체크포인트에 적힌 검증의 완료를 뜻한다. 실게임 성능 기준선, 전체 UI 시나리오, 실제 Pointer Lock 권한 동작까지 모두 검증했다는 뜻은 아니다.

| 체크포인트 | 항목 | 구현·커밋 상태 | 코드 커밋 |
|---|---|---|---|
| 1 | U01 메뉴 상태 잔존 | 완료 | `79d42366` |
| 2 | U02/U03 잠금 해제·ESC 전이 | 완료 | `9caa8283` |
| 3 | U04/U05/U09 게임 복귀·실패 재시도 | 완료 | `84261ae5` |
| 4 | U06 잠금 요청 상태 검증 | 완료 | `9acaf452` |
| 5 | U07/U10 이동 입력 소유권·해제 | 완료 | `f56c040e` |
| 6 | U08 포커스 진입·순환·복원 | 완료 | `18f28820` |
| 7 | P03 컨트롤러 소유권·정리 | 완료 | `f6136711` |
| 8 | B01 원격 발사와 서버 사망 확정 분리 | 완료 | `866b1ff2` |
| 9 | B02 TPS 이동 상태 초기화 | 완료 | `45fb39f4` |
| 10 | B05 등장 준비 예약 취소 | 완료 | `178a242d` |
| 11 | B06 준비 실패 종료·복구 | 완료 | `e4065217` |
| 12 | P02 실제 GPU 렌더/준비 비용 검증 | 고정 fixture 통과 | `f9978bfe` |
| 13 | P04 후방 패스 비용 실험 | 개선 미확인·게임 코드 미채택 | `04837572` |
| 14 | P05 스냅샷 비교 인덱스 | 완료 | `76b3b954` |
| 15 | P06 적 분리 후보 인덱스 | 완료 | `0c92b137` |
| 16 | P07 검토/P08 캐시 읽기 분리 | P08 부분 개선 | `32889e74` |
| 17 | P10 적 모델 애니메이션 LOD | 부분 개선 | `7bd66b98` |
| 18 | B03 후방 가시성 분리/복원 | 완료 | `f8ac7e02` |
| 19 | B04 원격 장면·크기 정합성 | 완료 | `7210e9c2` |
| 20 | P12 저FPS 등장 시간 | 완료 | `7166ea57` |
| 21 | P01 TPS 모델·바디·재질 유지 | 구현·실게임 100회 리스폰 검증 완료 | `f6923bba` |
| 22 | P02 모델별 상태·깜빡임 그래프 공유 | 구현·GPU 회귀 완료 | `e581eda2` |
| 23 | P04 후방 대상 레지스트리 | 구현·GPU 회귀 완료 | `2183035b` |
| 24 | P07/P08 방별 전송·세션별 저장 잠금 | 구현·동시성 회귀 완료 | `fb2e07ea` |
| 25 | P09 TPS 스트리밍·장거리 정적 쿼리 | 구현·핵심 회귀 완료 | `40d3189b` |
| 26 | P10 적 시각 반응·체력바 주기 | 구현·핵심 회귀 완료 | `a458da4e` |
| 27 | P11 보수적 후보 캐시·부분 업로드 | 구현·CPU/GPU 회귀 완료 | `f5b9e11c` |
| 28 | 유지 모델의 애니메이션·지면 상태 초기화 | 구현·정적 검사 완료 | `22b04660` |
| 29 | 사망 후 행성 선택창의 복귀 덮개 해제 | 수정·브라우저 회귀 완료 | `a94e3826` |
| 30 | 실제 셰이더 준비의 깜빡임 상태 누락 | 수정·WebGL2/WebGPU 회귀 완료 | `df673d86` |
| 31 | 유지 바디의 콜라이더 활성 상태 복구 | 수정·실게임 반복 검사 완료 | `3d05a2b2` |
| 32 | Firebase 캐시 누락 시 기존 방 입장 | 수정·단위 검사·실제 2인 접속 확인 | `e3f250ac` |
| 33 | 스폰 계획 예외·24초 위치 해석 실패 | 실제 훅 브라우저 회귀 완료 | `628ddc5a` |
| 34 | 실제 서버 리스폰·2인·행성·방 전환 | 자동 검증 완료·환경 제한 기록 | `4c641bd5` |

#### 추가로 정리·커밋한 P01/P02 변경 — `ac8eed28`

| 파일 | 현재 변경 | 상태 |
|---|---|---|
| `frontend/src/features/graphic/modifiers/injectDissolveShader.ts` | 동일 uniform 묶음의 디졸브 그래프 재사용 | 정리·검증·커밋 완료 |
| `frontend/src/features/player/PlayerRenderer.tsx` | 컨트롤러/ECS 준비 CPU 구간 계측 | 정리·검증·커밋 완료 |
| `frontend/src/features/spawn/hooks/useLocalPlayerSpawn.ts` | 스폰 계획/지면 해석 CPU 구간 계측 | 정리·검증·커밋 완료 |
| `frontend/src/scripts/_test-dissolve-graph-sharing.ts` | 그래프 재사용·인스턴스별 uniform·modifier 합성 회귀 테스트 | 추가·통과·커밋 완료 |

- 초안의 재주입 시 원래 mask/emissive로 되돌리는 처리는 다른 modifier를 제거할 수 있어 제외했다. 기존 합성 동작은 유지하고 동일 uniform 묶음의 그래프 생성만 재사용한다.
- 검증 통과: 그래프 공유/플레이어별 uniform 독립성/기존 mask·emissive 및 나중 modifier 보존 회귀 테스트, 등장 준비 취소 테스트, CPU profiler 테스트, TypeScript, 변경 파일 ESLint, diff 검사. 실제 셰이더 컴파일·렌더링 및 실게임 성능 전후 측정은 아직 수행하지 않았다.
- 위 표는 ac8eed28 시점의 변경이다. P01 자원 유지와 P02 깜빡임 그래프 공유는 이후 체크포인트 21/22에서 구현했으며 모델별 상태 독립성을 보존한다.

#### 현재 남은 직접 확인

- 코드 구현과 로컬 자동화 결과는 [통합 검증 문서](performance/tps-gameplay-audit-results.md)를 따른다. 실제 리스폰 100회, 선택창 복귀·재입장, 컨트롤러 실패 복구, 2인 접속·행성 이동·방 분리, 스폰 훅 예외/타임아웃과 WASM 추세를 확인했다.
- 직접 확인은 실제 OS의 Alt+Tab/전체 화면/잠금 권한 UI, 실제 모바일 멀티터치·회전·백그라운드 전환, 사용 GPU·해상도에서의 시각 품질·Snow 최초 준비 시간·프레임 지연, 서로 다른 기기/WAN의 전투 체감이다.
- headless 개발 모드에서 Snow 최초 준비 60초 초과와 긴 activity ACK 꼬리가 관측되었다. 재시도 복구는 통과했지만 최초 준비 지연이나 배포 빌드의 성능 향상률까지 해결·입증했다고 표시하지 않는다.

### 구현 체크포인트 1 — U01 메뉴 열림 상태 정리 (2026-10-25)

- 설정 메뉴에서 리스폰을 확인하면 기존 메뉴 열림 상태를 즉시 지운다. 확인 취소 시에는 유지한다.
- 사망 진입, 스폰 상태 변경, 로딩 시작, 장면 변경을 store 구독으로 감지해 기존 메뉴 상태를 정리한다. 구독은 컴포넌트 해제 시 해제한다.
- 스폰 resolving 중에는 설정 메뉴 표시와 열기 입력을 차단한다. ready 이후 rAF로 뒤늦게 닫던 처리는 제거했다.
- 검증: frontend에서 `npm.cmd exec tsc -b`, `npm.cmd exec eslint src/features/ui/components/EscapeMenu.tsx` 통과.
- 미검증: 실제 브라우저에서 T01~T03 및 20회 반복. U02/U03의 잠금 해제 이벤트 순서 경합은 다음 체크포인트에서 처리한다. U01의 브라우저 완료 기준은 아직 달성 여부를 확인하지 않았다.
- 다음 체크포인트: 단계 B-2의 U02/U03 잠금 해제 원인과 ESC 중복 전이 정리.

### 구현 체크포인트 2 — U02/U03 잠금 해제와 ESC 전이 정리 (2026-10-25)

- 메뉴 키보드/잠금 구독을 유지하고 이벤트 처리 시 최신 사망·스폰·장면·로딩·progression 상태를 조회한다. Entry 전환과 숨겨진 문서에서도 메뉴 자동 열기를 차단한다.
- 사망, 스폰 상태 변경, 로딩 시작, 장면 변경, progression 열기, Entry 이동 시 기존 잠금 세션을 무효화한다. 이후 늦게 오는 잠금 해제는 메뉴를 다시 열지 않는다.
- Canvas 잠금 해제가 메뉴 열기를 소유하며 같은 ESC의 keydown에서는 다시 toggle하지 않는다. keyup으로 해당 입력 처리를 끝내며 고정 시간 지연은 사용하지 않는다.
- 단위 검증: keydown 선행, 잠금 해제 선행, keyup 선행 순서에서 전이 1회, 다음 ESC 허용, 무효화한 세션의 지연 해제, 새 잠금 세션, 중복 해제, 비잠금 ESC 20회, 차단 상태를 검사했다.
- 검증 통과: `npm.cmd exec tsx src/scripts/_test-escape-menu-input.ts`, `npm.cmd exec tsc -b`, 변경한 TS/TSX 파일 ESLint, `git diff --check`.
- 미검증: 실제 브라우저의 ESC 이벤트 전달/누락과 Pointer Lock 기본 동작, 전체 화면 전환. 특히 브라우저가 ESC keyup을 전달하지 않는 경우의 후속 ESC 처리는 브라우저 검증이 필요하다. 합성 상태 전이 검증만으로 T05 또는 U03의 브라우저 완료 기준을 충족했다고 보지 않는다.
- 다음 체크포인트: 단계 B-3의 U04/U05/U09 복귀 경로와 잠금 실패 상태 정리.

### 구현 체크포인트 3 — U04/U05/U09 게임 복귀와 재시도 (2026-10-25)

- ESC 닫기, 닫기 버튼, 게임으로 돌아가기, 배경 클릭을 동일한 복귀 함수에 연결했다. 데스크톱에서는 실제 잠금을 확인한 뒤 메뉴를 닫으며 실패 시 재시도 안내를 유지한다.
- 활성 카메라 입력 hook이 Canvas를 등록/해제한다. 복귀 시 이전 잠금 Canvas 대신 현재 등록된 연결 상태의 Canvas를 사용한다.
- 잠금 helper가 locked/failed/skipped 결과를 반환한다. raw input 실패 시 일반 잠금으로 한 번 재시도하며, void 반환 구현은 이벤트로 확인하고 이벤트 누락은 각 시도당 2초 후 실패 처리한다.
- 사망 후 alive와 spawn ready가 모두 확인되면 데스크톱에 게임 복귀 버튼을 표시한다. 네트워크 승인 시점에는 자동 잠금을 요청하지 않는다. 복귀 UI의 pointer/mouse 이벤트는 전파를 막아 발사·투척으로 중복 소비하지 않는다. 모바일은 잠금 없이 기존 터치 조작으로 돌아간다.
- 사망·로딩·스폰 상태·장면 변경 및 컴포넌트 해제 시 진행 중인 복귀 결과가 UI를 뒤늦게 닫지 않도록 무효화한다. 요청 중 중복 복귀도 차단한다.
- 검증 통과: `_test-camera-pointer-lock.ts`의 실제 잠금 확인, raw 실패 fallback, void 이벤트 완료, 실패 반환, 분리 Canvas 차단, Canvas 교체/해제, 모바일 건너뛰기. 기존 `_test-escape-menu-input.ts`, TypeScript, 변경 TS/TSX ESLint, diff 검사도 통과했다.
- 미검증: 실제 브라우저 사용자 입력에 대한 T05~T08/T11, 복귀 안내의 시각적 확인. 브라우저의 잠금 권한 및 ESC 기본 동작은 단위 검증으로 보장하지 않는다. 사망·장면 전환 중 뒤늦게 성공한 잠금 자체의 해제는 다음 U06 작업에서 다룬다.
- 다음 체크포인트: 단계 B-4를 작은 단위로 나누어 U06 활성 Canvas·사망·준비 상태의 잠금 요청 검증부터 진행한다.

### 구현 체크포인트 4 — U06 잠금 요청 상태 검증 (2026-10-25)

- 일반·디버그 카메라 Canvas 클릭과 메뉴 복귀가 동일한 잠금 정책을 통과하도록 했다. 현재 활성 Canvas, 생존, 로딩 완료, 스폰 상태, 장면, 문서 가시성, progression, 설정/복귀 UI, Entry 전환을 확인한다. PLANET/EMBER_PLANET은 spawn ready를 요구한다.
- 메뉴/복귀 UI 위에서는 일반 Canvas 요청을 차단하며 명시적인 복귀 요청만 허용한다. 사망·준비·장면 전환 등 공통 차단 조건은 복귀 요청에도 적용한다. 모바일은 기존처럼 잠금을 요청하지 않는다.
- 요청 중 상태 또는 Canvas 등록이 변경되면 이전 요청을 무효화한다. 상태가 다시 alive/ready가 되거나 같은 Canvas가 재등록되어도 이전 요청을 되살리지 않는다. 무효화된 요청은 fallback을 보내지 않으며 늦게 얻은 잠금은 해제한다.
- 중복 요청을 차단한다. 실패/타임아웃 뒤 도착하는 잠금 이벤트도 감시해 해제하고, 폐기된 잠금 획득 이벤트가 ESC 메뉴의 새 잠금 세션으로 전달되지 않게 한다.
- 검증 통과: 확장한 `_test-camera-pointer-lock.ts`에서 사망·resolving·로딩·비게임 장면·progression·메뉴·Entry 전환 차단, 일시적인 상태 변경 후 늦은 성공 해제, 명시적 메뉴 복귀, 동일 Canvas 재등록, 동시 요청, 실패/타임아웃 후 늦은 이벤트를 검사했다. `_test-escape-menu-input.ts`, TypeScript, 변경 TS/TSX ESLint, diff 검사도 통과했다.
- 미검증: 실제 브라우저 T08/T14/T15의 Pointer Lock 이벤트 순서·권한·모바일 터치와 디버그 카메라 전환. 브라우저가 완료 이벤트나 Promise 결과를 전혀 보고하지 않는 동안에는 잠금 완료 여부를 확인할 수 없다.
- 다음 체크포인트: 단계 B-4의 U07/U10 이동 입력 소유권과 held 입력 해제. 이후 U08 포커스 진입·순환·복원을 별도 작업 단위로 처리한다.

### 구현 체크포인트 5 — U07/U10 이동 입력 소유권과 해제 (2026-10-25)

- 설치된 drei KeyboardControls는 keydown/keyup만 구독하며 blur 정리를 하지 않는다. 이동 입력은 허용된 새 물리 keydown을 직접 기록하도록 변경해, 출력만 초기화한 뒤 이전 drei 상태가 재전달되는 경로를 제거했다. 기존 keyboardControlMap 바인딩과 양쪽 Shift 동시 입력을 유지한다.
- 일반·디버그 이동은 활성 Canvas, 생존/스폰/로딩, 메뉴/전환/progression, 문서 포커스/가시성, editable focus를 공통으로 확인한다. 데스크톱은 활성 Canvas 잠금도 요구하고 모바일은 잠금 없이 조작한다.
- blur, 탭 숨김, 잠금 변경, 텍스트 입력 포커스 진입, 사망·스폰·로딩·장면·UI 변경, 카메라 등록 변경 및 구독 해제 시 held 키와 카메라 mouse delta를 정리한다. 복귀 시 이전 입력과 반복 keydown을 재생하지 않고 새 keydown을 기다린다.
- 플레이어 입력은 터치 상태도 정리하며 디버그 키보드 입력에는 터치를 전달하지 않는다. 모바일 조작 UI도 설정/전환/스폰 준비 중 숨겨 기존 터치 세션을 종료한다. 일반·디버그 마우스 이동 수집에도 동일한 입력 허용 조건을 적용했다.
- 검증 통과: `_test-movement-input.ts`에서 각 차단 조건의 즉시 release, keyup 누락 후 복귀, repeat/다른 키에 의한 이전 W 복원 방지, 새 입력 재개, 양쪽 Shift, 일반/디버그 동시 해제, mouse delta 초기화, 모바일 비잠금 이동과 메뉴의 터치 초기화, 구독 cleanup을 검사했다. 기존 잠금·ESC 회귀 테스트, TypeScript, 변경 TS/TSX ESLint, diff 검사도 통과했다.
- 미검증: 실제 브라우저 T09/T10/T15의 Alt+Tab·텍스트 입력·디버그 전환·멀티터치 동작. 위 검증은 EventTarget과 store를 사용한 입력 경로 테스트이며 실제 브라우저 사용자 입력 검증을 대체하지 않는다.
- 다음 체크포인트: U08 설정 메뉴의 포커스 진입·순환·복원.

### 구현 체크포인트 6 — U08 모달 포커스 진입·순환·복원 (2026-10-25)

- 설정/리스폰 복귀 UI와 백미러·모바일 배치 편집기에 공통 포커스 관리를 적용했다. 메뉴 진입 시 선택된 탭, 편집기 진입 시 첫 조작 요소로 이동한다.
- 최상위 모달만 Tab/Shift+Tab과 포커스 이동을 소유하며 숨김·비활성 요소는 제외한다. 편집기 ESC는 해당 편집기만 닫고 부모의 열기 버튼으로 복원한다. 게임 복귀 시 활성 Canvas로 복원하며 사망·전환·다른 장면에서는 복원을 생략한다.
- 실제 Chrome 검증에서 Canvas의 tabindex를 즉시 제거하면 포커스가 유지되지 않는 것을 확인해 tabindex=-1을 유지하도록 수정했다.
- 검증 통과: `node scripts/test-modal-focus-browser.mjs`에서 실제 headless Chrome/CDP Tab·Shift+Tab·ESC 입력으로 메뉴/두 편집기의 순환과 중첩 닫기, 배경 포커스 차단, 숨김/비활성/빈 모달, Canvas 복원과 cleanup을 확인했다. TypeScript, 변경 TS/TSX ESLint, diff 검사도 통과했다.
- 한계: 실제 Pointer Lock 권한 복귀는 이 테스트 범위가 아니다. Canvas 복원 검증은 모바일 모드로 잠금 없이 닫는 경로를 사용했다.
- 다음 체크포인트: 단계 C-1의 P03 캐릭터 컨트롤러 정상·부분 초기화 정리.

### 구현 체크포인트 7 — P03 컨트롤러 소유권과 정리 (2026-10-25)

- Character에 중복 호출 가능한 dispose를 추가하고 생성 중 설정 실패에서도 자신이 만든 Rapier 컨트롤러를 제거한다.
- PlayerRenderer의 생성 컨트롤러를 effect가 소유하며 정상 해제와 setup 실패 시 ECS·respawn handler·참조·컨트롤러를 함께 정리한다. 부분 생성 후 재시도도 이전 자원을 남기지 않는다.
- 검증 통과: 실제 Rapier에서 생성/해제 100회 후 controller/body/collider 수가 매번 0으로 복귀, 중복 dispose, 생성 중 강제 예외와 재시도. 기존 점프/지면 지원 테스트, TypeScript, 변경 TS/TSX ESLint도 통과했다. 장시간 WASM 메모리 추세는 미측정이다.
- 다음 체크포인트: B01 원격 발사 예측과 authoritative 사망 분리.

### 구현 체크포인트 8 — B01 원격 발사와 서버 체력 확정 분리 (2026-10-25)

- 원격 발사는 궤적/이펙트만 생성하고 클라이언트 raycast 기반 체력 차감과 triggerDeath 호출을 제거했다. 체력/사망은 기존 서버 playerDamage 이벤트 경로에서만 적용한다. 근접 돌진의 총알 이펙트 제외는 유지한다.
- 검증 통과: 1HP에서 원격 발사 20회 후 이펙트는 생성되고 체력/생존은 유지, 서버의 다른 HP 수신과 서버 0HP 사망 적용. 기존 combat authority 테스트, TypeScript, 변경 파일 ESLint도 통과했다. 기존 AudioManager 미준비 경고는 테스트에서 동일하게 발생한다.
- 다음 체크포인트: B02 TPS 돌진·점멸과 이전 입력 이력 초기화.

### 구현 체크포인트 9 — B02 TPS 이동 상태 초기화 (2026-10-25)

- TPS 이동 초기화 함수가 burst 잔여 거리, boost held/연타 시각, 발사 후 카메라 정렬 유예를 함께 지운다. 사망 진입·장면 변경과 PlayerRenderer 생성·리스폰·정리에 연결했다.
- 검증 통과: burst 중 reset/사망/장면 왕복 후 자동 이동이 없고 이전 생의 첫 Shift 입력이 새 생의 점멸 연타로 이어지지 않는 ECS 회귀 테스트. TypeScript와 변경 파일 ESLint도 통과했다.
- 다음 체크포인트: B05 등장 준비 예약 취소.

### 구현 체크포인트 10 — B05 등장 준비 예약 취소 (2026-10-25)

- useDissolveEntry가 onReady의 취소 반환값을 보관하고 재준비/언마운트 시 예약 재시도와 함께 호출한다.
- 투명 등장 준비를 취소하면 두 예약 프레임을 취소하고 원래 scale·warmup flag·조명·가시성을 복원한다. 완료 이후 정리에서는 완료된 표시 상태를 되돌리지 않는다.
- 검증 통과: 첫 프레임 전/두 프레임 사이/완료 후 취소, 중복 취소, 취소 후 ready 미호출 및 시각 상태 복원. TypeScript, 변경 파일 ESLint도 통과했다.
- 다음 체크포인트: B06 준비 실패 종료와 재시도/이탈 UI.

### 구현 체크포인트 11 — B06 준비 실패 종료와 복구 (2026-10-25)

- 로딩 store에 failed/error 상태를 추가하고 실패 후 늦은 complete가 ready로 덮어쓰지 않도록 했다. 재시도/새 로딩은 오류를 지운다.
- 컨트롤러 준비 상한에서 부분 자원을 정리하고 실패로 종료한다. 스폰 planner/지면 해석 예외는 실패로 전환하며, 지면 탐색의 반복 복구도 총 24초 후 종료한다. 정상 TPS 계획 좌표 경로는 유지한다.
- 실패 모달에 다시 시도/행성 선택 이동과 이탈 실패 재시도를 제공한다. failed 동안 설정 메뉴·잠금·이동·네트워크 transform 전송을 차단한다.
- 검증 통과: 실제 Chrome에서 실패 메시지/포커스, 늦은 ready 무시, 새 스폰 요청과 오류 초기화, 이탈 실패 후 재시도. 잠금/이동 회귀 테스트에 failed 상태를 추가했고 TypeScript/변경 파일 ESLint도 통과했다. 실제 물리 hook의 24초 경과 및 planner 강제 예외는 브라우저에서 직접 주입하지 않았다.
- 다음 단계: D의 성능 항목. 실게임 측정이 없는 가설은 확정 병목으로 취급하지 않고, 검증 가능한 비용부터 처리한다.

### 구현 체크포인트 12 — P01/P02 렌더 준비 실제 브라우저 검증 (2026-10-25)

- 고정 fixture에서 WebGL2/WebGPU 실제 셰이더 컴파일·렌더링과 컴파일 후 플레이어별 dissolve uniform 변경의 독립성을 확인했다. WebGPU가 WebGL로 대체되면 검증 실패하도록 했다.
- 동일한 25명×5개 머티리얼, 워밍업 2회/측정 10회에서 이전 그래프 생성 방식과 uniform별 그래프 재사용을 교대로 비교했다. CPU 그래프 준비 중앙값은 WebGL2 33.5→9.7ms, WebGPU 28.8→6.1ms였다.
- 이 값은 개발 모드의 고정 그래프 생성 비용이며 실게임 FPS, 리스폰 전체 시간, GPU 컴파일 비용 개선 수치가 아니다. 전체 플레이어 유지나 플레이어 간 uniform 공유는 적용하지 않았다.
- 재현: frontend에서 `node scripts/test-tps-render-preparation-browser.mjs`. 결과는 `docs/performance/tps-render-preparation.json`. TypeScript와 테스트 파일 ESLint도 통과했다.
- 다음: P04 후방 패스 준비 비용과 P05 스냅샷 비교. P01의 실제 리스폰 전체 기준선과 상태 보존 최적화는 미완료다.

### 구현 체크포인트 13 — P04 후방 패스 비용 실험 (2026-10-25)

- 기존 256개 객체·물·그림자·MRT fixture를 실제 WebGL2/WebGPU에서 측정했다. 같은 60개 표본으로 복원 기록 재사용 실험 전후를 비교했다.
- CPU 제출 중앙값(후방 ON)은 WebGL2 2.5→3.3ms, WebGPU 1.6→2.3ms였다. OFF 기준값도 함께 상승해 환경 편차를 분리할 수 없으며, 실험의 성능 개선 근거는 확보하지 못했다.
- 따라서 복원 배열/객체 재사용 실험은 채택하지 않고 게임 코드를 원래대로 유지했다. 이전 렌더 상태 복원 테스트는 통과했으나 성능 최적화 완료로 기록하지 않는다.
- 결과: `docs/performance/tps-rear-view-before.json`, `tps-rear-view-after.json`. 재현은 frontend에서 `node scripts/test-tps-render-preparation-browser.mjs --rear-view`이며 `--baseline`은 before 파일을 기록한다.
- P04 전체 장면 순회와 추가 GPU 패스 비용은 미해결이다. 이후 객체 등록/해제 기반 후보 목록과 카메라별 가시성을 함께 검토해야 한다.

### 구현 체크포인트 14 — P05 스냅샷 ID 비교 선형화 (2026-10-25)

- 기존 적 목록을 한 번 Map으로 인덱싱하고 스냅샷을 ID로 조회한다. 같은 ID/elite/type 구성이면 순서·위치 변경만으로 목록을 교체하지 않는다. 추가/삭제/메타데이터 변경 시에도 기존 적 객체 참조를 보존한다.
- 25/50/100/200개 역순 스냅샷에서 실제 ID getter 호출 수가 2N 이하임을 검사했다. 기존 중첩 탐색은 같은 역순 구성에서 N(N+1)/2회 비교가 필요했다. 이는 비교 경로 검증이며 실게임 프레임 시간 개선 수치가 아니다.
- 목록 참조/알림 유지, 기본 MELEE 타입, 추가·삭제, elite/type 변경, 빈 목록 회귀 테스트와 TypeScript/변경 파일 ESLint가 통과했다.
- 다음: P06 서버 적 분리 이동의 근접 후보 검색.

### 구현 체크포인트 15 — P06 서버 적 분리 이동 후보 인덱스 (2026-10-25)

- 시작 시점의 불변 적 위치 스냅샷으로 3D 셀 인덱스를 만들고 인접 27셀만 분리 후보로 조회한다. 기존 정확한 거리·접선 투영·분리 강도·상한 계산은 유지한다.
- 후보는 기존 스냅샷 순서로 정렬해 부동소수 합산 순서를 유지한다. 후보가 전체의 절반을 넘는 밀집 상황에서는 기존 순서의 전체 목록으로 돌아가 불필요한 정렬을 피한다. 밀집 상황의 최악 복잡도는 여전히 O(N²)다.
- 음수 좌표·셀 경계·같은 위치·무작위 200개에서 정확한 이웃과 순서를 기존 전체 탐색과 비교했다. 떨어진 25/50/100/200개는 총 후보 수가 각각 N이었다. 밀집 군집도 후보를 누락하지 않는다.
- 신규 인덱스·기존 적 행동/전투/룸 회귀 테스트와 전체 backend `gradlew test`가 통과했다. 실제 다중 방 tick/RTT/p95는 아직 측정하지 않았다.
- 다음: P07/P08 공통 잠금과 외부 저장소 대기를 측정 근거 및 순서 보장 조건과 함께 검토한다.

### 구현 체크포인트 16 — P07 검토 및 P08 캐시 읽기 대기 분리 (2026-10-25)

- 세션 목록/존재 조회에서 registry monitor를 제거했다. 캐시는 기존 ConcurrentHashMap의 저장 완료된 record만 읽고, 쓰기는 기존 lease 검증·transaction·잠금을 유지한다.
- transaction을 latch로 정지한 동안 list/exists가 먼저 완료되고 이전 확정 멤버만 반환하며, 저장 완료 후 새 멤버가 보이는 동시성 테스트를 추가했다. 세션 registry·socket handler 회귀 테스트가 통과했다.
- 쓰기 작업끼리의 외부 저장소 대기는 아직 분리하지 않았다. P08은 부분 개선이다.
- P07의 enterSession/message/sendRoomState는 여전히 공통 monitor를 사용한다. envelope sequence와 초기 동기화 전송 순서, snow 큐 접근이 함께 보호되므로 monitor만 제거하는 변경은 적용하지 않았다. 실제 다중 방 입장 부하 측정과 방별 직렬화 설계는 미완료다.
- P09도 TPS 스폰 anchor·장거리 사격 쿼리 범위를 보존할 설계/측정 없이 Snow 전용 스트리밍 wrapper만 추가하지 않는다. 아직 미착수로 유지한다.
- 다음: P10 시각 애니메이션 LOD, P11 기존 컬링 비용 및 단계 E 상태 정합성 검토.

### 구현 체크포인트 17 — P10 적 시각 애니메이션 LOD (2026-10-25)

- 적 모델에도 기존 visualLod를 전달했다. 60m 이내는 매 프레임, 60~120m는 30Hz, 그 밖은 15Hz로 시각 애니메이션을 갱신한다. 적의 서버 상태 보간·물리 목표·명중 판정 경로는 변경하지 않았다.
- 기존 runtime CPU finalization의 거리 LOD/공간 인덱스 회귀 검사와 TypeScript/적 렌더러 ESLint가 통과했다. 적 상위 frame callback과 체력바의 별도 LOD는 아직 적용하지 않았다.
- P11은 기존 공간 인덱스를 사용하고, 정확한 카메라/행렬 일치는 가시성 변경을 놓치지 않기 위한 조건이다. 이동 중 재계산을 줄일 실게임 측정과 시각 회귀 근거가 없어 임의 각도/시간 임계값 변경은 적용하지 않았다. 미완료로 유지한다.
- 다음: 단계 E의 B03 후방 카메라별 가시성, B04 장면별 원격 플레이어, P12 저FPS 등장 시간.

### 구현 체크포인트 18 — B03 후방 카메라 가시성 분리 (2026-10-25)

- 후방 이미지 갱신 시에만 Cullable 대상과 인스턴스를 후방 카메라 기준으로 계산한다. 렌더 성공/실패 모두 메인 visible/frustum 플래그, 인스턴스 행렬/개수, 마지막 카메라/투영/활성 캐시를 복원한다. 갱신 사이 프레임은 기존 후방 이미지를 재사용한다.
- 단위 검사에서 메인 앞/뒤의 일반 객체와 인스턴스가 서로 반대로 보이고 렌더 예외 후에도 메인 상태가 동일함을 확인했다.
- 실제 Chrome WebGL2/WebGPU 픽셀 테스트에 메인에서 수동 컬링된 후방 전용 대상을 넣어, 후방에서는 나타나고 이후 메인 가시성은 다시 숨김으로 복원되는 것을 확인했다. 기존 배치/투명도/메인 보존/20Hz/장애물 제외 검사와 TypeScript/변경 파일 ESLint도 통과했다.
- 결과: `docs/performance/tps-rear-culling.json`. 카메라별 계산과 인스턴스 버퍼 복원 비용이 추가되므로 P04/P11 성능 문제의 해결로 간주하지 않는다.
- 다음: B04 원격 플레이어 장면/크기 변경과 P12 저FPS 등장 시간.

### 구현 체크포인트 19 — B04 원격 플레이어 장면/크기 정합성 (2026-10-25)

- 원격 목록은 자기 자신과 현재 장면이 다른 플레이어를 제외한다. 장면 정보가 없는 transform은 장면이 확인될 때까지 표시하지 않는다.
- 단일/배치 transform 비교에 scene과 bodyScale을 추가했다. 위치/회전이 같아도 장면 또는 크기만 바뀌면 store가 갱신되며 동일한 기본 크기(undefined/1)는 불필요하게 갱신하지 않는다.
- 현재 장면별 ID 선택, scene-only 변경, 배치 scale-only 변경, 동일 transform 무알림 회귀 및 기존 network spawn 검사, TypeScript/변경 파일 ESLint가 통과했다. 실제 다중 행성 세션의 모델/바디 전환은 아직 브라우저에서 재현하지 않았다.
- 다음: P12 저FPS 등장 시간.

### 구현 체크포인트 20 — P12 저FPS 등장 시간 (2026-10-25)

- 등장 연출의 경과 시간을 프레임당 최대 1/30초로 제한하던 처리를 제거했다. 물리/게임플레이 delta 정책은 변경하지 않고 시각 연출에 실제 전달된 경과 시간을 사용한다.
- 실제 R3F useDissolveEntry 훅에 manual advance로 15/30/60FPS 간격을 전달한 Chrome WebGL2/WebGPU 검사에서 모두 2.6초에 한 번만 완료됐다. 기존 제한에서는 15FPS 완료 시간이 두 배가 되는 경로다.
- 재현: frontend에서 `node scripts/test-tps-render-preparation-browser.mjs --dissolve-timing`. 결과는 `docs/performance/tps-dissolve-timing.json`. TypeScript/변경 파일 ESLint도 통과했다.
- 이는 결정적인 저FPS 클록 회귀 테스트이며 네트워크 승인·스폰 위치 결정·물리 준비의 대기 시간은 포함하지 않는다.

### 이전 재개 작업의 회귀 검증 기록 (2026-10-25)

- 프런트엔드 `npm.cmd run build` 통과(TypeScript + Vite 프로덕션 번들).
- 백엔드 전체 `gradlew test` 통과. 별도 opt-in combat-load/settings-integration 작업은 포함하지 않는다.
- 후방 객체/인스턴스 컬링, 적 스냅샷 인덱스, 원격 장면·크기, 잠금 요청, 이동 입력, Rapier 컨트롤러 100회 정리, 등장 예약 취소, TPS burst 초기화 회귀 테스트 통과.
- 실제 Chrome의 설정/중첩 편집기 포커스와 스폰 실패 복구 검사 통과. WebGL2/WebGPU 렌더·후방 픽셀·15/30/60FPS 등장 클록 결과는 체크포인트별 JSON에 기록했다.
- 이 시점에는 P01/P04/P07/P08/P09/P10/P11의 추가 구현을 남겼다. 이후 요청으로 체크포인트 21~28에서 구현했으며, 현재 상태는 위 요약 표와 마지막 검증 기록을 따른다. 실게임 성능 개선 완료로 표시하지 않는다.
- 배포/원격 push는 수행하지 않았다. 이후 실게임 성능 작업을 재개할 때 위 잔여 항목과 기존 미검증 UI 시나리오부터 확인한다.

아래는 최초 조사 시점의 작업 범위 기록이다.

- 생성한 파일: 이 Markdown 문서 1개.
- 게임 소스, 설정, 테스트 코드는 수정하지 않음.
- 커밋·배포·서버 설정 변경 없음.
- 후속 구현 시 각 항목의 확인/미재현/수정/회귀검증 결과를 이 문서에 갱신한다.

### 구현 체크포인트 21 — P01 TPS 리스폰 자원 유지 (2026-10-26)

- 이후 작업 범위: 계획된 코드 구현을 먼저 진행하고 실게임·다중 방 성능 측정은 일괄 검증 대기로 둔다. 변경별 타입·빌드·핵심 회귀 검사는 계속 수행한다.
- TPS 장면은 스폰 위치를 해석하는 동안에도 기존 플레이어 컴포넌트를 유지한다. 바디를 비활성화하고 시각 표시를 숨기며, 위치 결정 후 바디·모델·재질을 재사용한다. 새 생의 컨트롤러/ECS/무기 소비 이력은 재생성하고 이동·카메라·속도 상태를 초기화한다. 다른 행성의 기존 재생성 경로는 유지한다.
- dissolve은 replayKey로 기존 uniform을 초기화하여 재생하며 재질에 그래프를 다시 주입하지 않는다. 재준비 예약은 이전 취소 소유권을 유지한다.
- 검증: 실제 WebGL2/WebGPU에서 15/30/60FPS 재생 완료와 재생 전후 mask/emissive 그래프 동일성 통과. 컨트롤러 100회 정리 및 TPS 이동 초기화 회귀 통과. 실제 반복 리스폰·첫 표시·프레임 타임은 검증 대기.

### 구현 체크포인트 22 — P02 깜빡임 그래프 공유 (2026-10-26)

- 플레이어의 색상별 깜빡임 그래프를 공유하고 time/enabled/immune 값은 각 재질이 참조하는 모델별 상태 객체에 둔다. 몸·눈·하이라이트는 동일 모델 상태를 참조하고 다른 플레이어와는 독립적이다. 눈덩이의 기존 uniform 경로는 유지한다.
- WebGL2/WebGPU 픽셀 검사에서 같은 그래프를 쓰는 두 재질의 무적 상태를 교환해도 독립적으로 표시되는 것을 확인했다. 기존 dissolve 독립성도 통과했다. 실게임 입장/재입장 파이프라인 수와 FPS는 검증 대기.

### 구현 체크포인트 23 — P04 후방 패스 대상 목록 (2026-10-26)

- 매 50ms 전체 씬 순회 대신 계층 변경 이벤트로 무효화되는 후보 레지스트리를 사용한다. 장면이 그대로이면 로컬 제외 그룹·그림자·물 재질 후보만 처리하고, 중첩 추가/제거 후에는 목록을 재구성한다. 물 후보의 현재 재질과 제외 플래그는 렌더 시 다시 읽는다.
- 예외 시 상태 복원과 20Hz 갱신 주기는 유지한다. 동적 계층 등록/제거·캐시 유지 단위 검사 및 실제 WebGL2/WebGPU 후방 픽셀 회귀 통과. 추가 GPU 패스 자체는 기능상 필요하며 실게임 p95/p99 개선 폭은 검증 대기.

### 구현 체크포인트 24 — P07/P08 방별 전송·세션별 저장 순서 (2026-10-26)

- 핸들러 공통 monitor를 방별 잠금으로 분리했다. 초기 동기화·메시지·sequence 발급/전송·눈 큐 갱신이 같은 방 안에서는 직렬화되고 다른 방은 진행한다. 잠금 획득 후 소켓 멤버십을 다시 확인해 이전 방 이벤트의 잘못된 적용을 막는다.
- 인증 이후 입장/퇴장/재접속은 플레이어별 잠금으로, 등록부 transaction과 확정 캐시 반영은 세션별 잠금으로 보호한다. 서로 다른 세션의 저장소 대기는 분리하고 lease 검증은 쓰기 직전에 유지한다. 대기자까지 참조 수를 관리하여 사용이 끝난 잠금 키를 제거한다.
- latch 검사: 느린 초기 동기화 중 다른 방 메시지 완료, 같은 방 동기화 대기; 느린 transaction 중 다른 세션 입장 완료, 같은 세션 퇴장 대기 및 최종 캐시 정합성 통과. 기존 SocketHandler/SessionRegistry 검사 통과. 실제 서버 RTT·다중 방 입장 부하는 검증 대기.

### 구현 체크포인트 25 — P09 TPS 콜라이더 스트리밍 (2026-10-26)

- TPS에도 분할 생성·해제 스트림을 연결하고 스폰 계획 좌표를 별도 anchor로 전달한다. 플레이어 준비는 콜라이더 readiness를 기다리며 준비 시간은 유한하다. 이동 중에는 마지막 준비 영역 안의 백그라운드 로딩 때문에 매번 플레이어를 멈추지 않고, 큰 좌표 복구·순간이동은 새 영역 준비를 기다린다. 수류탄 위치도 추가 스트리밍 anchor에 포함한다.
- 물리 스트리밍 반경 밖의 사격 차폐를 보존하기 위해 등록된 원본 충돌 도형을 공간 인덱스로 조회한다. 실제 Rapier shape ray 결과를 조준·표면 탄착·수류탄 미리보기에 합성한다. 도형은 후보로 조회될 때 생성하고 캐시하며 파괴·복구·등록 해제를 반영한다.
- 검증: 물리 월드에 없는 600m 장애물의 1500m 사격 차폐, 정확한 shape/물리 hit 일치, 사거리 제한, 파괴/복구, 추가 anchor, 순간이동 후 해제와 쿼리 유지, cleanup 통과. 기존 hitscan 조준·차폐 검사, TypeScript·변경 파일 ESLint 통과. 실게임 콜라이더 수·초기 입장·원격 수류탄 접촉·대규모 순간이동은 검증 대기.

### 구현 체크포인트 26 — P10 적 시각 반응·체력바 갱신 (2026-10-26)

- 서버 스냅샷 적용·바디 보간·물리 목표는 매 프레임 유지하고, 반응 변형·재질 flash 갱신은 거리별 60/30/15Hz로 분리했다. 새 피격은 주기와 관계없이 즉시 시각 갱신한다.
- 체력바는 부모의 적 entity 참조를 받아 탐색을 제거하고, 숨김 상태 10Hz·표시 상태 30Hz로 갱신한다. 새 피격 이벤트는 즉시 반영한다.
- 고정 60프레임에서 물리 처리 횟수를 유지하면서 시각 처리 횟수와 피격 우선 갱신·체력바 주기 회귀 통과. TypeScript·변경 파일 ESLint 통과. 실게임 원거리 움직임과 체력바 표시 지연은 검증 대기.

### 구현 체크포인트 27 — P11 보수적 후보 재사용·부분 버퍼 갱신 (2026-10-26)

- 공간 인덱스 후보를 여유가 있는 frustum으로 구하고, 새 카메라 frustum 전체가 그 영역 안에 포함될 때만 재사용한다. 최종 개별 가시성 판정은 매번 정확한 카메라 행렬로 수행하므로 각도/시간만으로 컬링을 생략하지 않는다. 이동·투영·좌표 루트 변화로 영역을 벗어나면 즉시 후보를 갱신한다.
- 가시 인덱스가 바뀌어도 값이 달라진 행렬 슬롯만 쓰고 연속 변경 구간을 GPU upload range로 등록한다. 같은 prefix의 count 축소는 행렬 업로드 없이 처리한다.
- WebGL/WebGPU clip 규약에서 160개 이동·회전·FOV·루트 변경 시나리오를 전수 정확 판정과 비교해 일치했다. count-only 무업로드·한 슬롯 부분 업로드, 후방 성공/예외 복원과 실제 WebGL2/WebGPU 픽셀 회귀 통과. CPU/GPU 실게임 효과는 검증 대기.

### 구현 체크포인트 28 — 유지 모델의 생명별 애니메이션 초기화 (2026-10-26)

- 유지되는 모델의 애니메이션은 새 스폰 세대·좌표에서 위상, 지면 샘플, 경사, 공중/착지, 사망 자세, 얼굴 변형을 초기화한다. 이전 위치의 지면 보간이 새 스폰 위치로 이어지는 경로를 막고 재질·그래프는 그대로 유지한다.
- P11 회귀 검사에 실제 후보 캐시 재사용 카운터 검증을 추가했다. TypeScript/변경 파일 ESLint와 컬링 전수 비교·기존 런타임 CPU 회귀 검사를 수행한다. 실제 모델 리스폰 시각 검증은 일괄 실게임 검증에 포함한다.

### 이번 구현의 최종 검사와 일괄 실게임 검증 목록 (2026-10-26)

- 최종 프런트엔드 `npm.cmd run build` 통과(TypeScript + Vite). 백엔드 전체 기본 `gradlew test` 통과. opt-in 부하/외부 서비스 통합 작업은 실행하지 않았다.
- 변경 파일 ESLint, 기존 전체 runtime-cpu 검사, 기존 콜라이더 스트림 예산/readiness/hysteresis/Rapier 검사, 신규 TPS 장거리 쿼리·시각 주기·컬링 후보/부분 업로드 회귀 통과.
- 실제 Chrome WebGL2/WebGPU에서 깜빡임 상태 독립성·dissolve 재생 그래프 유지·후방 가시성/합성/복원 검사 통과. 고정 fixture 결과이며 실제 게임 전체를 검증한 것은 아니다.
- 이후 일괄 실게임 검증: (1) 리스폰 20~100회 및 같은 좌표 재스폰/실패 재시도 (2) 2인 신규 입장·다른 행성 이동·무적 독립성 (3) 후방 화면 켬/끔과 동적 나무/무기/조명 (4) 다중 방 느린 입장·재접속·눈 구독 순서와 RTT (5) 스폰/큰 위치 복구/장거리 총격/원격 수류탄·장애물 파괴·복구 (6) 원거리 적 피격·체력바·카메라 회전/FOV 변경 (7) 기존 T01~T03·ESC/Pointer Lock·Alt+Tab/멀티터치·WASM 메모리 추세.
- 계획된 코드 구현은 커밋했으며 실게임 시각 품질·상호작용·성능 결과는 검증 대기다. 원격 push·배포는 수행하지 않았다.

### 구현 체크포인트 29 — 게임 이탈 후 선택창 복귀 차단 수정 (2026-10-26)

- 실제 사망 화면의 행성 선택 복귀 경로에서, 복귀 덮개가 게임 착륙 준비 값(resourcesReady)을 기다리던 조건을 선택 미리보기 준비 값(previewReady)으로 변경했다. TPS Canvas에서 로비 Canvas로 바뀌면 착륙 자원이 없는 것이 정상인데도 덮개가 입력을 계속 차단하던 경로다.
- 실제 Chrome CSS animationend를 사용하는 회귀 검사에서 미리보기 미준비 시 덮개 유지, resourcesReady=false인 상태에서 previewReady로 공개·입력 해제, 취소 거절을 검증했다. 기존 모달 포커스·스폰 실패 복구 검사도 통과했다.
- 실제 서버에 접속한 TPS의 사망→선택→재입장 반복도 확인했으며 전체 실게임 결과는 아래 최종 기록으로 정리한다.

### 구현 체크포인트 30 — 실제 게임 셰이더 준비 중 깜빡임 상태 누락 수정 (2026-10-26)

- 실제 TPS 입장 시 발생한 THREE.TSL immune 참조 오류를 수정했다. 모델의 깜빡임 상태를 부모 layout effect에서 뒤늦게 재질에 붙이는 대신 재질 생성 props로 설치한다. 공유 그래프는 object update 시 해당 재질의 상태를 읽고 상태가 없는 준비/보조 재질은 중립값을 사용한다.
- WebGL2/WebGPU 픽셀 검사에서 플레이어별 무적 독립성과 상태 교환, 상태가 없는 재질의 무오류 렌더를 확인했다. 실제 게임 신규 입장·반복 리스폰에서도 오류 로그를 수집한다.

### 구현 체크포인트 31 — 유지 바디의 콜라이더 활성 상태 복구 (2026-10-26)

- 새 스폰의 컨트롤러가 콜라이더 참조를 인수할 때 현재 생존 상태에 맞춰 body/sensor 콜라이더의 enabled를 명시적으로 복원한다. 이전 사망·준비 effect 정리 순서에 따라 남은 비활성 상태가 새 생으로 이어지지 않게 한다.
- 실게임 리스폰 검사는 모델·재질 동일성/컨트롤러 수뿐 아니라 활성 콜라이더와 지면 아래로 떨어지지 않는 조건도 검사한다. 자동 새로고침을 끈 실제 서버 연결 환경에서 반복 검증한다.

### 구현 체크포인트 32 — Firebase 캐시 누락 시 기존 세션 입장 재시도 (2026-10-26)

- 실제 자동 배정·다중 접속 검토 중 transaction의 첫 로컬 값이 null이면 join이 즉시 SESSION_NOT_FOUND로 중단되는 경로를 확인했다. Firebase는 서버에 데이터가 있어도 초기 transaction 콜백에 캐시되지 않은 null을 줄 수 있다.
- null에 대한 도메인 오류는 값을 변경하지 않는 compare-and-set으로 서버 판정을 기다리며, 최신 서버 값으로 다시 호출되면 이전 임시 오류를 지운다. 서버가 실제 null을 확정하면 기존 도메인 오류를 반환한다. 값이 있는 상태에서의 권한/정원 오류는 즉시 중단한다.
- 캐시 null→실제 record 재시도 성공 및 실제 null 확정 시 오류 반환 테스트를 추가했고 수정 전 실패·수정 후 통과를 확인했다. 기존 등록부·SocketHandler 검사도 통과했다.
- 근거: https://firebase.google.com/docs/database/admin/save-data 의 Transaction Function is Called Multiple Times. 실제 서버의 명시적 합류·방 생성도 다시 검증한다.

### 검증 체크포인트 33 — 스폰 예외·위치 해석 타임아웃 자동화 (2026-10-26)

- 실제 R3F/Rapier에 useLocalPlayerSpawn을 마운트하여 planner 예외 처리와 빈 물리 월드의 약 24초 위치 해석 타임아웃을 검증했다. 실패 사유와 terminal 상태를 확인했다.
- 네이티브 Chrome 모달 포커스·중첩 편집기·스폰 실패 UI·선택창 덮개 회귀와 함께 통과했다. 원본은 [UI 복구 결과](performance/tps-ui-recovery.json)에 기록했다.
- 회귀 코드와 결과를 `628ddc5a`로 커밋했다. 전체 게임 검증과 고정 fixture를 구분하며, 최종 실게임 결과는 [통합 결과 문서](performance/tps-gameplay-audit-results.md)에서 정리한다.
### 검증 체크포인트 34 — 실제 서버·브라우저 일괄 검증 완료 (2026-10-26)

- 로컬 프론트엔드·Java 백엔드를 실행하고 Firebase 익명 인증·격리된 RTDB 경로로 검증했다. 원격 push는 하지 않았다.
- WebGL2: 실제 서버 승인 리스폰 100회, 모델/재질 유지, 컨트롤러 1개, 활성 콜라이더·지면 조건 통과. WASM은 최초 9,764,864 → 100회 후 9,830,400바이트(+64KiB), 재입장·실패 복구·GC 후 동일했다.
- WebGL2/WebGPU 모두 사망 화면 → 행성 선택 → TPS 재입장 2회와 실제 컨트롤러 준비 실패·재시도 복구를 통과했다. WebGPU 리스폰은 3회다.
- 네이티브 ESC·설정 리스폰·메뉴 닫힘·포인터 잠금·키보드 이동을 확인했다. 두 실제 게스트의 같은 방 입장, TPS→Snow의 다른 행성 충돌체 제거, 새 방 생성 시 첫 방 유지와 초기 동기화도 통과했다.
- Snow 최초 착륙 준비의 60초 제한 초과는 별도 실패 기록을 보존했다. 최종 실행은 실제 준비 완료 후 UI 재시도로 Snow에 진입하고 이후 방 전환까지 통과했다. 최초 준비 지연 자체는 해결 완료로 표시하지 않는다.
- 최종 WebGL2 예상하지 않은 오류 0건, 의도한 준비 실패 1건과 복구한 착륙 타임아웃 1건. WebGPU 예상하지 않은 오류 0건. 중단된 61회 시도는 100회 성공 근거에서 제외했다.
- 백엔드 기본 테스트와 opt-in 전투/성장 부하 검사 통과. 1/10/50개 방의 직렬/병렬 × 일반/과다 요청 × 3회 반복 결과를 CSV로 저장했다. 이는 실제 TCP·Firebase·WAN 동시 접속 한계 측정이 아니다.
- 프로덕션 빌드·변경 TypeScript ESLint·브라우저 실행 스크립트 구문 검사 통과. 세부 수치, 재현 명령, 실패/복구와 수동 확인 목록은 [최종 결과](performance/tps-gameplay-audit-results.md)에 기록했다.
- 실게임 실행기·브리지와 원본 결과는 `4c641bd5`로 커밋했다. 문서 정리도 별도 로컬 커밋으로 보관한다.
