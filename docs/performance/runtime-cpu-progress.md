# 런타임 CPU 최적화 실행 기록

## 2026-10-24 · 4차 변경: 잔여 구현 25개와 통합 회귀

이번 실행은 아래 25개 변경 단위를 5개씩 묶어 구현·빌드·변경 TS/TSX ESLint로 확인했다. 타입·lint 오류 및 통합 회귀의 비동기 완료 대기를 보완한 후 통합 상태를 다시 검증했다. 아래는 구현한 범위이며, 계획 전체의 실게임 종료 기준까지 완료했다는 의미는 아니다.

### 변경 내역 — 기능별 한 줄

- S01: 활성 collider 제거 순회도 512개·2ms·생성/삭제 8개 예산 안에서 이어서 처리해 큰 활성 집합의 단일 프레임 전체 순회 제거.
- S03: 얼음 source chunk를 정적 sphere BVH로 조회해 초기 anchor와 10Hz 런타임 검색의 전체 source 순회 축소.
- S03: 초기 collider 준비와 player spawn ready를 확인한 뒤 초기 pin을 인계하고, 실제 카메라·수면 body 지지 범위 기반 residency 유지.
- N04: 지형 triangle out-parameter, polygon·교차점·barycentric·출력 정점 scratch를 재사용하고 동기 복사 소비자만 borrowed output 사용.
- E02: 원격 플레이어 시각 애니메이션만 거리 60/120 기준 30/15Hz로 낮추고 사망 애니메이션·네트워크·물리·적 exact aim pose 유지.
- U02: 이름표·체력바 DOM 투영을 canvas별 after-render registry로 모으고 실제 변화 시에만 transform/display 기록.
- N01: WebGPU/WebGL 전체 snow refresh를 2ms·행 개수 예산으로 나누고, 처리 중 새 brush 행 재무효화·연속 refresh의 recenter starvation 방지·완료 후 최신 projection 재시작 보장.
- Q07: 원격 눈덩이의 정확 ground probe를 위치·반경·collider 집합/pose/shape/groups/활성 상태가 같을 때만 재사용하고 AABB 후보 조회 유지.
- N03: 1MiB snapshot byte 비교를 64KiB 작업으로 분할하고 epoch 취소·비교 중 store revision 변경·최신 revision 재확인 보강.
- R02: 닫힌 행성 지형의 보수적인 내부 구와 chunk occludee point로 물 depth horizon 후보를 축소하고 geometry 변경 시 전체 후보 복귀.
- R04: 128개 이상 main-view instance에 정적 bounds BVH를 생성해 frustum 후보를 줄이고 shadow proxy는 메인 frustum으로 제거하지 않음.
- R05: Snow 렌더 LOD에 FOV·zoom·viewport 높이 비례 기준과 15% 강등 hysteresis를 추가하고 근접 512 detail·물리·기존 최대 거리 유지.
- R06: 변하지 않는 물·얼음·언덕 mesh의 local matrix 조합을 끄고 부모의 world transform 갱신 유지.
- B01: room별 중복 없는 bounded worker 실행과 전체 128개 대기 상한을 추가하고 generation/sequence 발급·전송 monitor 유지.
- N05: 언덕의 높이만 바뀔 때 단위 높이 template로 기존 position·height buffer를 갱신하고 normals·bounds 재계산.
- M01: renderer.compute 자체의 동기 제출을 계측해 await 이후 호출도 포착하고 GPU 대기 시간을 CPU scope에 포함하지 않음.
- T01: 기존 move/look/weapon input→render-submit 지연 gauge를 Scene Monitor에 노출하고 GPU 표시 지연과 구분.
- S02: 기존 한 타일씩 예약하는 정책 안에서 native fixed body/trimesh 생성·해제로 Rapier React wrapper 구성 축소.
- N03: 변경 snapshot의 chunk 집합과 현재/다음 snow projection의 보수적인 angular footprint를 비교해 원거리 GPU refresh 생략.
- A05: 오디오 수동 stop·자연 종료에서 source/gain 연결과 active ownership을 정리하고 stopAll 이전 pending decode 재생 취소.
- R03: 로비/preview에서 사용하지 않는 celestial pass와 cloud-mask MRT attachment를 제거하고 게임 진입 준비 시 재구성.
- R01: shadow map 갱신 중지 시 CSM updateBefore도 멈춰 cascade light/camera 좌표를 함께 유지.
- R04: root만 회전하는 경우에도 instance 후보 캐시가 무효화되도록 root transform을 projection cache 키에 포함.
- Q07: collider stamp의 숫자 buffer를 재사용하고 shape 캐시 외의 실제 Rapier 치수 getter로 형상 변경 무효화 확인.
- M01: long task·long animation frame·강제 style/layout 관측을 별도 브라우저 이벤트로 기록하고 monitor 종료 시 observer 해제.

### 검증

- 클라이언트: 최적화 5개 단위 빌드/변경 TS·TSX ESLint 5묶음과 수리 후 통합 재검증; 최종 빌드 및 변경·추가 TypeScript 48파일 ESLint 통과.
- CPU profiler·runtime CPU 5개 스크립트·기존 통합 회귀 16종·Socket.IO network activity·Vite 개발 변환 통과.
- 공간 색인: sphere/frustum brute-force 동등성, 4,096개 instance의 카메라/root 회전 100조건 동등성 확인.
- 물 depth: 내부/외부 카메라와 root 회전 40조건에서 원래 전체 지형 raycast의 nearest hit와 동일하고 geometry 변경 시 전체 후보 복귀 확인.
- Snow: dirty-row 재무효화/2ms 예산, snapshot 비교 취소·revision 경쟁, projection footprint 표본 약 19,000개, borrowed clipping 반복 storage 상한 확인.
- 원격 ground cache: 실제 Rapier collider 치수·pose·동일 개수 collider 교체 후 exact 경로와 동등성 확인.
- 실제 Chrome WebGPU와 강제 WebGL: 물·VFX·분할 snow refresh·동시 brush·recenter, cloud material을 포함한 MRT 유무 픽셀 동등성 및 pass 20회 전환 확인.
- 실제 R3F/Rapier: 준비 gate의 정지/재개, 중앙 이름표 정지 시 무변경·부모 숨김/복원·투영/해제, native terrain collider 20회 생성/해제 확인.
- 실제 Web Audio: stop/replay/end 20회, pending decode 후 stopAll 취소 확인.
- 서버: 전체 일반 테스트 203개/실패 0/skip 0, 별도 combatLoad 2개/실패 0; room 중복/queue 상한·느린 room 격리·hit→snapshot 순서 확인.
- 브라우저 장면은 32×32의 기능 회귀 fixture이며 실제 프로덕션 게임 baseline·육안 품질·10분 장거리 다인 측정을 대신하지 않음.

### 서버 실행 방식 A/B

[원본 CSV](room-flush-comparison.csv)는 동일한 신규 handler·JSON 직렬화 경로에서 room tick 실행만 직렬/병렬로 전환한 in-process 비교다. TCP·Firebase·실제 브라우저·이전 Git 커밋과의 전체 성능 비교는 포함하지 않는다. JDK 21 / Windows / 작업자 최대 4개, room당 플레이어 4명·적 16개 이상, 각 조건 예열 50 tick·측정 300 tick, 순서를 교대해 3회 반복했다. 이 실행의 첫 반복에는 프런트 빌드 등 다른 작업도 진행돼 전용 무부하 장비의 측정으로 해석하지 않는다.

- 50 room 일반 사격 flush p95: 직렬 21.445~25.696ms, 병렬 7.779~7.904ms.
- 50 room 과다 요청 flush p95: 직렬 21.952~23.264ms, 병렬 7.595~8.622ms.
- 모든 조건에서 pending damage/death 0, 권한·예산 보존; 1 room은 worker 전달 오버헤드가 있어 모든 규모에서의 CPU 절감으로 일반화하지 않음.
- 기본은 병렬이며 JVM 옵션 `-Dplanet.runtime.parallelRooms=false`로 동일 코드의 직렬 경로와 재비교 가능.

### 남은 검증·미채택 구조 변경 — 기능별 한 줄

- M02: Snow/Ember 프로덕션의 동일 입력 30초 예열/60초×3회·인원·품질·전원 모드·모니터 ON/OFF CPU/GPU baseline은 미수행으로 유지.
- T01/A05: 실제 ADS·스코프·레이저·대시 표시 지연과 10분 장거리/실제 장면 20회 전환은 fixture 회귀와 별도로 미검증.
- R01: 활동 중 cascade 20/5Hz cadence는 움직이는 caster·바람·태양·texel 이동 무효화와 품질 A/B가 없어 미채택.
- Q05/A03: fixed simulation Hz·보간·catch-up은 이동/물리/카메라 입력 계약을 바꾸므로 현행 가변 step 유지 및 미채택.
- B01/B03: 전송 monitor 제거와 player/enemy/item AOI·binary protocol은 전 채널 sequence·presentation exit·재진입 복구 계약과 실제 전송 병목 근거가 없어 미채택.
- B04: AI 이웃 cell/갱신 Hz 변경은 현재 enemy cap에서 계측한 부하와 권한 테스트를 기준으로 조건부 항목이며 현재 tick 의미 유지.
- R02/R05/N05: 대체 bathymetry, geometry 오차 기반 LOD·seam/morph 재설계, 임의 형태 변형의 부분 정점 갱신은 이번 보수적인 후보/전환/높이 갱신과 구분해 미채택.
- M01: 위 observer는 GC 원인을 분석하지 않으며 renderer 내부 전체 CPU·패스별 GPU 원인 분석에는 실제 게임의 브라우저 trace가 추가로 필요.

계획의 “실측으로 필요성이 확인된 큰 구조 변경만 진행” 및 “correctness·입력 지연·GPU·메모리 퇴행이 없으면 채택” 조건을 보존했다. 미채택·미검증을 완료로 바꾸거나 전체 CPU 절감량을 합산하지 않았다.


## 2026-10-24 · 3차 변경: 후속 15개 변경 단위

앞선 2차 기록의 미완료 항목 중 아래 후속 작업을 추가했다. 5개 단위의 세 묶음에서 빌드·변경 TS/TSX ESLint를 실행했고, 발견한 타입·lint·worker 수명·캐시 무효화 문제를 보완한 뒤 통합 상태를 다시 검사했다. 계획의 모든 구조 변경이나 실게임 성능 목표를 완료했다는 의미는 아니다. 아래 최신 기록을 과거의 미구현 설명보다 우선한다.

### 변경 내역 — 기능별 한 줄

- 묶음 1 / S02: 지형 tile 방향 BVH로 이동 중 후보를 축소하고 기존 cap 판정·거리·가까운 순서·fallback 보존.
- 묶음 1 / M01 물리: 설치 Rapier의 실제 step·body→mesh bridge·충돌/힘 이벤트·전체 callback을 예외 안전 scope로 분리.
- 묶음 1 / M01 VFX: await 뒤 재진입하는 각 computeAsync 호출의 동기 제출과 WebGL CPU simulation을 별도 계측.
- 묶음 1 / Q01: 눈덩이 ground probe 호출·반복 횟수와 점프 support cast 카운터 추가.
- 묶음 1 / R02: 실제 수면 chunk bounds의 보수적 frustum 판정으로 화면에 기여하지 않는 물 depth pass 생략.
- 묶음 2 / B01: 서버 tile 삼각형 BVH와 slab pruning을 추가하고 원래 hit 수식·동일 거리 우선순위·structure 판정 보존.
- 묶음 2 / N05: reward/revision/bitset 변경에서 형태가 같은 눈 언덕 geometry 재생성 생략 및 교체·해제 시 dispose 보완.
- 묶음 2 / S03 생성: 초기 anchor와 런타임 얼음 생성을 재사용 worker로 이동하고 요청 하나·취소·epoch·원본 버퍼 소유권 보존.
- 묶음 2 / N04: 눈 자국별 center/축/중점/후보 Set/surface sample scratch 재사용; 외부에 전달하는 정점은 독립 유지.
- 묶음 2 / M01 외부 작업: Socket.IO 실제 dispatch와 별도 DOM frost rAF를 scope로 계측하고 예외·조기 반환에서 정리.
- 묶음 3 / S01: 셀·중복 후보 검색을 프레임당 512개 및 2ms로 제한하고 정렬 대신 heap 사용, 미준비 시 이동·Rapier step 보류.
- 묶음 3 / S03 수명: 먼 얼음 mesh/collider 해제와 소유 geometry dispose를 추가하고 모든 non-fixed body의 지지 영역 보존.
- 묶음 3 / Q04: 같은 투척 입력·주변 collider pose/shape/구성에서 예측을 50ms까지 재사용하고 입력·장애물 변경 즉시 재계산.
- 묶음 3 / Q03: 동기 조준 batch마다 최신 모델 bounds BVH를 한 번 구성해 ray 후보를 줄이고 원래 ECS hit 순서 보존.
- 묶음 3 / T01: look/move/weapon 입력·body/camera/aim/muzzle pose revision 및 input→render-submit marker를 캡처에 추가.

### 보존 조건과 적용 한계

- S01의 `update()`는 검색 중에도 false를 반환하며 모든 필수 후보가 준비된 뒤 true를 반환한다. 등록/해제/파괴/복구/순간이동은 진행 중 작업을 무효화한다. 후보 원소뿐 아니라 비어 있는 셀과 중복 방문도 검색 상한에 포함한다. 활성화된 항목은 재검색에서 제외하므로 이미 준비된 고밀도 셀의 작은 이동 때문에 다시 여러 프레임 대기하지 않는다.
- S01 생성·제거 상한 8개와 원래 140/200 거리 및 2ms 예산을 유지한다. 개별 collider 생성 한 건을 중간에 선점하지는 못한다. 활성 collider 제거 확인의 전체 비용까지 작업량 상한을 보장한 것은 아니다. collider 준비 대기는 world별 owner 집합으로 관리하고 해제 시 blocker를 제거한다. 정지 중 낙하/점프 속도를 초기화하지 않는다.
- 물리 준비 gate는 simulation callback·로컬 movement·무기 입력 소비/물리 쿼리·중력 impulse를 함께 보류한다. 준비 후 저장된 입력 sequence를 소비하므로 대기 중 단발 입력을 잃지 않으며, 대기 시간만큼 중력 impulse를 누적하지 않는다. 기존 frame priority와 가변 step Hz는 유지한다. 실제 R3F/Rapier provider에서 정지·재개를 검증했다. 원격 authoritative 시간이나 네트워크 수신을 멈추는 정책은 아니다.
- 얼음 런타임 worker는 한 renderer에서 한 요청만 진행한다. source 교체·anchor 변경·unmount에서 미완료 worker를 종료하고 오래된 결과를 버린다. 런타임 생성 소유 geometry만 해제하며 preview의 공유 cache는 해제하지 않는다. 생성할 청크 탐색은 10Hz로 제한했다.
- 얼음 residency는 카메라 반경 305와 non-fixed collider의 실제 pose/보수적 shape radius+205를 보존한다. 수면 body도 포함하며 알 수 없는 shape는 전체 보존으로 처리한다. 초기 스폰 필수 청크는 pin으로 유지한다. 따라서 임의의 mesh 개수 cap보다 지지 안전을 우선하며, 다수 동적 물체가 행성 전체에 흩어진 경우 고정 개수 상한을 약속하지 않는다.
- 수류탄 cache는 미리보기만 변경한다. 발사/폭발 권한과 실제 투척 kinematics는 그대로다. 입력이 매 프레임 달라지면 즉시 재예측하므로 모든 상황에서 20Hz로 제한하는 방식은 아니다. 기존 경로 AABB의 후보 handle·pose·shape·groups·활성 상태를 다시 확인해 동적 장애물과 같은 개수의 collider 교체를 무효화한다.
- 적 공간 index는 동일한 동기 aim batch 안에서만 유지한다. skinned/instanced bounds도 갱신하고 batch 종료/명시적 invalidate에서 폐기한다. broad bounds로 exact mesh hit 자체를 대체하지 않는다.
- `marker` 이벤트는 elapsed/self=0인 상태/지연 데이터이며 CPU section 합계에 넣지 않는다. input→render-submit은 최신 소비 입력의 CPU 제출 지연이며 GPU 완료·스캔아웃·실제 화면 지연 측정이 아니다. Debug 표시 UI와 별도 입력 재현 시나리오 검증은 남아 있다.
- 패키지 파일은 수정하지 않았다. Rapier/core-vfx/Socket.IO adapter는 저장소 Vite plugin에서 설치 버전의 연결 지점을 확인하고 달라지면 실패한다. 개발 prebundle에서 해당 패키지를 제외해 개발·빌드 모두 같은 경계를 사용한다. async computeAsync 내부의 await 뒤 renderer 자체 CPU 전부를 잡는다는 의미는 아니며 호출의 동기 prefix만 계측한다.

### 검증 결과

- 개발 서버 후속 수정: `socket.io-client` 제외로 하위 CommonJS `debug`의 default export 변환이 빠지는 오류를 실제 Chrome에서 재현했고, `optimizeDeps.include`에 `socket.io-client > debug`를 추가해 해결했다. 브라우저 회귀에 실제 Socket.IO import·dispatch·계측 확인을 추가했다.
- `npm run build`와 모든 변경·추가 TS/TSX ESLint 통과; 최적화 5개마다 세 묶음으로 검사하고 수리 후 최종 통합 재검증.
- `npm run test:cpu-profiler`, `npm run test:runtime-cpu` 통과; 신규 followups에는 지형 후보 300조건 동등성, 고밀도 3,000개 예산/작은 이동, 준비 owner, 얼음 eviction/취소, 실제 Rapier 기반 수류탄 무효화, aim 후보, marker/session 검증 포함.
- 기존 클라이언트 회귀 15종(object stream, surface index, snowball ground, large contact, jump, knockback, ice, trail, snow sync, snow depth, hitscan, FX, augments, authority, graphics) 및 신규 followups로 총 16종 통과; Socket.IO network activity 별도 통과.
- `npm run test:runtime-vfx-dev` 통과; 개발 서버의 VFX/Rapier/core-vfx/Socket.IO 실제 HTTP 변환 및 helper 연결 확인.
- `npm run test:runtime-cpu-browser` 통과; 실제 Chrome WebGPU 및 강제 WebGL에서 물 shader/depth/cache/화면 밖 판정과 실제 VFX CPU/GPU 휴면·재활성화 검증.
- 같은 브라우저에서 실제 worker 생성 결과와 동기 얼음 geometry의 모든 position 성분 일치 및 원본 terrain buffer 미분리 확인; 실제 R3F/Rapier mount에서 준비 gate의 step 정지·재개와 네 계측 경계 확인.
- 브라우저 검증 환경: Windows / HeadlessChrome 155 / WebGPU nvidia blackwell / hardwareConcurrency 16 / DPR 1 / 작은 검증 장면 32×32; [원본 결과 JSON](runtime-cpu-browser-verification.json)에 저장.
- 서버 JDK 21 offline Gradle 회귀 48개/실패 0; BVH 무작위 ray 2,500개는 이전 선형 구현과 hit 위치·법선·fraction 정확히 일치, 4,096개 분리 삼각형에서 exact test 64개 미만.
- Rapier init deprecation 및 headless AudioManager 미준비 경고가 기존 테스트에 출력됐지만 위 테스트는 통과했다.

### 남은 내용 — 기능별 한 줄

- M02: Snow/Ember 실제 프로덕션 전투·이동·다인 장면의 30초 예열/60초×3회 baseline 및 모니터 ON/OFF CPU/GPU 비교 미수행.
- M01: 비동기 renderer 내부 await 뒤 CPU·GC·레이아웃 trace와 패스별 GPU 측정 세분화는 추가 계측 필요.
- T01: 실제 ADS/스코프/레이저/대시 전환 입력 재현과 표시 지연·Debug overlay 시각 검증 필요.
- S01: 활성 집합 제거 확인의 예산화와 실제 최대 밀도·최대 눈덩이·고속 이동 시 대기 빈도 측정 필요.
- S02/S03: runtime terrain imperative mount, 얼음 source 공간 index 및 초기 pin 인계, 장거리 10분 다인 residency 측정 필요.
- Q01/Q07: 원격 눈덩이 ground probe의 이동·지형 변경 안전성을 보장하는 LOD/cache는 미적용.
- R01: shadow cadence는 CPU/GPU 실측 후 map과 shadow camera/matrix를 함께 동결하는 방식으로 검증 필요.
- R02/R03: 물 depth scene의 horizon 후보 축소·대체 수심 표현과 후처리 attachment/pass 제거는 장면별 시각 비교 필요.
- R04/R05/R06: 계층 cell·패스별 후보·screen-error LOD는 현재 culling의 실제 병목 확인 후 적용 대상.
- N01/N03: 눈 refill/snapshot의 변경 footprint·예산·worker 전환은 순서/복원 동등성 검증과 함께 남음.
- N04/N05: clipping polygon/출력 정점 전체 pooling 및 실제 형태가 바뀌는 언덕의 부분 vertex 갱신은 미적용.
- Q05/A03: 고정 sim Hz·보간·catch-up 변경은 입력/충돌 baseline과 함께 별도 검증 필요.
- E02/U02: 원격 애니메이션 LOD 및 이름표/healthbar의 중앙 projection은 실제 인원별 병목 확인 후 적용 대상.
- B02/B03/B04: room executor·전송 lock 분리·AOI는 세션 순서/복구/다인 부하 계약을 포함한 후속 구조 변경.
- A05: 실게임 장거리 10분/장면 20회 전환 자원 수명과 CPU 품질 옵션의 비용·시각 검증 필요.

위 항목은 [계획](../runtime-cpu-optimization-plan.md)의 “큰 구조 변경은 실측으로 필요성이 확인된 것만 진행” 조건을 충족하지 않아 완료 처리하지 않았다. 작은 브라우저 회귀 장면을 전체 실게임 성능 baseline 또는 전체 품질 검증으로 대체하지 않는다. CPU 절감 ms를 추정하거나 합산하지 않았다.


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
