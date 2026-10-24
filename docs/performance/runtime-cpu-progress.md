# 런타임 CPU 최적화 실행 기록

## 2026-10-24 · 2차 변경: 30개 변경 단위 일괄 적용

계획의 P1과 동작을 보존할 수 있는 P2 일부를 5개씩 묶어 구현했다. 아래 번호는 검증 묶음을 구분하는 변경 단위이며 계획의 44개 항목을 모두 완료했다는 의미가 아니다. 실게임 CPU/GPU baseline과 실제 브라우저 시각 검증은 아직 수행하지 않았다.

| 묶음 | 번호 | 계획 항목 | 적용한 변경 |
| --- | ---: | --- | --- |
| 1 | 1 | S01 | bounds가 겹치는 64 단위 3D 셀 등록, 큰 bounds 별도 집합, 활성 collider 집합, 16 단위 여유 반경의 후보 재사용, 정지·처리 완료 프레임 즉시 반환 |
| 1 | 2 | T03 | 스코프 OFF 약점 marker count만 해제, 빈 matrix 업로드 제거, 활성 범위 업로드 |
| 1 | 3 | T03 | 적 탄환 seen Set 재사용, impact 배열 제자리 압축, 빈 batch 업로드 제거 |
| 1 | 4 | T03 | 드론 phase 캐시·seen Set 재사용, 빈 업로드 제거, registry 만료/삭제 유지 |
| 1 | 5 | E03 | 드롭 phase/up/기본 회전/색상 캐시, 변경 시 색상 반영, 사용하던 tail만 숨김, 빈 프레임 휴면 |
| 2 | 6 | U01 | Hud의 전체 PlayerStats 구독을 health/mana/stamina selector로 제한 |
| 2 | 7 | U03 | WeaponHud 빈 탄약 경고를 rAF React 갱신에서 단일 만료 timer로 변경 |
| 2 | 8 | V02 | 무기 FX 빈 batch 휴면·활성 범위 업로드, 다음 만료 시각까지 store 전체 만료 검색 생략 |
| 2 | 9 | E03 | 드롭 retry 집합을 items 참조 변경 때만 정리, 빈 목록의 player query 생략, 제곱 거리 판정 |
| 2 | 10 | E03 | 필드 아이템의 빈 matrix 업로드 제거와 실제 표시 범위 업로드 |
| 3 | 11 | Q03 | 사용자가 없는 조준점 DOM 조회 생략, rect 변경 감지 캐시, 발사 입력에서는 즉시 rect 재확인 |
| 3 | 12 | Q04 | 수류탄 예측 결과 소유자별 Vector3 pool과 Rapier Ray 재사용; 예측 호출 빈도와 물리 쿼리 의미 유지 |
| 3 | 13 | E02 | stun/fade 종료 후 root 위치·scale 쓰기 휴면, 재활성화 조건 유지 |
| 3 | 14 | V03 | Ember 잎의 biome noise 조회를 최대 100ms/이동 1 단위 기준으로 제한 |
| 3 | 15 | U01 | 나침반 heading은 DOM transform/text로 갱신, marker 10Hz·같은 표시 결과 React 발행 생략 |
| 4 | 16 | V01 | repo 소유 Vite adapter로 수명 종료 VFX update/compute 휴면, spawn 즉시 재활성화, trail 시스템은 기존 update 유지 |
| 4 | 17 | Q02 | TerrainSurfaceIndex sampleInto·후보 Set 재사용·가중치 중복 계산 제거, PlayerBiomeTracker 전체 mesh raycast 대체 |
| 4 | 18 | S02 | 지형 threshold 사전 계산, 정지 anchor 결과 재사용, 불필요한 retain 정렬 제거, 스폰 인계 후 초기 anchor 해제 |
| 4 | 19 | N02 | TS/Java brush의 확실한 hardness 내부에서 acos 생략, 이미 복원/제거된 texel의 불필요한 수학 계산 생략 |
| 4 | 20 | R02 | 동일 camera pose/projection·행성 root·terrain attribute revision·draw range의 물 depth map 재사용 |
| 5 | 21 | Q06 | Rapier 활성 dynamic body 집합으로 중력 범위 제한, sleeping body를 중력만으로 깨우지 않음, 중력 설정 변경 시 wake |
| 5 | 22 | U01/T01 | 무기·투척 HUD의 동일 snapshot 발행 생략, 표시용 gauge/reload 값만 1% 단위 양자화; 전투 상태는 즉시 반영 |
| 5 | 23 | U01 | 좌표 표시를 10Hz 정수 좌표 읽기로 분리해 고빈도 store 구독 제거 |
| 5 | 24 | U03 | Crosshair의 hit/empty 만료 React 갱신을 rAF 반복에서 만료 timer로 변경; CSS hit animation 유지 |
| 5 | 25 | V03 | frost overlay의 CSS 변경 감지, resize dirty 처리, 정적 WebGL draw 생략, 숨김/정지 상태 작업 제한 |
| 6 | 26 | Q02/A05 | 로컬 절차 애니메이션의 surface query를 소유자별 Ray/출력 Vector 재사용 API로 전환 |
| 6 | 27 | T02 | 동기 ADS/beam/발사 구간 내 동일 ray/range/world/excludeBody만 공유, 구간 종료 즉시 폐기, cast/cache/mesh 카운터 추가 |
| 6 | 28 | N03 | 원격 restore는 CPU 눈 상태를 즉시 반영하고 visual flush만 다음 기존 snow update로 합침; 큐 상한·순서 유지 |
| 6 | 29 | T03/A05 | 적 탄환 feed의 프레임별 snapshot 객체·빈 impact 배열 할당 제거 |
| 6 | 30 | B03 | 불변 적/아이템 snapshot 목록에 한해 중간 convertValue 제거, 기존 envelope sequence·generation 및 wire 좌표 반올림 유지 |

### 경계와 보존한 계약

- S01의 진입/해제 거리 140/200, 프레임당 생성·삭제 8개/2ms, 가까운 후보 우선 및 준비 완료 반환 계약을 유지했다. 전체 등록 수와 후보·활성 수는 별도 카운터로 표시한다. **고밀도 셀의 후보 검색 자체에 작업 예산을 적용하거나 미준비 상황에서 simulation을 제어하는 후속 설계는 아직 미완료**다. 정지 최적화와 주변 후보 축소를 전체 S01 완료로 보고하지 않는다.
- DropItemInstances는 기존 고정 capacity와 draw/material 수명을 유지한다. count=0 전환을 새로 도입하지 않고 직전 활성 tail만 숨겨 pipeline 수명 변경을 피했다.
- TPS의 movement/input/camera/hitscan/held weapon/PlayerRenderer priority를 바꾸지 않았다. 조준 cache는 Rapier·기본 적 animation 이후의 동일한 **동기 hitscan callback** 안에서만 유효하고, feedback 처리 전에 폐기한다. camera 원점과 총구 표시의 구분, spread ray, 서로 다른 range는 유지한다. cache 내에서 target pose나 physics를 바꾸는 소비자를 나중에 추가하면 명시적인 invalidate가 필요하다. T01의 실제 입력→화면 지연 측정과 revision overlay는 별도 미완료다.
- 수류탄은 매번 현재 물리 상태로 예측한다. 이번 Q04는 할당 재사용 부분이며 낮은 Hz의 예측 cache는 적용하지 않았다.
- VFX는 `node_modules`를 수정하지 않았다. [adapter](../../frontend/src/features/graphic/effects/vfxDormancy.ts)와 [Vite 연결](../../frontend/build/vfxDormancyPlugin.ts)을 저장소에 두고 설치된 r3f-vfx 0.6.0/core-vfx 0.5.0의 정확한 연결 지점을 검사한다. 해당 모듈의 두 연결 지점이 달라지면 빌드가 실패하도록 했다. 개발 서버의 `?v=...` URL도 처리한다. 초기 빈 시스템은 update를 시작하지 않고, 기존/방출 입자는 최대 lifetime과 최종 정리 update 이후 휴면한다. unknown lifetime은 계속 실행하고, trail 시스템은 휴면 대상에서 제외한다. `VITE_VFX_DORMANCY=0`으로 개발 서버/빌드의 adapter를 끌 수 있다.
- 지형 anchor는 스폰 ready 상태에서 플레이어가 초기 준비 범위에 도달한 것을 확인한 뒤 인계한다. tile mount/ready 변화도 cache를 무효화하므로 늦게 준비된 먼 collider가 정지 cache 때문에 남지 않는다.
- 물 depth cache는 target/scene 교체와 준비용 렌더에서도 무효화한다. 카메라/지형 변화에서는 다시 그리며, 그림자 cadence나 카메라 행렬 재사용 정책을 바꾸지 않았다.
- 중력 테스트에서 Rapier의 collider 제거 wake는 **다음 physics step**에서 반영되는 것을 확인했다. 지지 제거 후 낙하·외력 wake·중력 강도 변경 wake를 검증했다. 물리 step Hz와 callback 순서는 유지했다.
- 서버의 일반 map/JsonNode/가변 payload는 기존 convertValue 경로에 남겼다. immutable record 목록으로 확정되는 적·아이템 전송만 명시적인 wireSnapshot 경로를 사용한다.

### 검증 결과와 실행 방법

빌드/ESLint는 최적화 5개 단위의 6개 묶음에서 실행했다. 발견한 lint 형식·VFX 타입·개발 URL 연결 문제와 서버 map 적용 범위를 보완하고 마지막 통합 상태를 재검증했다. ESLint 범위는 이번에 변경/추가한 TS/TSX 파일이다.

- `frontend`: `npm run build`, 변경 TS/TSX ESLint, `npm run test:cpu-profiler`, `npm run test:runtime-cpu` 통과.
- `frontend`: `npm run test:runtime-vfx-dev`는 localhost Vite HTTP 응답으로 adapter 및 helper 변환을 확인한다. 실제 GPU 효과 렌더 테스트는 아니다.
- 기존 회귀 16종 통과: object collider stream, terrain surface index, snowball ground, large snowball contact, jump support, knockback ground, ice plate collision, trail terrain clipping, snow network sync, snow depth compute, hitscan aim, weapon FX, augments, combat authority, graphics settings, network activity.
- 지형 비교 1,500개 샘플: 누락 0, biome 불일치 0, 최대 위치 오차 약 `2.42e-13`. 전체 mesh raycast와 기존 index 기준을 비교했으며 실제 브라우저 장면 시각 검증은 아니다.
- `backend`: JDK 21로 `gradlew.bat test --tests '*DedicatedSocketHandlerTest' --tests '*SnowWorldStateTest' --tests '*CombatAuthorityTest' --tests '*WorldStateDeltaTest' --tests '*ActivityLeasesTest' --offline --console=plain` 통과, 총 40개 테스트/실패 0. wireSnapshot JSON 동등성과 `1e-4` 좌표 반올림 검증 추가. 기존 SnowWorldState golden 결과도 유지했다.
- 이전 1차 실행의 network activity timeout은 샌드박스 밖 localhost 재실행에서 통과했다. Gradle도 사용자 캐시 접근과 명시적인 JDK 21 설정 후 검증했다.
- 기존 Rapier init deprecation 및 headless AudioManager 미준비 경고는 테스트에 출력됐으나 위 기능 회귀는 통과했다.

### 분리 벤치마크

`node docs/performance/compare-collider-stream.mjs`로 HEAD `b988817`의 이전 구현과 현재 구현을 같은 프로세스에서 비교했다. 기존 audit/inventory 결과를 덮어쓰지 않고 [새 JSON](collider-stream-comparison.json)에 저장한다. Node v22.17.0, 반지름 500의 균등 구면 배치, 정지 anchor, 생성·삭제 no-op 조건에서 collider 준비를 완료한 뒤 예열 150회/측정 500회를 수행했다.

| 등록 수 | 이전 update p95 | 현재 update p95 | 현재 후보/활성 | 정지 검색 횟수 |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 0.2431ms | <0.001ms | 53 / 20 | 1 |
| 5,000 | 1.1284ms | <0.001ms | 253 / 101 | 1 |
| 10,000 | 2.0011ms | <0.001ms | 504 / 202 | 1 |
| 25,000 | 2.2803ms | <0.001ms | 1,264 / 504 | 1 |

현재 값은 빠른 반환 경로라 측정 시계의 분해능 부근이다. 이 수치는 실제 게임의 등록 수·Rapier 생성 비용·이동·GPU·전체 CPU 개선량을 뜻하지 않는다. 공간 index의 등록 비용과 메모리도 실게임에서 별도로 확인해야 한다.

### 아직 적용하지 않은 구조 변경

M02/T01 실게임 baseline·입력 지연과 WebGPU/WebGL 시각 품질, M01의 완전한 physics bridge/비동기 제출 계측은 남아 있다. 그림자 cadence·후처리 graph, 원격 ground probe LOD, 적 ray 후보의 공간 index, 얼음 worker/장거리 chunk 수명, 눈 refill/snapshot worker·footprint, 대규모 culling/LOD/시뮬레이션 단계 재배치, 중앙 이름표 projection, 서버 BVH·room executor/AOI는 코드 변경 범위·권한/충돌/시각 회귀가 큰 후속 항목으로 유지한다. 계획의 채택 조건에 따라 현재 통합 상태를 먼저 측정한 뒤 필요한 항목을 선택해야 한다.

## 2026-10-24 · 1차 변경: M01 계측 기반

[실행 계획](../runtime-cpu-optimization-plan.md)의 순서 0부터 착수했다. 이번 변경은 M01의 일부이며, M02의 실게임 baseline과 T01의 TPS pose 계약 검증은 아직 완료하지 않았다. CPU 개선량을 측정한 결과가 아니다.

### 적용 내용

- Scene Monitor의 Render setup을 실제 `Render + post` 동기 scope에서 직접 계산한다. 그 scope에 중첩된 renderer 호출만 제외하므로 우선순위 -2의 물 깊이 패스가 잘못 차감되지 않는다.
- 기존 renderer 자체 시간과 draw 집계를 유지하고, 별도의 `… inclusive` scope로 부모/자식 포함 시간과 self 시간을 기록한다. self는 **계측된 동기 자식 scope만 제외**한 값이다. legacy `recordCpuSection` 구간은 부모 관계를 추정하지 않고 `selfMs: null`로 남긴다.
- 프레임 ID, 구간별 합계·호출 수·호출 최대값, 프레임별 카운터를 캡처한다. 실행하지 않은 프레임의 0을 포함한 p95와 실제 계측 호출의 p95·최대값을 구분한다. 호출 수는 `recordCpuSection` 또는 scope의 실행 횟수이며 내부의 개별 물리 쿼리 횟수와 다를 수 있다.
- `NetworkEventDrainer`의 상태 반영 비용을 `Network apply`로 분리하고, 조기 반환과 예외 경로에서도 scope를 닫는다. 실행 순서는 변경하지 않는다.
- 프레임 밖 동기 scope 및 명시적인 외부 작업을 별도 이벤트 타임라인에 저장한다. Scene Monitor의 통계 집계 비용도 이 타임라인에 기록한다. 프레임 밖 이벤트를 R3F CPU 합계에 더하지 않는다.
- CPU p50/p95/p99/max 표시와 최근 60초 JSON 저장 버튼을 추가한다. 브라우저·렌더러 backend·해상도·DPR·현재 scene·현재 그래픽 적용 상태·수신된 EnemyBalance·마지막 모니터 통계를 메타데이터로 첨부한다. 이 설정들은 내보내기 시점의 값이며 60초 동안의 설정 변경 이력이 아니다.

### 캡처 사용 및 해석

1. 프로덕션 빌드에서 Scene Monitor를 켜고 측정 경로를 실행한다.
2. `최근 60초 CPU JSON 저장`을 누른다.
3. `frames`의 `cpuMs`는 R3F 동기 프레임 구간이며 GPU 완료 시간이나 OS CPU 점유율이 아니다. `sections`는 서로 중첩될 수 있으므로 모두 합산하지 않는다.
4. `events`는 `performance.timeOrigin`을 기준으로 한 `startedAt`, 실행 시간, 부모 이름, frame ID를 포함한다. 프레임 밖 작업의 frame ID는 null이다. 비동기 작업의 await 대기 시간을 CPU 시간으로 기록하지 않는다.
5. 저빈도 스파이크는 구간별 `calls`와 `callMaxMs`, 이벤트 타임라인을 함께 확인한다. UI의 호출 p95는 최근 약 0.5초의 실행 호출 기준이며 캡처 전체 60초의 호출 p95가 아니다.

저장 상한은 프레임 20,000개, scope/작업 이벤트 30,000개다. 구간별 집계 표본도 최근 8,192개로 제한한다. 내보내기는 최근 60초만 포함하며, 이벤트가 많은 경우 개수 상한 때문에 보존 시간이 더 짧을 수 있다. UI 통계 읽기는 캡처를 소모하지 않지만 모니터 OFF/재활성화는 이전 세션 기록을 초기화한다. 내보내기/모니터 자체의 할당 및 관측 비용은 M02의 ON/OFF 비교에서 확인해야 한다.

### 검증 결과

- `frontend`에서 `npm run test:cpu-profiler`: 통과. 중첩 시간, 호출/프레임 분포 차이, 외부 작업 격리, 보존 시간, ring 상한·순서, 세션 초기화, 물 depth/post 경계, shadow 중첩 및 draw 집계, 렌더 예외 후 정리를 확인했다. 렌더 검증은 mock renderer를 사용하며 실제 GPU 렌더 검증이 아니다.
- 변경한 TS/TSX 7개 파일의 ESLint: 통과.
- `npm run build`: TypeScript 및 Vite 프로덕션 빌드 통과.
- `_test-network-activity.mjs`: 두 번 실행 모두 로컬 Socket.IO 연결/이벤트 대기 단계의 3초 제한에서 `AbortError`로 종료. 회귀 통과로 간주하지 않는다. 이 테스트는 변경한 drainer 컴포넌트를 직접 실행하지 않는다. 타임아웃 원인은 추가 확인이 필요하다.
- 실브라우저 조작, Snow/Ember 성능 baseline, 실제 WebGPU/WebGL 패스 및 TPS 조작감은 미검증이다.

### 남은 순서 0과 다음 변경

- M01 후속: Rapier bridge·충돌 이벤트 전체 경계, 별도 DOM rAF·소켓 처리·await 이후 VFX compute 제출의 실제 호출 지점 계측, 필수 쿼리/업로드 카운터 보강.
- 설치된 react-three/rapier의 `afterStepCallbacks` 뒤에 rigid body → mesh 동기화와 collision event drain이 실행되는 것을 확인했다. 기존 `Physics step window`는 hook 사이 구간이며 전체 물리 비용이 아니다. 모니터 라벨을 `Physics step hooks only`로 명시했다. priority 0 전체도 다른 콜백을 포함하므로 bridge 자체 시간으로 보고하지 않는다.
- M02: 계획의 예열 30초·측정 60초·3회 이상 반복과 모니터 ON/OFF 비교, 하드웨어·전원 모드·실제 전투 부하 기록. 위 JSON만으로 하드웨어나 GPU p95 등 모든 조건이 자동 수집되지는 않는다.
- T01: 입력 소비, 카메라/몸체/총구 pose revision 및 전환 시나리오 검증. 현재 priority는 유지했다.
- 첫 실제 비용 축소 대상은 순서 1의 S01 정적 콜라이더 공간 index·active set이다. 기존 준비 완료 반환값·생성 예산·파괴/복구·순간이동·큰 bounds 동작을 회귀 기준으로 유지한다.
