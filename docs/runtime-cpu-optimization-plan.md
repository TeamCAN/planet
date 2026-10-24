# 런타임 CPU 최적화 조사 및 설계

최초 작성: 2026-10-03 · 최신 검토: 2026-10-24 · 기준 HEAD: `b988817` · 대상: Snow / Ember 클라이언트와 dedicated 서버

## 2026-10-24 개정 요약

현재 코드와 10월 3일 이후 변경 이력을 대조해 계획을 갱신했다. 로딩 최적화는 계속 범위에서 제외한다. 5~8ms와 기존 합성 벤치마크는 당시 관측으로, 현재 빌드의 성능 수치가 아니다.

| 변경 | 확인 근거 | 계획 처리 |
| --- | --- | --- |
| Horizon + Frustum 및 Debug 표시 구현 완료 | `90ff056`, `PlanetCullingRoot`, `updateCullingSystem`, `PlanetCullingDebugOverlay` | R04의 기본 통합은 완료; 계층/SoA/패스별 최소 집합은 별도 후순위 후보 |
| TPS 이동·추적 카메라·몸체 기준 무기 변경 | `715fabb`, `updateTpsPlayerMovement`, `weaponMuzzle` | 카메라 방향·몸체 방향·조준 ray·총구의 의존성을 보존하도록 Q03과 검증 수정 |
| 적 renderer와 health bar의 entity 직접 접근 | `5f51b96` | E01 완료, 반복 작업 목록에서 제외 |
| 서버 적 tick의 handler lock 분리 및 wire 좌표 반올림 | `22d4885` | B01/B03 일부 완료, 남은 직렬화·room 간 실행 비용을 구분 |
| 적 렌더 자원 공유·그림자 제거·기본 cap 조정 | `888ad4b` | 오래된 적 수/그림자 부하 가정 제거; 현재 balance 설정으로 재측정 |

완료 판정은 사용자의 컬링 완료 확인과 소스 변경을 근거로 한다. 이번 문서 개정에서 인게임 CPU/GPU 개선량을 다시 측정한 것은 아니다. 아래 항목의 완료/후속/유지 상태를 우선하며, 과거 문제를 현재 미구현 기능으로 다시 제안하지 않는다.

탐색: [우선 추진 사항](#1-목표와-조사-범위) · [측정](#2-측정부터-바로잡기--p0) · [실행 순서](#12-실행-순서와-변경-단위) · [검증](#13-검증-계획과-종료-기준)

44개 항목을 기록했다. 완료된 항목은 이력으로 유지한다. 각 항목의 `C/B/H` 근거와 적용 조건을 확인한 뒤 실행 순서 표에서 미완료 변경 단위를 선택한다.

2026-10-24 구현 후속: 2차 30개 변경에 이어 3차 15개 변경과 실제 WebGPU/WebGL·worker·Rapier 검증을 추가했다. 현재 완료/부분/미완료 범위는 [최신 실행 기록](performance/runtime-cpu-progress.md)을 우선한다. 아래 조사는 구현 전 비용 설명을 포함하며, 전체 실게임 baseline이나 모든 구조 변경의 완료를 뜻하지 않는다.

## 2026-10-24 실행 상태 보충

잔여 구현 25개를 추가했고 구체적인 채택 범위·회귀·미검증·미채택 항목은 [4차 실행 기록](performance/runtime-cpu-progress.md#2026-10-24--4차-변경-잔여-구현-25개와-통합-회귀)에 기록했다. 현재 구현은 아래 조사/설계의 모든 대안을 무조건 채택한 상태가 아니다. M02 실게임 baseline, 활동 중 shadow cadence, fixed Hz/보간, 전송 monitor/AOI 등은 완료로 표기하지 않는다.

## 1. 목표와 조사 범위

목표는 플레이 중 프레임별 CPU 비용을 낮춰 저사양 환경에서도 가볍게 동작하고 고주사율을 지원하는 것이다. 최초 로딩, 다운로드, 번들 크기 단축은 범위에서 제외한다. 이동 중 지형 생성, 눈 복원, 네트워크 스냅샷 반영처럼 **게임이 진행되는 동안 발생하는 작업**은 포함한다.

5~8ms는 최초 조사 당시 사용자가 인게임 Scene Monitor에서 확인한 값이다. 10월 3일에는 게스트 세션에서 모니터를 확인하지 못했고, 이번 개정에서도 현재 빌드를 재측정하지 않았다. 현재 TPS·컬링·전투 효과가 반영된 빌드로 기준값을 새로 수집해야 한다. 아래 우선순위는 소스 분석과 과거 분리 벤치마크에 근거하며, 실제 절감 시간은 기준 측정 후 채운다.

### 먼저 추진할 내용

1. **측정 경계 보정:** 현재 CPU 구간에는 중첩과 누락이 있다. 물리 브리지, 별도 rAF, 비동기 파티클, 네트워크 반영을 구분해서 측정한다.
2. **변화 없는 프레임의 작업 제거:** 콜라이더 전체 순회, 빈 이펙트 갱신, 고정 인스턴스 속성 업로드, HUD 구독을 줄인다.
3. **공간 단위로 후보 축소:** 물리 스트리밍·컬링·조준·표면 조회의 공통 공간 정보를 활용한다.
4. **렌더 패스 CPU 축소:** 그림자 캐스케이드와 물 깊이 패스의 갱신 조건을 명시한다.
5. **이벤트성 스파이크 억제:** 눈 깊이 전체 재충전, 얼음 생성, 지형 전환, 스냅샷 반영을 제한된 작업량으로 나눈다.

모든 항목을 무조건 구현하는 계획은 아니다. 동작을 보존하는 작은 변경부터 적용하고, 목표를 달성하면 큰 구조 변경은 실측으로 필요성이 확인된 것만 진행한다.

### 근거 수준

| 표시 | 의미 |
| --- | --- |
| C | 현재 소스 또는 설치된 라이브러리에서 실행 구조를 확인 |
| B | 실제 구현을 분리한 합성 벤치마크로 확인 |
| H | 실게임 프로파일 또는 A/B 실험으로 효과 확인 필요 |

**C는 비용의 존재를 뜻하며, 현재 5~8ms의 주범이라는 뜻은 아니다.** 특정 환경에서 실행되지 않는 경로도 조건을 함께 기재한다. 예상 절감 ms를 근거 없이 합산하지 않는다.

대상 소스 767개의 기계적 탐색 결과는 [전체 탐색 목록](runtime-cpu-audit-inventory.md)에 기록했다. 프레임 콜백, 물리 훅, 별도 rAF, 타이머, 쿼리, 트리 순회, 인스턴스 업로드를 찾은 뒤 주요 실행 경로를 직접 검토했다. 목록에는 테스트와 준비 코드도 포함되어 있으며, 767개 전체를 한 줄씩 수작업 검토했다는 의미는 아니다. 이번 개정에서는 이전 검토 기준 이후 변경 파일과 TPS·컬링·전투·서버 경로를 중심으로 대조했다.

## 2. 측정부터 바로잡기 — P0

근거: [SceneMonitor](../frontend/src/global/components/canvas/helpers/SceneMonitor.tsx), [rendererCpuProfiler](../frontend/src/global/utils/rendererCpuProfiler.ts), [프레임 우선순위](../frontend/src/global/framePriorities.ts), [NetworkEventDrainer](../frontend/src/global/lifecycles/NetworkEventDrainer.tsx).

### M01. Scene Monitor의 CPU 의미와 중첩 정리 [C]

- 현재 CPU는 R3F 프레임 안에서 측정한 동기 실행 시간이다. OS의 CPU 점유율이나 GPU 완료 시간과 다르다.
- `Player movement` 안의 충돌 쿼리처럼 부모와 자식 구간은 중첩될 수 있다. 표의 모든 시간을 합산하면 안 된다.
- 물 깊이 패스는 `WaterRenderer`의 우선순위 -2에서 실행된다. `Render + post`는 후처리의 우선순위 1 구간인데, 표시 계산에서 물 깊이 시간을 이 구간에서 빼면 범위가 맞지 않는다.
- `useAfterPhysicsStep`까지의 시간에는 Rapier의 이후 rigid body → Three 변환 동기화와 이벤트 큐 처리 전체가 포함되지 않는다. 설치된 react-three/rapier 구현의 실제 순서를 기준으로 계측한다.
- 모니터 자체의 통계 정렬·React 갱신 일부, DOM의 별도 rAF, 소켓 이벤트, `await` 이후 파티클 compute 제출은 프레임 구간 밖에서 실행될 수 있다.
- 저빈도 작업은 실행하지 않은 프레임의 0을 포함한 p95만으로 스파이크가 가려진다. 프레임 분포와 **실행한 호출만의 분포**를 함께 기록한다.

설계:

1. 프레임에 `frameId`를 부여하고 부모 시간 / 자식 제외 시간 / 호출 횟수를 분리한다.
2. `simulation`, `physics step`, `physics bridge`, `visibility`, `main render`, `shadow`, `water depth`, `post`, `UI`, `network apply`, `async VFX submit`을 구분한다. 비동기 작업을 억지로 하나의 프레임 합계에 더하지 말고 타임라인도 제공한다.
3. 최근 60초의 제한된 링 버퍼와 JSON 내보내기를 추가한다. 통계 정렬은 낮은 빈도로 수행한다.
4. 시간과 함께 등록/후보/활성 콜라이더 수, 표면 조회 횟수, ground probe 반복 수, 패스별 draw 수, 갱신 인스턴스 수, CPU가 요청한 버퍼 갱신량을 기록한다. 요청한 갱신량과 실제 드라이버 전송량은 구분한다.
5. 모니터 ON/OFF를 비교해 관측 비용도 남긴다. 브라우저 Performance trace로 별도 작업·GC·React·레이아웃을 보완한다.

### M02. 기준 측정과 목표 [H]

| 항목 | 측정 조건 |
| --- | --- |
| 빌드 | 프로덕션 빌드를 기준으로 하고 개발 빌드는 별도 비교 |
| 환경 | CPU/GPU, 브라우저 버전, WebGPU/WebGL, 화면 해상도, DPR, 전원 모드 기록 |
| 반복 | 예열 30초 후 60초, 동일 경로 3회 이상 |
| 장면 | Snow / Ember, 정지 / 직선 이동 / 급회전 / 큰 눈덩이 / 전투 / 눈 복원 / 장거리 이동; TPS 비조준·ADS·스코프·레이저를 각각 분리 |
| 전투 부하 | 실행 중 EnemyBalance 값·실제 적 수·원거리 탄 수·증강 rank·드론 수·동시 효과 수를 기록; 기본 cap만으로 부하를 추정하지 않음 |
| 디버그 | 기본 측정은 Debug Camera와 culling bounds 표시 OFF; Scene Monitor ON/OFF 비교, 시각 검증은 별도 수행 |
| 인원 | 1인, 현재 서버 상한 근처, 제품이 목표로 하는 다인 조건 |
| 품질 | low / medium / high, 그림자·물 깊이·파티클을 한 번에 하나씩 변경 |
| 결과 | CPU p50/p95/p99/max, GPU 시간, 프레임 deadline 초과율, 할당/GC, 서버 tick p95 |

144Hz의 프레임 간격은 약 6.94ms, 240Hz는 약 4.17ms다. CPU와 GPU는 일부 겹쳐 실행되므로 두 시간의 단순 합으로 FPS를 계산하지 않는다.

잠정 목표는 기준 장면 CPU p95를 먼저 4ms 이하, 이후 3ms 이하로 낮추는 것이다. 이는 달성 예측이 아니라 측정 장치가 정해지기 전의 설계 목표다. 입력 지연, 충돌 안정성, 시각 품질과 GPU 병목도 함께 평가한다.

## 3. 콜라이더와 런타임 지형 스트리밍

### S01. 오브젝트 콜라이더 전체 순회 제거 — P1 [C, B]

근거: [objectColliderStream.ts](../frontend/src/features/planet/objects/rendering/objectColliderStream.ts).

현재 `update()`는 정지한 프레임에도 등록된 전체 entry의 거리를 구하고 추가 후보 배열을 만든다. 추가 후보를 정렬하고 제거 확인에서도 entry를 다시 순회한다. 2ms 작업 예산은 첫 전체 후보 검색을 제한하지 않는다. 프레임당 생성/제거 개수 제한만으로 검색 비용이 사라지지 않는다.

**분리 벤치마크:** 실제 TypeScript 구현을 불러오고 구면 합성 배치에서 정지 상태의 `update()`를 측정했다. collider 생성/삭제는 no-op이며 브라우저·Rapier·실제 배치 비용은 포함하지 않았다. Node v22.17.0, 예열 150회, 측정 500회.

| 등록 entry | 중앙값 ms | p95 ms | 최대 ms |
| ---: | ---: | ---: | ---: |
| 1,000 | 0.0906 | 0.1665 | 0.3980 |
| 5,000 | 0.5074 | 0.7630 | 1.1389 |
| 10,000 | 1.0566 | 1.4407 | 1.9972 |
| 25,000 | 2.0011 | 2.0268 | 2.2139 |

25,000개 결과는 두 번째 순회의 시간 제한 영향을 받으므로 순수한 전체 순회 비용 비교로 해석하지 않는다. 현재 게임에 10,000개가 등록되어 있다는 뜻도 아니다. 모니터의 `colliderCandidates`는 가까운 후보가 아니라 등록된 stream 크기여서 별도 카운터가 필요하다. 기본 오브젝트 샘플 수와 실제 콜라이더 수 역시 배치 확률·밀도·복합 콜라이더에 따라 다르다.

재현: 저장소 루트에서 `node docs/performance/audit-runtime.mjs`. 이 명령은 탐색 목록을 재생성하고 합성 벤치마크 결과를 출력하며 [최근 실행 JSON](performance/collider-stream-benchmark.json)을 갱신한다. 위 표는 최초 조사 실행값이고 JSON은 재실행할 때 달라질 수 있다. 다른 시스템 부하에 따라 수치는 달라진다.

2026-10-24에는 `--inventory-only` 옵션으로 목록만 갱신했다. 위 합성 벤치마크나 JSON을 새 측정값으로 교체하지 않았다.

설계:

- 행성 로컬 좌표의 3D grid로 정적 콜라이더를 등록하고 필요한 셀만 조회한다. 큰 bounds는 겹치는 셀에 등록하거나 최대 반경을 반영한다.
- 활성 콜라이더 집합을 별도로 유지해 제거 검사는 활성 집합에 한정한다.
- anchor가 같은 셀에 있고 안전 여유 범위 안에 머물면 검색을 생략한다. 등록/파괴/복구/순간이동 revision이 바뀌면 즉시 무효화한다.
- 전체 정렬 대신 가까운 필수 충돌 후보와 배경 준비 후보를 분리한다. 거리 bucket 또는 제한된 heap을 사용한다.
- 후보 검색 자체에도 작업량 제한을 둔다. 필수 충돌 범위가 준비되지 않았는데 물리 시뮬레이션부터 진행하는 상태는 허용하지 않는다.
- 범위는 플레이어뿐 아니라 눈덩이 최대 크기·밀기 offset·속도·예측 이동을 포함한다. 화면 밖이라는 이유로 충돌을 끄지 않는다.

검증: 기존 collider stream 테스트, 정지 60초 후보 검색 횟수, 고속 이동·순간이동·대형 눈덩이·파괴 후 복원·행성 변경의 충돌 누락. 합성 1k/5k/10k 외에 실제 등록 수로 다시 측정한다.

### S02. 지형 콜라이더 후보 검색과 초기 anchor 수명 — P2 [C, H]

근거: [TerrainColliderStreamer](../frontend/src/features/planet/snow/rendering/TerrainColliderStreamer.tsx).

이미 약 5Hz로 갱신하고 진입/해제 거리도 분리한다. 매 프레임 전체 물리를 새로 만든다는 진단은 맞지 않는다. 다만 갱신 때 전체 tile의 map/filter/sort가 반복되고, 초기 요청 anchor와 이동한 플레이어 주변을 동시에 유지할 수 있다.

- 공간 인덱스로 tile 후보를 줄이고 기존 활성 집합과 차집합만 반영한다.
- 초기 anchor는 스폰 준비 및 인계가 끝나면 해제하는 명시적 수명 정책을 둔다.
- React mount 비용이 유의미하면 고정 tile collider를 imperative handle로 관리하는 방안을 비교한다. 소유권과 해제 순서를 한 관리자로 묶는다.
- 검증: 스폰 직후 낙하, 되돌아오기, tile 경계, 활성 콜라이더 수가 장거리 이동 후 안정되는지.

### S03. 얼음판 런타임 생성과 방문 지역 누적 — P1/P2 [C, H]

근거: [IcePlateRenderer](../frontend/src/features/planet/ice/IcePlateRenderer.tsx).

런타임 경로에서 생성 전 source chunk를 프레임마다 확인하고 `setTimeout(0)`으로 `createPlateChunk`를 메인 스레드에서 실행한다. 생성된 plate chunk가 누적되고 먼 지역을 해제하는 흐름이 보이지 않는다. 타이머로 옮겨도 CPU 작업과 프레임 간섭은 남는다.

- S01의 공간 streamer에 통합해 가까운 chunk만 요청한다.
- 이미 존재하는 preview용 worker 활용 가능성을 확인하고 런타임 생성도 worker로 옮긴다. 결과 적용에는 revision과 취소를 둔다.
- 시각 mesh와 물리 collider에 각각 보존 범위를 둔다. 플레이어·눈덩이·동적 물체가 지지 중인 collider는 해제하지 않는다.
- 캐시 상한, 최근 사용 시각, 생성 대기 상한을 둔다. 재방문 cache와 활성 physics 등록을 구분한다.
- 검증: 장거리 10분 이동 전후 활성 mesh/콜라이더/메모리, 같은 지역 재방문, 얼음 가장자리 충돌, worker 결과가 늦게 도착한 경우.

## 4. 렌더 패스·컬링·LOD

### R01. 그림자 캐스케이드별 갱신 정책 — P1 실험, P2 구조 변경 [C, H]

근거: [CSMProvider](../frontend/src/features/shadow/CSMProvider.tsx), [GraphicsCSMShadowNode](../frontend/src/features/shadow/GraphicsCSMShadowNode.ts).

`shadow.autoUpdate = false`여도 매 프레임 `needsUpdate = shadowsActive`를 지정하므로 플레이 중에는 모든 활성 캐스케이드가 갱신된다. high는 3개 캐스케이드다. 그림자는 GPU 비용 외에도 장면 순회·draw 준비·명령 제출을 반복한다.

현재 식생의 먼 캐스케이드 제외와 근거리 그림자 proxy는 이미 존재한다. 이를 새로 도입하는 항목으로 중복 계산하지 않는다.

설계:

- 먼저 캐스케이드별 CPU 제출 시간과 draw 수를 분리한다. 그림자 OFF/low/high의 CPU 차이를 측정한다.
- 실험 시작값: 근거리 매 프레임 또는 60~120Hz, 중거리 20~30Hz, 원거리 5~10Hz. 확정 품질값이 아니라 검증할 범위다.
- 카메라의 shadow texel 기준 이동, 태양 각도 변화, caster 출입·파괴, receiver 이동을 invalidation에 포함한다.
- **map을 재사용하는 동안 해당 shadow 카메라·행렬도 함께 유지한다.** 설치된 Three CSM 구현은 `updateBefore`에서 캐스케이드 위치를 다시 계산한다. `needsUpdate`만 끄고 카메라를 계속 이동시키면 기존 map의 좌표가 맞지 않는다.
- 근거리 빠른 물체에는 즉시 갱신을 보장한다. 화면 밖 caster도 화면 안에 그림자를 만들 수 있다.
- 원거리 caster proxy의 triangle 수·material 수를 더 줄이고, 실제로 기여하는 caster 범위를 제한한다.
- 정적/동적 그림자 map 분리는 후순위 실험이다. depth 합성과 바람 변형까지 처리해야 하므로 단순한 두 색상 texture 합성으로 대체하지 않는다.

완료 조건: CPU p95 개선, 급회전·일출/일몰·나무 파괴·플레이어 이동에서 그림자 미끄러짐/잔상/누락 없음. CPU가 거의 줄지 않으면 GPU 품질 옵션으로 분류하고 다른 항목을 우선한다.

### R02. 물 깊이 패스의 실행 조건과 대체 표현 — P1 실험 / P2 [C, H]

근거: [WaterRenderer](../frontend/src/features/planet/WaterRenderer.tsx).

활성 조건이 충족되면 매 프레임 별도의 depth scene을 렌더한다. 지형 중심으로 제한한 scene이며 기본 frustum culling은 있지만, 별도 행성 horizon 후보 축소는 보강할 수 있다.

- 물이 화면에 기여하지 않는 경우 depth pass를 생략한다. 물 bounds와 수면 효과 범위를 보수적으로 사용한다.
- 카메라 pose·projection·해상도·행성 root·지형 revision이 모두 같으면 depth map을 재사용한다. 카메라가 움직이면 화면 공간 depth의 무조건 재사용은 허용하지 않는다.
- depth scene에도 지형 셀 단위 horizon/frustum 후보를 적용한다. 본 장면에서만 쓰는 렌더러 상태가 누출되지 않도록 복구를 검증한다.
- 낮은 품질에서는 정적 해안의 수심/거품을 지형 기반 높이 또는 bathymetry 데이터로 표현하는 방안을 비교한다. 실제 화면 depth가 필요한 교차 표현과 시각 차이를 명시한다.
- Ember는 설정 조합에 따라 지형 chunk + WebGPU 조건으로 depth가 활성화될 수 있다. 설정 OFF와 실제 패스 제거가 일치하는지 계측으로 확인한다.

검증: 해안 접근, 수면 위/아래, 급회전, 해상도 변경, 지형 변경, WebGL fallback. 낮은 depth 해상도는 우선 GPU 최적화이며 CPU 전체 순회가 자동으로 줄지는 않는다.

### R03. 후처리 OFF의 실제 비용과 render graph 단순화 — P2 [C, H]

근거: [PostProcessingManager](../frontend/src/features/graphic/postprocessing/PostProcessingManager.tsx).

후처리 OFF여도 장면 pass, transmission 및 cloud 합성에 필요한 경로가 남을 수 있다. main pass의 MRT, celestial pass, output pass의 필요성을 기능별로 분리한다.

- 기능 의존성을 표로 정리하고 사용하지 않는 attachment·pass만 제거한다.
- 구름/투명 효과가 없는 low preset에서 직접 main render가 가능한지 별도 실험한다.
- 그래픽 설정 변경 시 재구성만 수행하고 프레임마다 graph를 변경하지 않는다.
- 검증: 유리·물·구름·천체·색공간·톤매핑의 결과 일치, 패스별 CPU/GPU 시간.

### R04. 통합 컬링 완료, 계층·공간 batch는 조건부 후속 — P2 [C, H]

2026-10-03 추가 분석: [컬링 세분화와 Endfield ECS 발표 적용 설계](culling-granularity-endfield-analysis.md). ECS 저장 chunk와 공간 chunk의 차이, 현재 120개 Snow subchunk 및 개체별 instance 컬링, 경계 face의 선택적 분할, multi-view mask와 실제 draw 연결을 구체화했다.

근거: [updateCullingSystem](../frontend/src/core/systems/updateCullingSystem.ts), [InstancedPlanetObjects](../frontend/src/global/components/canvas/helpers/InstancedPlanetObjects.tsx).

**완료:** `90ff056`에서 horizon + frustum, geometry 및 개별 instance bounds, main/shadow 분리, Debug Camera의 basicCamera 기준 관측과 bounds helper가 연결됐다. Snow 기본 지형·shell·Ember·물·얼음에 frustum opt-in이 있으며 camera coordinateSystem/reversedDepth도 전달한다. 이를 다시 구현하는 작업은 제외한다. [컬링 문서 13장](culling-granularity-endfield-analysis.md#13-2026-10-24-구현-완료-반영)의 범위와 후속 조건을 따른다.

남은 비용은 실행 시 Cullable/instance 후보 순회와 membership 변경 시 행렬 prefix 복사다. `PlanetCullingRoot`의 75ms 생략 조건에는 camera world/projection matrix 동일 조건이 함께 있다. 이동·회전·ADS FOV 보간 중에는 매 프레임 실행될 수 있으므로 고정 13Hz 시스템으로 계산하면 안 된다. 즉시 시야 갱신을 보존하면서 실제 호출 수와 후보 수를 측정한다.

설계:

1. 행성 → 공간 cell → batch → instance 순으로 후보를 줄인다. root 역행렬과 카메라 로컬 위치는 패스마다 공유한다.
2. 정적 지형·오브젝트는 cell bounds를 캐시한다. 셀 내부 최종 horizon 검사는 필요한 후보에만 수행한다.
3. 이미 분리된 main/shadow proxy와 shadow layer를 유지한다. 캐스케이드별 최소 후보와 별도 water depth 후보는 아직 별도 후속 설계다. **메인 frustum 밖이라는 이유로 shadow proxy까지 숨기지 않는다.** 패스별 제출 비용이 확인될 때만 더 세밀하게 나눈다.
4. batch를 material × 공간 cell로 나누되 cell이 작아져 draw가 과도하게 늘지 않도록 크기를 sweep한다. CPU와 GPU 양쪽의 최적점을 선택한다.
5. visible membership 변화와 transform 변화를 분리한다. id → slot 매핑과 변경 범위 갱신을 사용한다. 교체된 slot의 색상·행렬·기타 속성을 함께 옮긴다.
6. 파괴 상태 변경 시 모든 batch의 모든 id를 다시 조사하고 geometry bounds를 재계산하는 범위를 줄인다. 영향받은 batch/cell만 dirty 처리한다.

검증: 극지·수평선·큰 오브젝트·행성 회전·파괴/복구·카메라 teleport. 화면 경계에 hysteresis를 두고, 그림자 누락과 LOD 전환 시 bounds 오류를 확인한다.

### R05. 지형 LOD를 화면 오차와 변경 집합 중심으로 — P2 [C, H]

근거: [SnowShellRenderer](../frontend/src/features/planet/snow/rendering/SnowShellRenderer.tsx).

현재 거리 LOD(64/32/16), near 512, near 작업 개수 제한, worker, 캐시, 갱신 제한, 먼 face batch와 가시 subchunk 수에 따른 선택적 batch 해체가 존재한다. 경계 face 분리를 처음부터 다시 제안하지 않는다. 새 LOD 시스템을 통째로 만들기보다 후보 선정과 전환 비용을 보강한다.

- 전체 chunk 거리 배열과 sort를 공간 후보·재사용 배열·제한된 top-K로 바꾼다.
- 거리만이 아니라 FOV·viewport·투영된 geometry 오차를 기준으로 렌더 LOD를 선택한다. 플레이어 근접 지형과 충돌 정확도는 별도 기준으로 유지한다.
- 승급/강등 경계에 10~20% 범위의 hysteresis를 실험한다. 급회전에서는 보수적인 coarse mesh를 즉시 보여준다.
- worker 결과를 받는 프레임의 geometry 생성·GPU 업로드를 예산화한다. 이미 화면에 있는 mesh는 새 결과가 준비될 때까지 유지한다.
- 지형 seam, morph, 눈 변형을 포함한 bounds를 유지한다. 렌더 LOD를 물리 collider 해상도와 무조건 동기화하지 않는다.

검증: 경계 crack, 눈덩이와 지형 접점, 고속 이동 시 빈 지형, worker 완료 프레임 p99, cache 메모리 상한.

### R06. 정적 장면 행렬 갱신과 휴면 scene — P2 [C, H]

정적 terrain/instance의 `matrixAutoUpdate = false`는 이미 일부 적용되어 있다. 다만 `visible = false`는 프레임 콜백 등록이나 장면의 matrixWorld 순회 자체를 모두 중단시키지 않는다. Snow는 resident `PlanetBackground` 경로를 사용하므로 범용 `GameCanvas`만 최적화하면 실제 플레이 경로를 놓칠 수 있다.

- 장면 단계별로 실제 활성 callback·트리 노드 수를 기록하고 로비/preview의 휴면 상태를 명시한다.
- 정적 subtree는 부모 transform revision이 바뀔 때만 matrixWorld를 갱신하도록 실험한다. root 회전·스케일·재부착·raycast 직전의 일관성을 지킨다.
- 동적 플레이어·bone·audio listener까지 전역으로 matrix 갱신을 끄지 않는다.
- 머티리얼 variant 중 uniform/instance attribute로 표현 가능한 차이를 공유한다. shader variant 변경은 프레임 밖의 상태 전환으로 제한한다.

참고: Three의 [Object3D 행렬 갱신 API](https://threejs.org/docs/pages/Object3D.html), [InstancedMesh bounds와 속성 API](https://threejs.org/docs/pages/InstancedMesh.html). 실제 적용은 프로젝트에 설치된 버전의 renderer 동작을 기준으로 검증한다.

## 5. 물리·표면 조회·조준

### Q01. 눈덩이 ground probe의 반복 수 축소 — P1 계측 / P2 [C, H]

근거: [probeSnowballGround](../frontend/src/features/snowball/utils/probeSnowballGround.ts), [snowPushRigSolver](../frontend/src/core/systems/snowPushRigSolver.ts), [updateSnowballSystem](../frontend/src/core/systems/updateSnowballSystem.ts).

지형 후보는 이미 AABB로 좁히고, 하나면 collider에 직접 `projectPoint`를 호출한다. 그 후 충분히 높은 위치에서 시작해 최대 256회 거리 기반으로 진행한다. 큰 눈덩이·급경사·산봉우리에서 반복 수와 JS ↔ WASM 호출 수가 증가할 가능성이 있다.

- 호출 횟수·반복 횟수·후보 collider 수·실패 이유를 함께 계측한다.
- 이전 지지 triangle/patch와 정상 범위의 이동을 캐시해 가까운 시작 구간을 구한다. 지형 revision, 큰 이동, 반경 변화, 접촉 해제 시 폐기한다.
- 빠른 경로가 안전한 지지점을 증명하지 못하면 현재 보수적인 정확 경로로 fallback한다.
- 화면 표시용 지면 샘플은 공유하되 물리의 최종 지지 판정은 독립적으로 검증한다.
- 반복 상한만 줄이거나 radial 높이에 `radius / normalUp`을 더하는 방법은 피한다. 유한 triangle의 경계와 산봉우리에서 실제 구 접촉을 보존해야 한다.
- sweep·slide·성장·회전 접촉을 따로 계측한다. 이동 벡터가 0이어도 성장/회전/넉백에 필요한 충돌은 생략하지 않는다.

완료 조건: `_test-snowball-ground`, `_test-large-snowball-contact`, `_test-jump-support`, `_test-knockback-ground`, 얼음 충돌 회귀와 대형 구 경계 재현 통과. 기존 solver의 지원 범위를 좁히지 않는다.

### Q02. 공통 지형 표면 조회 — P1/P2 [C, H]

근거: [PlayerBiomeTracker](../frontend/src/features/biome/PlayerBiomeTracker.tsx), [terrainSurfaceIndex](../frontend/src/features/planet/terrainSurfaceIndex.ts), [절차 애니메이션](../frontend/src/features/player/hooks/useProceduralPlayerAnimation.ts), [PhysicsService](../frontend/src/global/utils/PhysicsService.ts).

biome 판정은 이미 0.25초 간격이지만 전체 terrain mesh raycast 후 첫 hit를 선택한다. 로컬 플레이어의 애니메이션도 지면을 조회한다. 원격 플레이어와 적은 `sampleGround = false`이므로 이 비용을 인원수만큼 추정하면 안 된다.

- 이미 구현된 `TerrainSurfaceIndex`를 재사용하고 geometry generation별 하나의 조회 서비스를 둔다.
- `sampleInto(direction, output, context)` 형태로 결과·scratch를 재사용한다. 이전 triangle 우선 탐색 → 인접 bin → 기존 fallback 순으로 진행한다.
- 지형 높이·normal·biome 가중치를 한 번에 얻고 같은 tick의 로컬 시각 효과에 공유한다.
- biome의 island barycentric 임계값과 snow/rock/ice/water 선택 규칙을 그대로 이식한다. 단순한 높이 판정으로 대체하지 않는다.
- radial 지형 조회 인덱스를 임의 방향 무기 ray나 동적 장애물 판정에 그대로 사용하지 않는다.
- `PhysicsService`의 Ray/Vector 생성은 out-parameter와 인스턴스별 scratch로 줄인다. 재진입 가능한 함수에서 전역 scratch를 공유해 결과를 덮어쓰지 않는다.

검증: 기존 surface index 테스트에 biome 경계·면 경계·극지·오목/급경사·행성 좌표 변환을 추가한다. 전체 raycast와 고정 샘플의 결과를 비교한다.

### Q03. 조준 후보 축소와 DOM 위치 읽기 분리 — P1/P2 [C, H]

근거: [WeaponGameplayTick](../frontend/src/features/weapon/lifecycles/WeaponGameplayTick.tsx), [screenAim](../frontend/src/features/weapon/screenAim.ts), [crosshairScreenPoint](../frontend/src/features/weapon/crosshairScreenPoint.ts).

프레임마다 조준점 DOM 위치를 읽고, 조준 중에는 Rapier ray와 적 visual mesh 순회·행렬 갱신·정확 raycast가 실행된다. 발사 시 ADS·무분산 조건에서 같은 screen aim 결과를 재사용하는 최적화는 이미 있다. E01 완료와 별개로 `screenAim`의 전체 적 후보 검색은 남아 있다. 연속 레이저는 발사 cooldown 검사 전에도 표시용 aim ray를 구하므로 ADS/beam/실제 발사 쿼리의 중복 여부를 T02에서 측정한다.

- 조준·스코프·레이저·실제 발사 등 소비자가 없는 쿼리만 생략한다. 비조준 발사와 레이저 표시를 함께 차단하지 않는다.
- canvas/crosshair rect는 resize·레이아웃 변화·조준 UI 변경 때 갱신한다. Performance trace에서 실제 forced layout이 발생하는지 확인한다.
- 공간 index에서 ray와 교차하는 sphere/AABB 후보를 얻고 가까운 후보에만 정확 mesh 판정을 수행한다.
- `updateWorldMatrix(true, true)`의 반복을 프레임 pose 확정 단계로 모은다. 애니메이션 이후 정확한 pose를 보장한다.
- visual proxy만으로 명중 판정을 바꾸지 않는다. 최종 조준·발사는 기존 명중 규칙 및 서버 권한을 유지한다.
- 현재 gameplay ray는 카메라 기준이고 몸체 anchor의 총구는 표시용이다. 최적화 중 총구 기준 gameplay ray를 추가하거나 대체하지 않는다. 몸체 회전 지연·근접 벽·어깨 시차는 T01의 회귀 조건으로 보호한다.

### Q04. 수류탄 궤적 예측 캐시 — P1 [C, H]

근거: [predictGrenadeTrajectory](../frontend/src/features/weapon/utils/predictGrenadeTrajectory.ts).

미리보기 한 번에 최대 72 step의 raycast와 점 할당이 가능하다. 240fps에서 매번 전부 실행된다면 최대 17,280 step/s이므로 프레임 수에 비례해 비용이 커진다. 실제 조기 충돌 시 호출 수는 더 적다.

- 미리보기는 20~30Hz와 입력/장애물 revision 변화에 반응하도록 실험한다.
- 점 저장소와 Ray를 재사용하고 line buffer는 바뀐 범위만 갱신한다.
- 투척 직전에는 현재 입력과 물리 상태로 정확히 갱신한다. 동적 물체의 경로 진입은 invalidation 대상이다.
- 검증: 조준 흔들림, moving obstacle, 실제 수류탄 궤적과 표시의 차이, 투척 입력 지연.

### Q05. 물리 step 빈도와 브리지 비용 — P2 실험 [C, H]

근거: [PhysicsTick](../frontend/src/global/lifecycles/PhysicsTick.tsx), [WorldTick](../frontend/src/global/lifecycles/WorldTick.tsx), 설치된 `@react-three/rapier`의 `Physics` / `stepWorld` / rigidBodyStates 동기화.

공통 `PhysicsWrapper`는 `timeStep="vary"`를 사용한다. 고정 60/120Hz 시뮬레이션과 렌더 보간을 비교하되, 라이브러리의 고정 step 보간은 rigid body 상태 복사 비용도 발생한다.

- 입력 수집·시뮬레이션·pose 발행·카메라·렌더의 소유권을 명확히 한다. 같은 priority 콜백의 mount 순서에 정확성을 의존하지 않는다.
- 낮은 Hz 시뮬레이션으로 변경할 때 누적 시간, catch-up 상한, hit detection, knockback, camera prediction을 함께 설계한다.
- kinematic body의 위치가 충분히 같으면 중복 `setNextKinematic*`를 줄인다. 실물리 상호작용을 가진 원격 객체는 시각 LOD만으로 제거하지 않는다.
- debug용 `PlanetTransform` snap은 실제 entity 수를 계측한 뒤 정적 dirty 갱신을 적용한다.
- `updatePlanetLightBounceSystem`의 주요 tree 순회는 Added query 경로다. 이를 전체 장면의 매 프레임 순회로 오인하지 않는다.

Rapier query의 의미는 [공식 scene queries 문서](https://rapier.rs/docs/user_guides/javascript/scene_queries/)를 기준으로 보존한다. solver·CCD·물리 tick을 일괄 낮추는 변경은 성능 수치만으로 승인하지 않는다.

### Q06. 구면 중력의 sleeping 무효화 — P1 확인 / P2 [C, H]

근거: [SphericalGravitySystem](../frontend/src/features/gravity/SphericalGravitySystem.tsx).

Snow/Ember에서 동적 rigid body를 매 프레임 순회하고 `applyImpulse(force, true)`를 호출한다. 두 번째 인자는 wake-up이므로 정지한 동적 물체의 sleep 이득을 잃을 수 있다. 실제 동적 body 수와 sleep 비율에 따라 효과가 달라진다.

- active dynamic body registry와 sleeping 카운터를 둔다. 고정·kinematic body까지 전체 world를 순회하는 범위를 줄인다.
- 지지 중인 sleeping body는 중력만으로 깨우지 않는다. 지지 collider 해제/파괴, 외력, 이동 플랫폼, 지형 변화에는 명시적으로 깨운다.
- 중력 적용은 Q05의 simulation step에 맞춘다. 렌더 delta와 물리 substep을 혼용하지 않는다.
- 검증: 정지 상자/구체 sleep, 받침 제거 후 낙하, 비탈면, 순간이동, 충돌 시 재활성화. 단순히 wake 인자만 바꾸고 완료 처리하지 않는다.

### Q07. 원격 눈덩이마다 반복되는 정확 지지점 조회 — 다인 P1/P2 [C, H]

근거: [RemoteSnowballRenderer](../frontend/src/features/snowball/RemoteSnowballRenderer.tsx).

원격 눈덩이도 매 프레임 `probeSnowballGround`를 사용한다. 로컬 캐릭터 애니메이션의 지면 조회를 꺼둔 것과 별개다. 다인 상태에서는 Q01 비용이 원격 눈덩이 수에 비례할 수 있다. 콜백 priority 2로 render priority 1보다 늦은 갱신도 전체 단계 설계에서 확인해야 한다.

- 가까운 상호작용 대상은 정확한 지지/충돌을 유지한다. 먼 대상은 수신 위치와 보간·캐시한 지형 normal을 사용하고 낮은 빈도로 재검사하는 정책을 비교한다.
- cache 키에 position cell·radius·terrain revision을 포함한다. 접근 시 안전 여유 거리에서 정확 경로로 복귀한다.
- 무적 해제 overlap 검사와 collision group 전환은 보존한다. 시각만 낮은 빈도로 갱신하는 것과 물리 collider를 생략하는 것은 별도 결정이다.
- 검증: 눈덩이 1/4/8개 이상에서 probe 호출 수, 대형 구 경사면 접촉, 원격 스폰/무적 해제 시 겹침.

## 6. 눈 깊이·눈 자국·런타임 변형

### N01. 눈 깊이 recenter / refresh의 CPU 픽셀 순회 — P1/P2 [C, H]

근거: [SnowDepthField](../frontend/src/features/planet/snow/depth/SnowDepthField.ts), [WebGpuSnowDepthBackend](../frontend/src/features/planet/snow/depth/WebGpuSnowDepthBackend.ts), [WebGlSnowDepthBackend](../frontend/src/features/planet/snow/depth/WebGlSnowDepthBackend.ts).

WebGPU 경로도 CPU 준비 작업이 남는다. recenter는 기본 1024 크기에서 64행씩 처리하므로 한 번에 최대 65,536개의 픽셀 위치를 검사한다. 겹치는 영역은 실제 sample을 건너뛰지만 순회는 수행한다. `refresh()`는 전체 1024² 픽셀을 동기 준비한다. 네트워크 보정 뒤의 refresh도 런타임 비용이다.

이미 uint8 packing, dirty rectangle, 이벤트 부분 업로드가 존재한다. 매 프레임 전체 depth texture를 무조건 CPU 업로드한다고 진단하면 안 된다.

단계별 설계:

1. 기존 projection과 새 projection의 유효 겹침을 이용해 새로 필요한 strip/영역만 순회한다. 구면 projection 회전 때문에 직사각형 복사만으로 충분한지 검증한다.
2. refresh 원인과 변경 chunk를 전달해 실제 영향을 받는 footprint만 갱신한다. 요청은 같은 revision 범위 안에서 합친다.
3. CPU refill 생성은 worker에 immutable snapshot/revision을 보내 계산하고 double buffer에 반영한다. 이벤트 replay와 epoch를 유지한다.
4. 필요하면 20개 × 1024²의 전역 눈 chunk를 GPU atlas/storage에 보관하고 GPU에서 지역 texture를 재구성한다. uint8 원본만 약 20MiB이며 GPU 포맷·복제·staging 비용은 추가다.
5. 게임플레이용 CPU 눈 데이터는 유지한다. 점수/성장 판정이 GPU readback을 기다리게 하지 않는다.

검증: recenter 중 새 trail, 복원과 trail 교차, snapshot 도착, disconnect/reconnect, 행성 전환 중 늦은 worker 응답, WebGL fallback, 시각 데이터와 CPU sample의 차이. 한 프레임 최대 처리량과 대기 작업의 최고 나이를 함께 측정한다.

### N02. CPU SnowChunkStore stamping 비용 — P2 [C, H]

근거: [SnowChunkStore](../frontend/src/features/planet/snow/depth/SnowChunkStore.ts).

GPU stamp와 별개로 로컬/원격 trail을 CPU chunk에도 반영한다. face별 픽셀 안에서 구면 거리 계산이 반복된다. 이미 깎인 픽셀 생략과 stamp 간격 제한은 보존한다.

- brush 내부/외부는 dot·cos 경계로 먼저 판정하고 경계 감쇠 구간에서만 acos를 계산하는 동등식 최적화를 검토한다.
- 필요한 tile의 방향 벡터만 캐시한다. 전역 모든 픽셀의 XYZ를 Float32로 저장하면 약 240MiB여서 가벼운 게임에 부적합할 수 있다.
- 같은 trail segment의 상수·face bounds를 재사용하고 영향 없는 face/pixel 범위를 좁힌다.
- 연속 stamp를 하나의 analytic capsule로 바꾸는 것은 결과가 달라질 수 있는 별도 알고리즘 변경이다. 서버와 클라이언트의 algorithm version, quantization, golden output을 함께 갱신해야 한다.

검증: 기존 snow depth/network 테스트, TS와 Java의 동일 입력 byte 결과, face seam·큰 반경·hardness 경계·restore 후 재조각.

### N03. 네트워크 눈 반영과 전체 refresh 합치기 — P1/P2 [C, H]

근거: [snowSync](../frontend/src/features/network/snowSync.ts).

원격 trail은 소켓 처리에서 CPU/GPU stamp로 이어지고, restore는 flush까지 수행한다. snapshot은 압축 해제·chunk 비교·pending local 재생 후 변경 시 50ms 타이머로 refresh를 합친다. 이 작업은 Scene Monitor의 동기 프레임 시간에 온전히 잡히지 않는다.

- trail/restore 수·영향 픽셀·snapshot 반영/재생/refresh 시간을 독립 계측한다.
- gameplay state 반영 순서와 visual flush를 분리한다. 승인된 이벤트를 버리지 않고 시각 업로드만 묶는다.
- snapshot 변경 chunk를 N01에 전달하고 전역 refresh를 피한다. pending local replay는 영향 chunk를 좁혀도 기존 revision semantics를 유지해야 한다.
- 압축 해제 이후 byte 변환·비교·replay가 큰 경우 worker를 검토한다. 오래된 epoch/revision 결과를 폐기하는 기존 방어를 보존한다.
- snow chunk interest 구독, revision gap 복구, 로컬 ack 중복 stamp 회피는 이미 있으므로 제거하지 않는다.

### N04. 눈 자국의 표면 조회·클리핑·할당 — P2 [C, H]

근거: [SnowballSkidMarks](../frontend/src/features/snowball/SnowballSkidMarks.tsx), [terrainSurfaceIndex](../frontend/src/features/planet/terrainSurfaceIndex.ts).

이동 간격/공중/사망 gate와 geometry 부분 갱신, 만료 시각 기반 정리가 존재한다. 자국을 추가할 때는 행 샘플, triangle 생성, 지형 클리핑이 남는다.

- `sampleInto`와 이전 행의 triangle 결과를 재사용한다. 같은 triangle 안의 segment는 빠른 경로로 처리한다.
- clip vertex와 index용 scratch pool/ring buffer를 사용한다. 일반적인 segment에서 임시 객체를 만들지 않도록 한다.
- 시각 segment 간격과 subdivision을 화면 오차·곡률에 맞추고 프레임별 추가 작업에 상한을 둔다.
- 남은 시각 작업은 이어서 처리하되 눈 제거·점수·서버 trail의 규칙과 혼합하지 않는다.
- 검증: `_test-trail-terrain-clipping`, `_test-snow-trail-turns`, 급회전·급경사·최대 반경·멀리서 가까이 접근 시 끊김.

### N05. 충돌 후 눈 언덕 geometry 갱신 — P2 [C, H]

근거: [SnowImpactHillRenderer](../frontend/src/features/planet/snow/impact/SnowImpactHillRenderer.tsx).

hill 데이터 변경이 geometry 생성·normal 계산으로 이어질 수 있다. 최대 개수 제한만으로 변경 시 스파이크는 없어지지 않는다.

- topology를 유지하고 바뀐 hill/vertex 범위만 갱신한다. normal도 영향 범위 기준으로 계산한다.
- 공간 cell별 bounds·컬링·batch를 적용하고 장거리 누적 비용을 계측한다.
- 외부에서 생성해 전달한 geometry의 dispose 소유권을 확인한다. 실제 누수는 장시간 메모리 측정으로 판정한다.

## 7. 엔티티·아이템·UI

### E01. 적별 ECS 전체 검색 제거 — 완료 [C]

근거: [EnemyRenderer](../frontend/src/features/enemy/EnemyRenderer.tsx), [EnemyHealthBar](../frontend/src/features/enemy/components/EnemyHealthBar.tsx).

`5f51b96`에서 EnemyRenderer는 생성한 entity를 직접 보관하고, EnemyHealthBar는 entity를 캐시해 참조가 없거나 죽었거나 id가 달라졌을 때만 다시 찾는다. 과거의 적별 상시 전체 검색을 현재 병목으로 취급하지 않는다.

후속 검증은 처치·재생성·scene/session 전환의 참조 수명과 HP 표시 일치다. 드문 재탐색까지 제거하는 registry는 측정상 필요할 때만 도입한다. `screenAim`의 전투 후보 검색은 Q03의 별도 문제다. 적 shader 공유와 그림자 제거도 반영돼 있으므로 적 shadow 비용을 가정해 우선순위를 세우지 않는다.

### E02. 원격 객체의 시각 갱신 LOD — P2 [C, H]

근거: [RemotePlayerRenderer](../frontend/src/features/player/RemotePlayerRenderer.tsx), [절차 애니메이션](../frontend/src/features/player/hooks/useProceduralPlayerAnimation.ts), [StunStars](../frontend/src/features/graphic/effects/StunStars.tsx).

원격 pose 보간, bone/절차 애니메이션, 상태 효과 콜백을 거리·가시성에 따라 나눌 수 있다.

| 대상 | 실험할 갱신 정책 | 항상 유지할 것 |
| --- | --- | --- |
| 로컬/가까운 전투 대상 | 매 시뮬레이션 및 렌더 | 입력·충돌·정확한 조준 |
| 중거리 | 애니메이션 15~30Hz + pose 보간 | 최신 서버 상태·피격 이벤트 |
| 원거리 | 애니메이션 5~10Hz, 단순 모델 | 접근/순간이동 시 즉시 복귀 |
| 화면 밖·상호작용 밖 | 시각 갱신 휴면 | authoritative 상태와 수명 |

값은 품질 실험의 시작점이다. 멀리 보여도 장거리 무기·그림자·오디오에 기여할 수 있으므로 `visible` 하나로 전부 중지하지 않는다. stun이 끝나고 fade도 끝난 객체는 위치/scale 쓰기를 중지한다. 공유 geometry/material을 사용해 플레이어별 같은 장식 geometry 중복도 줄인다.

### E03. 아이템 행렬·색상·숨김 slot 갱신 — P1/P2 [C]

근거: [DropItemInstances](../frontend/src/features/items/components/DropItemInstances.tsx), [ItemField](../frontend/src/features/items/components/ItemField.tsx), [EnemyDropItemBridge](../frontend/src/features/enemy/lifecycles/EnemyDropItemBridge.tsx).

DropItemInstances는 매 프레임 활성 아이템의 id hash·up·색상·행렬을 계산하고, 남은 256 capacity까지 두 mesh의 숨김 행렬을 다시 쓴다. 아이템이 없어도 속성을 dirty로 표시한다. ItemField도 slot별 회전/부유·행렬 업로드를 수행한다.

1. id phase·up basis·색상·scale은 spawn/type 변경 때 계산한다.
2. 슬롯 수명 변경과 animation 갱신을 분리한다. 빈 상태에서는 버퍼 갱신을 중지한다.
3. allocated capacity는 유지하고 실제 `count`만 조절하는 경로를 검증한다. 현재 코드가 의도한 material/light pipeline 안정성을 보존하고, 0 → 1 전환에서 WebGPU 오류·재컴파일이 없는지 확인한다.
4. 단순 회전/부유는 instance attribute와 시간 uniform으로 shader에서 계산한다. CPU pickup 위치는 기존 authoritative 기준을 유지한다.
5. pickup은 근처 cell 후보만 조사한다. EnemyDropItemBridge의 retry 집합 정리는 item revision이 바뀔 때 수행한다. retry 간격과 경쟁 pickup 복구를 보존한다.

검증: 0/1/256개, 연속 획득·drop, 안정적인 phase, 먼 아이템 제외, 대형 눈덩이 pickup, 서버 거절 후 retry.

### U01. 위치 발행과 React HUD 구독 분리 — P1 [C, H]

근거: [PlayerRenderer](../frontend/src/features/player/PlayerRenderer.tsx), [Hud](../frontend/src/features/ui/Hud.tsx), [PlayerCompass](../frontend/src/features/ui/components/PlayerCompass.tsx).

PlayerRenderer는 프레임마다 위치를 store에 발행한다. 동일 좌표 guard는 있지만 이동 중에는 구독자가 갱신된다. `Hud`는 전체 store를 구독한다. 이 Hud/Minimap은 실제 활성 장면·개발 UI 설정에서 표시되는지 함께 기록해 일반 게임 비용과 구분한다.

- 시뮬레이션/카메라용 고빈도 pose는 mutable registry/ref에 보관한다.
- UI에는 필요한 필드만 selector로 구독하고, 좌표/거리 표시는 5~10Hz·표시 정밀도로 양자화한다.
- health·ammo·사망 등 의미 있는 상태 변화는 즉시 반영한다. 모든 UI를 무조건 낮은 Hz로 제한하지 않는다.
- Compass는 약 16ms 간격의 별도 rAF에서 marker 배열과 React state를 다시 만든다. heading transform과 marker 내용 갱신을 나누고 marker는 10~20Hz/변경 시 갱신한다.
- heading 시각 보간은 ref/CSS transform을 사용하고 숫자/텍스트가 같으면 React 갱신을 생략한다.
- 검증: React commit 수, main-thread UI 시간, 정지·회전·원격 인원 증가 시 할당량. Scene Monitor 외부 비용도 기록한다.

### U02. 이름표·health bar 중앙 projection — 다인 P2 [C, H]

근거: [NameTagLabel](../frontend/src/features/nameTag/components/NameTagLabel.tsx), [EnemyHealthBar](../frontend/src/features/enemy/components/EnemyHealthBar.tsx).

이름표는 플레이어별 Drei `Html`을 사용한다. 주석의 priority 설명과 실제 전달 props는 다르므로 실행 순서는 설치된 Drei/R3F 구현으로 확인한다.

EnemyHealthBar에는 이미 거리 45, 화면 포함 여부, 최근 피격 3초, HP 비율 변경 임계값에 따른 갱신 제한이 있다. 이 조건을 신규 최적화로 계산하지 않는다. 아래 중앙 projection은 남아 있는 다인 DOM 비용이 확인될 때의 후속안이다. 나침반은 이제 Ember에서도 활성화되므로 U01의 HUD 기준 측정에 포함한다.

- 표시 대상에 거리·화면 bounds·제품상 필요한 최대 표시 수를 적용한다.
- 중앙에서 camera matrix를 한 번 준비하고 이름표 좌표를 모아 DOM transform을 갱신한다.
- 이름·HP 텍스트는 이벤트 시, 위치는 변화 임계값 이상일 때 갱신한다.
- 인원이 매우 많으면 glyph atlas/sprite 기반 이름표를 별도 비교한다. 폰트 선명도·접근성·가독성 비용이 있어 기본 선택은 아니다.

### U03. 별도 rAF와 debug UI 수명 — P1/P2 [C, H]

- Crosshair는 Q03과 함께 위치 측정을 캐시한다.
- [WeaponHud](../frontend/src/features/ui/components/WeaponHud.tsx)의 빈 탄약 경고는 만료까지 rAF로 React state를 갱신한다. 단순 on/off 표시라면 단일 만료 timer와 CSS animation으로 충분한지 확인한다.
- Minimap은 지형/장애물 배경을 별도 canvas에 캐시하고 이동 marker만 갱신한다. 실제 표시 중에만 수행한다.
- 숨긴 debug 패널, Leva, overlay의 구독·rAF·타이머가 해제되는지 확인한다.
- 브라우저 비활성/복귀에는 시각 작업을 정지하되 기존 network activity lease와 복귀 동기화 정책을 따른다.

## 8. 파티클·날씨·시각 효과

### V01. 방출 중지가 시뮬레이션 중지로 이어지도록 — P1 [C, H]

근거: 설치된 `r3f-vfx/dist/index.js`의 useFrame, `core-vfx/dist/index.js`의 `update`/`runUpdate`, [LowPolyWeather](../frontend/src/features/weather/LowPolyWeather.tsx), [SlimeFragmentRenderer](../frontend/src/features/enemy/SlimeFragmentRenderer.tsx).

설치된 구현에서는 초기화된 시스템이 프레임마다 `system.update(delta)`를 호출한다. `stop()`/`autoStart=false`는 방출 상태를 제어하며, update 경로 자체에는 살아 있는 입자가 0일 때의 종료가 보이지 않는다. CPU fallback은 capacity 기준 update를 수행하고 GPU는 compute를 제출한다. `await computeAsync` 이후 작업은 모니터 동기 측정 밖으로 이어질 수 있다.

날씨에는 여러 시스템이 상주하고 Ember 파편은 1,536 capacity의 두 시스템을 유지한다. 안정적인 material/light 수명은 좋은 구조지만 비어 있는 시스템의 simulation까지 계속할 필요는 없다.

- `lastEmission + 최대 lifetime + trail 잔존 시간` 또는 정확한 alive 정보로 휴면 조건을 계산한다.
- 마지막 사망/정리 update까지 처리한 뒤 simulation/compute 제출만 멈춘다. 다음 burst·날씨 변경 시 즉시 깨운다.
- r3f-vfx의 공개 pause 지원 여부를 확인한 뒤 adapter/정식 fork/upstream 수정으로 관리한다. `node_modules` 직접 수정으로 끝내지 않는다.
- CPU fallback은 active slot 목록을 활용한다. 파티클 수가 적어도 capacity 전체를 훑는지 확인한다.
- sorting 기본값은 false이며 프로젝트 소스에서 명시적 활성화는 찾지 못했다. 현재 모든 시스템이 sort 비용을 낸다고 간주하지 않는다. 향후 sort를 쓰는 효과만 pass/빈도/블렌딩 요구를 따로 측정한다.
- compute 제출 결합은 데이터 의존성과 barrier를 확인한 뒤 진행한다. 무조건 비동기 호출을 병렬로 던지지 않는다.

완료 조건: 입자 소멸 후 10초간 update/compute 제출 0, 첫 재방출 정상, 날씨 전환·연속 폭발·stun 종료·세션 변경·WebGL fallback 정상. 빈 시스템의 material/resource는 필요에 따라 유지한다.

### V02. 무기 이펙트의 CPU animation과 업로드 — P1/P2 [C, H]

근거: [WeaponFireFxRenderer](../frontend/src/features/weapon/WeaponFireFxRenderer.tsx).

이미 bounded pool과 instancing을 사용한다. 남은 개선점은 비어 있는 batch의 갱신, 매 프레임 행렬/색상 작성, 정적 spawn 속성의 반복 전송이다.

- spawn position/direction/color/birth/lifetime을 한 번 기록하고 간단한 궤적·scale·fade는 shader 시간으로 계산한다.
- 동적 충돌이 필요한 효과만 CPU로 갱신한다. 만료 정리는 다음 만료 시각이 되었을 때 수행한다.
- tracer/impact별 active count와 dirty range를 유지한다. local hit feedback은 예산 대기 때문에 늦추지 않는다.
- 검증: 동시 발사, pool 재사용 시 이전 색/방향 잔존, 만료 후 draw/업로드, 시각 명중 위치.

### V03. 날씨 overlay·biome 샘플·번개 후보 — P2 [C, H]

근거: [WeatherScreenOverlay](../frontend/src/features/weather/WeatherScreenOverlay.tsx), [EmberLeafWeather](../frontend/src/features/planet/ember/EmberLeafWeather.tsx), [LowPolyWeather](../frontend/src/features/weather/LowPolyWeather.tsx).

- 화면 날씨는 별도 WebGL canvas와 rAF를 사용한다. idle 갱신 제한은 이미 있다. visible 상태의 CSS 변수 쓰기·크기 읽기는 resize dirty 갱신으로 분리한다.
- 정적인 frost 상태는 입력이 바뀔 때만 갱신한다. 메인 post에 합치는 방법은 별도 context/합성 비용이 실제로 큰 경우에 비교한다.
- Ember 낙엽은 매 프레임 지형 noise elevation/biome을 계산한다. 위치 cell 또는 짧은 시간 기준으로 캐시하고 경계 접근 시 다시 조회한다.
- 번개가 나무 후보를 찾을 때 장면 traverse와 instance 행렬 읽기를 한다. 이는 번개 이벤트 비용이다. 정적 registry/공간 index에서 후보를 가져오도록 바꾼다.
- 바람·시간·천체의 작은 uniform 쓰기는 낮은 우선순위다. TimeSystem의 store 갱신 제한은 이미 있으므로 불필요한 React 재구성 여부만 추가 확인한다.

## 8A. TPS 변경과 추가 전투 효과

### T01. TPS pose·입력 의존성 보존 — P0 계약 정리 / P2 재배치 [C, H]

근거: [TPS 이동](../frontend/src/core/systems/updateTpsPlayerMovement.ts), [카메라 갱신](../frontend/src/core/systems/updateBasicCameraPosition.ts), [총구 계산](../frontend/src/features/weapon/weaponMuzzle.ts), [무기 tick](../frontend/src/features/weapon/lifecycles/WeaponGameplayTick.tsx).

현재 TPS는 비조준 시 이동 방향으로 몸체를 돌리고, ADS 또는 발사 후 유지 시간에는 카메라 방향을 보며 좌우·뒤 이동한다. 카메라는 위치를 추적 보간하지만 마우스 회전은 즉시 반영한다. 몸체 weaponAnchor와 카메라 조준 방향의 pitch로 무기 표시를 만들며, 조준 ray 자체는 카메라 기준이다. 이 관계를 비용 절감과 함께 바꾸면 조작감 변경이 섞인다.

- 입력·camera pose·body pose·weapon anchor·aim result에 사용한 frame/revision을 개발 계측에 표시한다. movement(-100), weapon input(-4), camera(-3), hitscan(0.5), held weapon(0.75), PlayerRenderer(1)의 의존성을 먼저 확인한다. 숫자만 재정렬하지 않는다.
- 입력/회전 delta·recoil·shake 소비는 프레임당 한 번을 보장한다. 이전 프레임 값을 의도적으로 사용하는 경로와 확정 pose를 요구하는 경로를 구분한 후 A03을 적용한다.
- HUD용 조회/발행과 물리·전투 상태를 분리한다. cooldown·열·에너지·탄약·blink/katana 이동은 표시 빈도를 낮추더라도 gameplay 단계에서 정확히 갱신한다.
- 계약 확인 후 `PlayerFrameContext`에 확정 pose와 자주 읽는 값을 재사용하는 방안을 비교한다. 새 snapshot 할당이나 전역 invalidation 비용이 더 크면 기존 직접 접근을 유지한다.

검증: 비조준 이동 → ADS strafe → 연속 사격 → 발사 유지 시간 종료, 어깨/엎드리기 전환, 스코프 FOV·감도, 근접 벽·총구 시차, 극지 up 변화, blink·사망·순간이동·scene 전환. 카메라 추적 snap과 원격 teleport snap은 이미 구현돼 있으며 재구현 대상이 아니다. 입력에서 화면 반영까지 프레임 수와 명중 결과를 전후 비교한다.

### T02. ADS·레이저·발사 쿼리의 조건부 재사용 — P1 [C, H]

근거: [hitscan 발사](../frontend/src/features/weapon/systems/updateHitscanFireSystem.ts), [screenAim](../frontend/src/features/weapon/screenAim.ts).

연속 레이저는 trigger가 유지되는 동안 cooldown 검사 전에 `resolveAimRay`를 호출한다. 같은 프레임에 ADS screenAim과 실제 발사 쿼리가 더해질 수 있다. 단순히 모든 ray를 하나로 합치지 않고 실제 호출 조건과 중복률을 측정한다.

1. 호출 목적을 ADS 표시 / beam 표시 / 실제 발사로 구분하고 physics cast·적 후보 수·정확 mesh 검사·행렬 갱신 횟수를 집계한다.
2. 동일 프레임에서 origin·direction·range·제외 body·충돌 규칙·world/pose revision이 같은 결과만 공유한다. 중앙 ray와 DOM crosshair ray, spread가 있는 ray는 같다고 가정하지 않는다.
3. frame 내부 cache부터 적용한다. 카메라·대상·장애물이 움직일 수 있으므로 이전 프레임 명중 결과를 실제 발사에 재사용하지 않는다. 소비자 간 pose가 바뀌면 cache도 무효화한다.
4. Q03의 공간 후보 축소와 rect 캐시를 결합한다. T01의 pose 계약이 확인되기 전에는 행렬 갱신을 제거하지 않는다.

완료 조건: 단일·연속 사격, 적 앞 장애물, 근접 벽, ADS 전환, 분산 사격에서 명중/서버 payload 의미가 같고 실제 query 수와 해당 구간 CPU가 줄어든다. 중복이 드물면 cache 도입을 보류한다.

### T03. 드론·약점 표시·원거리 탄의 활동 상태 — P1/P2 [C, H]

근거: [AutoAttackDrones](../frontend/src/features/progression/AutoAttackDrones.tsx), [EnemyWeakPointMarkers](../frontend/src/features/enemy/EnemyWeakPointMarkers.tsx), [EnemyProjectileRenderer](../frontend/src/features/enemy/EnemyProjectileRenderer.tsx).

| 대상 | 현재 구조 | 실험할 변경 | 지켜야 할 동작 |
| --- | --- | --- | --- |
| 드론 | 16 capacity instancing, 매 프레임 seen Set·player phase 계산·행렬 갱신 | phase 캐시, 재사용 visited 구조, 활성/잔여 상태가 없으면 업로드 생략 | 다른 효과가 사용하는 dronePositions registry와 원격 linger 수명 |
| 약점 marker | 스코프 사용 시 전체 적 검색, 128 capacity, 비활성에도 update flag 설정 | 스코프 OFF 전환에서 count=0을 한 번 반영하고 휴면; 활성 때 후보/변경량 계측 | 서버와 일치하는 약점 위치/크기, 의도된 depthTest=false 표시 정책 |
| 적 탄·impact | 128/32 capacity, snapshot 순회·seen Set·impact filter·matrix upload | 빈 상태 조기 종료, Set 재사용, 만료 관리, 변경 범위 갱신 | 서버 유도탄/피해 권한, 현재 최대 120ms 외삽, despawn/impact 처리 |

빈 상태 검사는 신규 이벤트와 snapshot 수신을 처리한 뒤 수행한다. 마지막 객체 제거 때 count를 0으로 반영하고 재활성화가 즉시 동작해야 한다. 드론·탄을 shader animation으로 옮기는 것은 CPU anchor 소비와 서버 보정을 보존할 수 있을 때만 후속 실험한다.

기준 장면은 효과 없음 / 각 효과 단독 / ADS 레이저+드론+원거리 탄 동시 활성으로 나눈다. 증강 rank와 실제 활성 수를 기록하고 평균뿐 아니라 생성·만료·전환 프레임 p99, GC, 버퍼 갱신량을 비교한다. E03/V02/A02와 같은 구현을 공유하되 절감치를 중복 합산하지 않는다.

## 9. 네트워크와 서버 확장성

서버 CPU는 클라이언트 Scene Monitor의 5~8ms와 별도 지표다. 아래 개선은 서버 tick 지연과 접속자 증가 시 클라이언트 이벤트 처리량을 줄이는 방향이다.

### B01. 서버 전체 room 직렬 flush 분리 — 서버 P1 계측 / P2 [C, H]

근거: [DedicatedSocketHandler](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedSocketHandler.java), [DedicatedRoomRuntime](../backend/src/main/java/com/example/planet_server/dedicated/DedicatedRoomRuntime.java).

**부분 완료:** `22d4885`에서 `flushWorldStates()`의 적·이동·진행 tick을 handler lock 밖으로 옮겼다. 현재 전송 단계인 `sendWorldStates()`는 synchronized이고, 50ms 간격 단일 scheduler 및 room 내부 동기화는 남아 있다. 따라서 handler lock 분리를 다시 구현하지 않고, room 간 직렬 실행·전송 lock·직렬화의 잔여 비용을 각각 측정한다. RTDB 작업을 분리한 기존 보호는 유지한다.

- room별 tick/queue/lock 대기/직렬화 시간과 p95/p99를 계측한다.
- room을 고정 worker stripe에 배정해 room 내부 순서는 보존하고 서로 다른 room의 진행을 분리한다.
- state mutation 뒤 immutable outgoing snapshot을 만들고 직렬화/전송은 가능한 범위에서 lock 밖으로 이동한다.
- membership commit, epoch/generation stamping, join/leave, lease 소유권을 같은 순서 모델로 옮긴다. `synchronized`만 제거하는 변경은 하지 않는다.
- overload에서는 위치 snapshot을 최신 상태로 합칠 수 있지만 damage/death/아이템 결과 등 의미 있는 이벤트를 임의로 버리지 않는다. queue 길이와 최고 나이를 제한·관측한다.

### B02. 서버 terrain triangle broadphase — 서버 P1/P2 [C, H]

근거: [CombatCollisionWorld](../backend/src/main/java/com/example/planet_server/dedicated/CombatCollisionWorld.java).

tile AABB 뒤 각 triangle의 bounds와 교차를 순회한다. triangle마다 임시 Vec3를 만들지 않는 scalar 최적화는 이미 적용되어 있다. 이동 지면과 전투 ray에서도 쓰이므로 후보 수를 줄이는 구조 개선이 남는다.

- 정적 tile 내부 BVH를 만들고 ray의 가까운 node부터 탐색한다. nearest hit보다 먼 node는 건너뛴다.
- radial groundPosition은 인접 지형 cell/triangle 캐시를 활용한다. 일반 전투 ray는 BVH 정확 경로를 유지한다.
- dynamic CombatStructures는 별도 bounds index와 revision으로 처리한다.
- 검증: 기존 CombatAuthority/Structures/EnemyTerrainReaction 테스트와 무작위 ray의 기존 구현 대조, tick당 방문 node/triangle 수.

### B03. AOI·delta·직렬화 — 다인 P2/P3 [C, H]

- **부분 완료:** outgoing wire 벡터 반올림이 적용됐다. 추가 정밀도 축소를 무조건 진행하지 말고 현재 bytes와 오차를 기준으로 삼는다. 이는 binary protocol이나 AOI 구현 완료를 뜻하지 않는다.
- `wire()`는 payload를 `mapper.convertValue`로 Map으로 만든 뒤 envelope에 넣는다. typed envelope 또는 이미 만들어진 immutable payload를 재사용해 중간 tree 변환을 줄인다.
- transform 변경 감지·heartbeat, 서버 world delta, snow chunk interest/스냅샷 분할은 이미 존재한다. 전체 상태를 매 프레임 전송하는 구조로 오인하지 않는다.
- 인원수가 커지면 player/enemy/item에 공간 관심 영역(AOI)을 적용한다. 최대 무기 거리·눈덩이·속도·관측 범위를 포함한다.
- AOI 진입은 full state, 유지 중 delta, 이탈은 presentation 제거로 처리한다. 실제 despawn과 구분하고 epoch/revision gap 복구를 둔다.
- binary/양자화 protocol은 실제 bytes·JSON parse/serialize·allocation 비용이 확인된 뒤 적용한다. 월드 좌표 정밀도, quaternion 오차, protocol version과 fallback을 설계한다.
- 클라이언트 queue는 pose 갱신을 최신값으로 합치되 hit/restore/ack 순서와 정확히 한 번의 의미를 보존한다. authoritative 이벤트를 프레임 예산 때문에 유실시키지 않는다.

### B04. 서버 snow·적 갱신의 지역성 — 서버 P2 [C, H]

- 적 이동의 player 탐색·적 간 separation은 인원수에 따라 O(E×P + E²)로 커질 수 있다. 현재 상한에서 먼저 측정한 뒤 cell 이웃만 조회한다.
- 현재 EnemyBalance 설정과 실제 spawn 수를 고정해 melee 접근/대기 slot, 원거리 유도탄, 증강 자동 공격, 지면/LOS 쿼리, 직렬화 시간을 나눠 기록한다. 기본 cap 조정 전의 부하 수치와 직접 비교하지 않는다. 리스폰 첫 transform 보호와 서버 피해 권한을 보존한다.
- ground cache는 이동량·terrain revision·지지 상태로 갱신한다. AI 의사결정과 위치 적분 빈도는 분리할 수 있다.
- 서버 snow stamp는 N02와 같은 수학 최적화를 검토하되 TS/Java 결과 일치를 유지한다. revision 기반 snapshot cache와 전송 budget은 보존한다.
- 인증·친구·설정 API의 왕복 지연은 이번 런타임 CPU 작업의 주대상이 아니다. 플레이 중 빈번한 구독/재시도가 trace에 잡힐 때만 범위에 넣는다.

## 10. 공통 최적화 시스템 설계

개별 항목을 모두 별도 manager로 만들면 관리 비용이 늘어난다. 우선 S01, Q02에서 필요한 작은 서비스를 만들고, 실측 효과가 확인된 뒤 다른 소비자가 재사용하도록 확장한다.

### A01. 행성 공간 정보 서비스 — P2

```text
PlanetSpatialIndex
  planetId / coordinateRoot / geometryRevision
  staticColliderCells: cell → collider ids + bounds
  renderCells: cell → material batches + conservative bounds
  dynamicCells: cell → player / enemy / snowball / item ids
  terrainSurfaceIndex: direction → triangle / barycentrics / normal / biome
  activeColliderIds / dirtyCellIds
```

- 콜라이더·일반 동적 객체는 3D uniform grid를 첫 구현으로 삼는다. 구면 좌표 seam·극지 특수 처리가 필요 없고 swept volume 질의가 쉽다.
- 지형 radial query에는 기존 구면 bin 인덱스를 유지한다. 하나의 자료구조로 모든 질의를 대체하지 않는다.
- bounds가 여러 셀에 걸치면 중복 등록과 query stamp로 중복을 제거한다. 셀 크기는 실제 평균 후보 수와 업데이트 비용으로 선택한다.
- 정적 cell 데이터는 등록/파괴/복구에만 변경한다. dynamic cell은 객체가 셀을 건널 때 membership을 변경한다.
- 렌더 거리, 물리 보존 거리, pickup 거리, 서버 관심 거리는 서로 다른 query parameter로 둔다.
- 검증용으로 기존 brute-force 경로를 개발 옵션에 남기고 고정 seed sample에서 결과 집합을 비교한다.

### A02. 기능별 활동 상태 — P2

```text
ActivityState
  simulationRequired
  interactionRequired
  mainVisible
  shadowCascadeMask
  depthPassRequired
  visualUpdateInterval
  audioRelevant
  networkRelevant
```

`visible` boolean 하나로 물리·애니메이션·오디오·네트워크를 모두 끄지 않는다. 상태 전환은 셀 이동·카메라 projection·entity revision·scene lifecycle에서 계산한다. horizon 판정은 카메라 회전과 무관할 수 있지만 frustum 판정은 회전/FOV 변경에도 무효화해야 한다.

원거리 상호작용의 안전 여유는 최소한 `최대 상대 속도 × 갱신 지연 + 양쪽 bounds + 오차 여유`를 포함한다. 갱신을 미룬 동안 상대가 진입할 수 있는 범위를 보수적으로 준비한다.

### A03. 단계가 명확한 프레임 실행 — P1 정리 / P2

현재 주요 실행 순서는 다음과 같다. default priority 0 내 순서는 mount 순서에 영향을 받으며 이 도표가 정확한 개별 콜백 순서를 보증하지 않는다.

```mermaid
flowchart TD
    A["-110 콜라이더 스트리밍"] --> B["-100 로컬 movement"]
    B --> C["-4 입력 / -3 카메라"]
    C --> D["-2 무기·눈 gameplay / 물 depth"]
    D --> E["-1 행성 컬링"]
    E --> F["0 Rapier step·브리지 / 중력·시각 콜백"]
    F --> G["0.5 hitscan / 0.75 held weapon"]
    G --> H["1 렌더 / PlayerRenderer / network drain"]
    H --> I["2 원격 눈덩이"]
    I --> J["별도 rAF·소켓·timer·async compute"]
```

목표 순서는 아래와 같다. 단순 priority 숫자 일괄 변경으로 적용하지 말고 데이터 의존성과 기존 보정 로직부터 대조한다.

TPS의 몸체·카메라·총구 분리는 T01의 선행 검증 대상이다. 현재 priority만으로 실제 한 프레임 지연을 단정하지 않는다. 특히 PlayerRenderer에서 발행하는 anchor의 최신성, hitscan에서 사용하는 대상 pose, 카메라 입력 소비 횟수를 확인한 뒤 순서를 바꾼다.

1. 서버 이벤트 수신 큐 정리와 게임플레이에 필요한 상태 반영
2. 입력 snapshot과 필수 collider 준비
3. 정해진 simulation step: 중력·이동·충돌·성장·전투 상태
4. 물리 브리지와 확정 pose 발행
5. 카메라·시각 보간·bone → 조준/발사에 필요한 정확 pose 확정
6. 공간 활동 상태·컬링·LOD·필수 버퍼 갱신
7. shadow/depth/main/post 렌더
8. 낮은 빈도의 UI 발행과 남은 cosmetic 작업

시뮬레이션에서 이미 확정한 값의 불필요한 재조회·행렬 재계산을 줄이는 것이 목적이다. physics 이후 callback에 collider mutation을 넣을 경우 Rapier step 도중인지, contact event 처리 중인지 명시적으로 검증한다.

### A04. 작업 예산과 낮은 빈도 갱신 — P2

| 작업 | 실행 기준 | 예산 초과 시 |
| --- | --- | --- |
| 입력·로컬 충돌·명중·승인 이벤트 | 정해진 simulation 단계 | 누락하지 않음, 별도 overload 계측 |
| 가까운 collider 준비 | swept interaction 범위 | 안전 범위가 확보되도록 우선 처리 |
| shadow·depth | 패스별 invalidation | 보존 가능한 결과만 재사용 |
| biome·원거리 animation·marker | 변화 또는 정해진 간격 | 마지막 결과 보간/유지 |
| 눈 시각 refill·지형 visual 교체 | revision + 작업량 제한 | 이전 유효 결과 유지, 다음 프레임 계속 |
| 먼 cosmetic spawn | 거리·품질·capacity | 제품이 허용한 시각 정책 내 합치기/생략 |

- 작업 큐에 `revision`, `priority`, `estimatedCost`, `oldestRequestedAt`, `cancelKey`를 둔다.
- 단순 0ms timer 분산으로 완료 처리하지 않는다. 실제 한 번의 작업 크기와 메인 스레드 실행 시간을 제한한다.
- 매 프레임 모든 작업의 `performance.now()`를 과도하게 호출하기보다 block 단위로 예산을 확인한다.
- starvation을 막기 위해 대기 나이를 반영한다. 평균 CPU를 낮추고 몇 초 뒤 큰 작업이 몰리는 구현을 피한다.
- worker는 geometry 생성·refill·큰 immutable 계산부터 적용한다. 공유 Rapier world나 React state를 그대로 옮기는 대규모 이전은 마지막 선택이다.

### A05. 할당·리소스 수명·오디오 — P2/P3

- hot path에서 새 Vector/Quaternion/배열/Set/Map을 만드는 위치는 trace의 allocation과 GC로 우선순위를 정한다. 모든 객체 생성을 기계적으로 pool로 바꾸지 않는다.
- per-frame scratch, bounded ring buffer, typed array를 함수 소유권에 맞게 사용한다. 비동기 worker와 동기 query가 같은 scratch를 공유하지 않는다.
- 행성 왕복·접속/퇴장·눈덩이 재생성·그래픽 설정 변경을 20회 반복해 mesh, geometry, material, GPU buffer, collider, callback, listener 수가 원래 수준으로 돌아오는지 본다.
- 오디오는 현재 확인한 application 코드에서 대규모 프레임 순회가 두드러지지 않는다. voice 수·거리별 감쇠·동시 재생 상한을 계측하고 멀거나 끝난 positional audio의 수명을 관리한다. 기본 우선순위는 낮다.
- low preset은 단순 DPR 감소 외에 shadow pass 수, 시각 갱신 빈도, active effect capacity, 이름표 수처럼 CPU에 직접 영향을 주는 항목을 제공한다. gameplay 판정 정밀도는 preset으로 낮추지 않는다.

## 11. 기존 최적화와 유지할 동작

| 이미 있는 구조 | 계획에서 보강하는 부분 |
| --- | --- |
| horizon + frustum, main/shadow proxy, Debug 기준 카메라·bounds 표시 | 실측 후 계층 cell·캐스케이드/depth별 후보·변경 집합 |
| enemy entity 직접 참조/캐시, 공유 shader·그림자 제거 | 참조 수명 회귀, screenAim 후보 축소 |
| TPS 추적 카메라·몸체 anchor, 원격 teleport snap | pose 의존성 확인과 조건부 쿼리 공유 |
| 서버 tick의 handler lock 분리·wire 벡터 반올림 | room 간 실행 격리, 전송 lock·중간 직렬화 할당 |
| 정적 오브젝트 instancing, 일부 matrixAutoUpdate 해제 | 공간 batch 크기와 부분 갱신 |
| 식생 cascade 제외, near shadow proxy | 캐스케이드 시간 갱신 및 caster 후보 |
| 지형 LOD, worker, near cache, 먼 face batching | 화면 오차와 runtime 교체 스파이크 |
| collider 진입/해제 거리 차이와 생성 개수 제한 | 전체 후보 검색 제거와 안전 범위 |
| ground probe의 AABB 후보, 재사용 shape | temporal cache와 WASM 호출 수 |
| snow uint8 packing·dirty rect·부분 업로드 | CPU refill/stamp 및 snapshot 반영 |
| trail 이동 간격·부분 buffer·만료 관리 | 표면 조회/clip 재사용 |
| 이펙트 pool·instancing·capacity 제한 | 빈 시스템 휴면과 shader animation |
| 네트워크 변경 감지·heartbeat·delta·revision/epoch | AOI 확장·중간 할당·처리량 제한 |
| hidden tab 물리 pause와 복귀 처리 | 별도 시각 콜백/DOM 작업의 활동 상태 |

초기 로딩 worker 증설, shader 사전 준비, texture 다운로드 압축, 번들 splitting은 이번 실행 순서에 넣지 않는다. 단, 플레이 중의 geometry/texture 생성이나 shader 재구성 스파이크가 확인되면 해당 runtime 원인을 처리한다.

## 12. 실행 순서와 변경 단위

P0는 결과를 해석하기 위한 선행 작업, P1은 작은 변경 또는 우선 실험, P2는 구조 변경, P3는 비용 확인 후 진행할 후순위다. 난이도 소/중/대는 상대적 범위이며 일정 약속이 아니다.

| 순서 | 변경 단위 | 항목 | 난이도 | 효과를 확인할 지표 / 완료 조건 |
| ---: | --- | --- | --- | --- |
| 0 | 프로파일 보정·현재 전투 baseline·TPS pose 계약 | M01–M02, T01 | 중 | 새 balance·효과·컬링 설정 기록, 입력/pose 의존성 확인 |
| 1 | 정적 콜라이더 공간 index·active set | S01 | 중 | 정지 시 전체 검색 제거, 등록 수 증가에 둔감, 충돌 회귀 통과 |
| 2 | ADS/레이저 쿼리·rect 캐시·HUD selector | T02, Q03, U01 | 중 | 동일 query/React commit 감소, 조준·발사 의미 일치 |
| 3 | 빈 item/weapon/drone/projectile 갱신 제거 | E03, V02, T03 | 소~중 | active=0에서 불필요한 업로드 0, 재활성화 정상 |
| 4 | VFX 휴면 adapter | V01 | 중 | alive=0 후 compute/update 0, burst 지연 없음 |
| 5 | 그림자·물 패스 A/B | R01–R03 | 중 | CPU/GPU 패스 비용과 품질 비교로 채택 여부 결정 |
| 6 | ground probe 계측·원격 cache | Q01, Q07 | 중~대 | 다인 probe 반복 수 감소, 대형 구 접촉 보존 |
| 7 | 공통 표면 조회·조준 후보·예측 cache | Q02–Q04 | 중 | 실제 cast/triangle 조회 감소, 조준·궤적 회귀 통과 |
| 8 | 지형/얼음 runtime streaming 수명 | S02–S03 | 중 | 장거리 활성 수 상한, 생성 프레임 p99 개선 |
| 9 | 완료된 컬링의 비용 확인 후 계층/LOD 보강 | R04–R06, A01–A02 | 대 | 기존 membership 보존, draw·순회 절감이 분할 비용보다 큼 |
| 10 | 눈 refill·snapshot footprint | N01, N03 | 대 | recenter/복원 p99 감소, epoch/revision 정합성 |
| 11 | 눈 stamp·자국·언덕 계산 | N02, N04–N05 | 중~대 | 이벤트별 CPU·할당 감소, TS/Java 결과 일치 |
| 12 | 실행 단계·고정 simulation 실험·sleep | Q05–Q06, A03–A04 | 대 | 고주사율 CPU 감소, 입력/충돌 품질 유지 |
| 13 | 다인 시각/이름표·날씨/UI 갱신 | E02, U02–U03, V03 | 중 | 인원별 CPU 증가율 감소, 시각 품질 유지 |
| 14 | 서버 BVH·room 격리·남은 전송 lock/AOI/직렬화 | B01–B04 | 대 | 기존 tick 분리 유지, room별 p95/queue 개선, 권한/순서 보존 |
| 15 | 자원 수명·CPU 품질 옵션 정리 | A05 | 중 | 장시간 메모리 안정, low preset CPU 실제 감소 |

순서 2~4는 1과 독립적으로 진행할 수 있다. T02의 쿼리 공유는 T01 pose 계약을 확인한 뒤 적용한다. 순서 5에서 패스 CPU가 지배적이면 R01/R02를 앞당기고, 순서 0에서 물리/눈 스파이크가 지배적이면 해당 항목부터 진행한다. 서버 변경은 클라이언트 최적화 완료를 기다릴 필요가 없지만 별도 배포·회귀 범위로 관리한다. E01·기본 컬링·서버 tick의 handler lock 분리는 이미 완료된 부분이므로 실행 순서에서 제외했다.

### 측정 결과에 따른 우선순위 재배치

| 관측 | 다음 실험 |
| --- | --- |
| 완전 정지에서도 CPU 높음 | S01, V01, E03, R01/R02 |
| 이동할 때만 계속 높음 | Q01/Q02, R04/R05, N04, U01 |
| 카메라 회전에서 증가 | render list·shadow·depth·frustum 후보·UI projection |
| 인원이 늘면 증가 | Q07, E02, T03, U02, B03 |
| ADS·레이저·증강 효과에서 증가 | Q03, T01–T03; query 중복과 활성 인스턴스/GC를 분리 |
| 주기적 250ms/500ms spike | biome·모니터 집계·HUD/timer의 실행 프레임 분포 |
| 장거리 이동 뒤 점점 증가 | S03 활성 chunk, collider/mesh/callback 수명 |
| 눈 복원/동기화 순간 멈춤 | N01/N03의 CPU refill·local replay |
| GPU만 높음 | 해당 pass 해상도/triangle/overdraw; CPU 절감으로 보고하지 않음 |
| Scene Monitor는 낮지만 체감 멈춤 | 별도 rAF·소켓·async compute·GC·React·layout trace |

## 13. 검증 계획과 종료 기준

### 기존 회귀 자산

아래는 구현 시 실행할 테스트 목록이다. 이번 문서 작성에서 전체 제품 회귀를 실행했다는 뜻은 아니다. 실제 실행 방법은 각 script와 package/Gradle 설정을 따른다.

- 공간/충돌: `_test-object-collider-stream.ts`, `_test-terrain-surface-index.ts`, `_test-snowball-ground.ts`, `_test-large-snowball-contact.ts`, `_test-jump-support.ts`, `_test-knockback-ground.ts`, `_test-ice-plate-collision.ts`.
- 눈: `_test-trail-terrain-clipping.ts`, `_test-snow-trail-turns.cjs`, `_test-snow-network-sync.ts`, `_test-snow-depth-compute.ts`.
- 무기/그래픽/통신: `_test-hitscan-aim.ts`, `_test-weapon-fx.ts`, `_test-graphics-settings.ts`, `_test-network-activity.mjs`, `_test-combat-authority.ts`.
- 현재 추가 자산: `_test-planet-culling-frustum.ts`, `_test-augments.ts`, 서버 `EnemyBalanceTest`. Frustum 테스트는 geometry/instance·shadow 분리·FOV·WebGPU projection을 확인하지만 실제 GPU 렌더·TPS 입력 지연·전체 장면의 시각 품질을 보증하지 않는다.
- 서버: CombatLoadTest, ProgressionLoadTest, WorldStateDeltaTest, EnemyTerrainReactionTest, CombatStructuresTest, CombatAuthorityTest, SnowWorldStateTest, ActivityLeasesTest. 위 frontend script와 backend 테스트 파일의 존재를 확인했다.

### 기능 시나리오

1. Snow/Ember 각각 정지·달리기·대시·점프·산봉우리·급경사·얼음 경계.
2. 작은/최대 크기 눈덩이, 급회전, 오브젝트 파괴/복구, 무적 해제와 넉백.
3. 원격 플레이어/눈덩이 증가, 적 최대 수, 드롭 최대 수, 연속 발사/폭발/스킬.
4. 지형/컬링/LOD 경계, 화면 밖 caster의 그림자, 물·구름·투명 오브젝트.
5. 눈 snapshot/restore와 local trail 동시 발생, reconnect·장면 변경·늦은 worker 결과.
6. WebGPU/WebGL, low/high, 창 resize/DPR 변경, 탭 비활성 후 복귀.
7. 10분 이동과 20회 scene/session 전환 후 CPU·메모리·등록 자원 수 안정성.
8. T01의 TPS 전환 시나리오와 T02의 중앙/조준점/분산 ray 차이, T03의 효과 동시 활성·빈 상태 복귀.
9. 기본 게임 카메라로 성능 측정 후 별도로 Debug Camera를 상공으로 이동: showCulling 및 showCullingBounds를 켜고 basicCamera 기준 main membership·그림자 유지 확인.

현재 live bot 구현을 확인한 것으로 간주하지 않는다. 다인 부하는 실제 클라이언트 또는 명시적으로 만든 재현용 snapshot/입력 생성기로 조성하고, 네트워크 없는 render-only 부하와 실제 서버 부하를 구분한다.

### 변경별 결과 기록 양식

```text
항목 ID / commit / 기능 flag:
하드웨어 / 브라우저 / backend / preset / 해상도 / DPR:
장면 / 인원 / 적·아이템·collider 수 / 재현 seed 및 경로:
EnemyBalance / 증강 rank / 드론·탄·효과 수 / TPS·ADS·FOV / debug 표시:
예열·측정 시간 / 반복 횟수 / 모니터 ON·OFF:
before → after: CPU p50 / p95 / p99 / max, frame deadline 초과율
GPU p95 / 해당 구간 호출당 p95 / 호출 수 / 할당·GC:
서버 tick p95·최대 queue 나이(해당 시):
시각 품질 및 기능 회귀 결과:
채택 / 보류 / 철회와 이유:
```

같은 입력 재현에서 반복 측정 변동보다 큰 개선이 있고, correctness·입력 지연·GPU·메모리 퇴행이 없으면 채택한다. ms 단위 효과를 중복 합산하지 않고 최종 통합 상태를 다시 측정한다. 큰 구조 변경은 feature flag로 이전 경로와 비교하고 회귀 시 되돌릴 수 있게 나눈다.

## 14. 조사 결과물과 현재 상태

- 이 문서: 확인한 문제, 설계, 순서, 검증 기준.
- [전체 소스 탐색 목록](runtime-cpu-audit-inventory.md): 767개 파일의 탐색 범위와 반복 실행 진입점.
- [재현 스크립트](performance/audit-runtime.mjs): 목록 재생성 및 실제 collider stream 구현의 분리 벤치마크.
- [최근 벤치마크 JSON](performance/collider-stream-benchmark.json): 과거 실행 시각·환경·합성 조건·등록 수별 분포. 이번 개정에서 재측정하지 않았다.
- 계획 개정 시점에는 제품 코드를 변경하지 않았다. 이후 구현 상태와 검증 결과는 [실행 기록](performance/runtime-cpu-progress.md)에 별도로 기록한다. 성능 개선 수치는 구현 후 같은 환경에서 검증해야 한다.

문서 검증: 계획 및 탐색 목록의 로컬 파일 링크 존재 확인, 항목 ID 중복 없음, Markdown 코드 블록 짝·문자 인코딩·후행 공백 검사 통과. 조사 스크립트 문법 검사 및 실행 통과. 제품 코드를 바꾸지 않았으므로 전체 제품 빌드/회귀 테스트는 이번 조사에서 수행하지 않았다.

2026-10-24 검증: 문서 3개의 로컬 링크·코드 블록·44개 고유 ID 확인, `git diff --check`, 조사 스크립트 문법 검사 및 inventory-only 실행 통과. 기존 `_test-planet-culling-frustum.ts`, `_test-hitscan-aim.ts`, `_test-augments.ts`를 frontend의 tsx로 실행해 통과했다. Hitscan 테스트에는 Rapier 초기화 API 및 AudioManager 미준비 경고가 출력됐다. 이 테스트 결과는 브라우저 성능 측정이나 전체 TPS 조작감 검증을 대신하지 않는다.

검토 기준은 저장소의 React 19, R3F 9 계열, Three 0.182 계열, react-three/rapier 2.2 계열 및 설치된 VFX 구현이다. 최신 라이브러리 API로 업그레이드하는 것을 최적화의 전제로 두지 않는다.
