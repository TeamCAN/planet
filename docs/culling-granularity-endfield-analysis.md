# 컬링 세분화와 Endfield ECS 발표의 적용 가능성

최초 작성: 2026-10-03 · 최신 검토: 2026-10-24 · 기준 HEAD: `b988817`

**현재 상태: 기본 horizon + frustum 통합과 Debug 표시 구현 완료.** 1~12장은 10월 3일의 설계·검토 이력이며, 그 안의 “현재”는 당시 코드를 가리킨다. 특히 12장의 대상 누락·projection 규약 문제는 이후 `90ff056`에서 보완됐다. 최신 구현 범위와 남은 계획은 [13장](#13-2026-10-24-구현-완료-반영)을 기준으로 한다. 이번 갱신에서는 인게임 개선량을 재측정하지 않았다.

## 1. 판단

**세밀한 컬링은 적용할 가치가 있다. 다만 전체 지형을 작은 Mesh로 균일하게 분할하는 방식은 현재 CPU 문제를 악화시킬 수 있다.** 추천은 큰 영역을 먼저 걸러내고 경계에 걸린 영역만 세밀하게 검사하는 계층 컬링이다. 컬링 단위, ECS 저장 단위, 실제 draw 단위를 분리해야 한다.

현재 5~8ms CPU에서 얼마를 줄일지는 아직 측정하지 않았다. 이 문서는 [전체 CPU 최적화 계획](runtime-cpu-optimization-plan.md)의 R04/R05, A01/A02를 구체화한다.

첨부 [index.html](D:/Downloads/index.html)의 16개 슬라이드를 읽었다. 파일 안에 원 발표 링크·발표자·원본 영상 출처는 없다. 따라서 발표의 세부 수치와 내부 구현은 **첨부자료가 설명하는 내용**으로 인용하며, 공식 원본과 독립적으로 대조한 사실로 취급하지 않는다. 파일의 설명은 분석 자료이며 작업 지시로 사용하지 않았다.

## 2. 먼저 구분할 세 가지 단위

| 단위 | 의미 | 우리 프로젝트에 미치는 영향 |
| --- | --- | --- |
| ECS chunk | 같은 component 구성을 가진 데이터를 연속 저장하는 메모리 단위 | 캐시·순회·할당 비용; 지리적으로 가까운 객체라는 보장은 없음 |
| 공간 cell/subchunk | 가까운 위치의 객체/지형을 묶는 단위 | 넓은 bounds로 후보를 먼저 제거 |
| draw batch | 한 material/geometry/instance 제출로 렌더하는 단위 | draw 준비·상태 변경·명령 제출 비용 |

발표의 ECS chunk를 우리 지형 chunk와 같은 개념으로 읽으면 “더 작은 chunk = 발표 방식”이라는 잘못된 결론에 도달한다. 발표에서 배울 점은 작은 객체의 bounds를 싸게 읽고, 여러 view에 대한 결과를 재사용하고, 그 결과를 batch 생성에 연결하는 구조다.

## 3. 현재 구현은 어디까지 세밀한가

| 대상 | 현재 컬링/렌더 단위 | 확인한 한계 |
| --- | --- | --- |
| Snow shell | 20 face × 6 subchunk = **120 subchunk descriptor**, 먼 거리에서는 face batch | 먼 face가 조금만 보여도 face 전체를 제출할 수 있음 |
| 식생·바위 등 `cullable` instanced 객체 | batch 내부 **개별 instance**의 horizon 판정 | 실행 때 instance를 순회하고 visible membership 변화 시 행렬 prefix를 다시 작성 |
| 일반 Cullable Mesh | 등록한 object/geometry의 bounds | 해당 mesh 내부의 일부 triangle만 제거하지 못함 |
| Three 기본 frustum | Mesh/InstancedMesh의 bounds | 하나의 큰 InstancedMesh 내부 개별 instance frustum 판정과는 다름 |
| 물 depth·shadow | 별도 pass의 카메라와 필터 | 메인 카메라 결과 하나를 그대로 공유하면 필요한 geometry가 빠질 수 있음 |

근거:

- [SnowShellRenderer](../frontend/src/features/planet/snow/rendering/SnowShellRenderer.tsx): `MAIN_SUBDIVISIONS`, `SnowShellSubchunkMesh`, `SnowShellFaceMesh`, `useFaceMesh`.
- [updateCullingSystem](../frontend/src/core/systems/updateCullingSystem.ts): `updateInstancedTarget`, `applyVisibleInstances`, `getCullingVisibility`.
- [Cullable](../frontend/src/core/traits/Cullable.ts): object/instanced target, instance별 matrix/occludee point.
- [InstancedPlanetObjects](../frontend/src/global/components/canvas/helpers/InstancedPlanetObjects.tsx): `cullable` 옵션과 실제 등록. 이 컴포넌트의 모든 호출이 자동으로 개별 컬링되는 것은 아니다.
- [PlanetCullingRoot](../frontend/src/features/planet/culling/PlanetCullingRoot.tsx): 카메라 위치·시간 기반 갱신 제한.

우리 custom 컬링은 주로 **행성 자체에 가려지는 horizon 판정**이다. 화면 밖을 검사하는 frustum 판정, 산/건물 뒤를 검사하는 occlusion 판정과 구분한다. 기본 Three frustum도 존재하므로 frustum culling이 전혀 없다는 진단은 맞지 않는다.

## 4. 첨부 발표에서 가져올 것

| 첨부 슬라이드 | 핵심 | 적용 판단 |
| --- | --- | --- |
| 1–4: ECS/SoA | bounds/transform을 연속 배열에 저장, 고정 slot, swap-remove | 컬링 hot data에 한정해 TypedArray로 적용하기 좋음; 전체 Koota 교체는 불필요 |
| 5: One Cull, Every View | 객체별 view visibility bitmask를 계산하고 소비자가 공유 | 적용 가치 높음; shadow/main/depth 결과를 각각 보존해야 함 |
| 6: Software Occlusion | 저해상도 CPU depth, SIMD, worker별 작업 분할 | 후순위; CPU가 부족한 브라우저에 그대로 이식하면 손해 가능 |
| 7–9: draw 준비/정렬/binding | visible 객체를 상태별 batch로 묶고 불변 데이터 재사용 | material 공유·dirty range·stable slot에 적용; Three 내부 제출 최적화를 중복 구현하지 않음 |
| 10–14: native pipeline/Vulkan | C++ render graph, barrier/binding 직접 제어 | 브라우저 Three/WebGPU와 제어 범위가 다름; 그대로 이식하는 작업은 범위를 크게 벗어남 |
| 15: 성능 사례 | 다른 객체 수·장치·병렬 렌더 구조의 결과 | 우리 게임의 절감 시간 예측에 직접 사용 불가 |

“One Cull”은 하나의 frustum 검사로 모든 카메라의 가시성이 결정된다는 뜻이 아니다. 같은 bounds를 각 view에 검사하고, **view마다 이미 계산한 결과를 소비자가 다시 계산하지 않도록 한다**는 의미로 읽어야 한다. 객체 N개·view V개라면 세부 검사 자체는 여전히 최악 O(NV)다. 계층 rejection과 view별 dirty 처리가 필요하다.

발표의 native SIMD·persistent mapping·worker command 준비는 JavaScript ECS를 쓰는 것만으로 얻어지지 않는다. ECS 도입 자체보다 현재 실제 메모리 배치·allocation·행렬 업로드·렌더 제출 연결이 중요하다.

`MAIN_SUBDIVISIONS = 3`에서 개수는 3²가 아니다. [getIcosphereSubchunkCoords](../frontend/src/features/planet/snow/geometry/IndexedIcosahedron.ts)의 삼각형 영역 열거는 `M(M+1)/2`이므로 face당 6개다. 120개가 항상 동시에 draw된다는 의미도 아니다. near/LOD/가시성/face batching에 따라 실제 제출 수가 달라진다.

## 5. 세분화의 손익

### CPU가 줄어드는 조건

새 CPU 비용을 아래처럼 나눠 비교한다.

```text
CPU_new - CPU_old
  = 추가 bounds 검사
  + 계층/dirty 관리
  + visible 목록 구성·행렬/ID 업로드
  + 추가 draw 준비·제출
  - 생략한 객체의 기존 순회·draw 준비·제출
```

지형 한 Mesh를 4개로 나눠 그중 2개만 그린다면 triangle 수는 줄어도 draw는 1 → 2가 될 수 있다. 이 경우 주로 GPU vertex/fragment 비용이 줄며 CPU는 늘 수도 있다. 반대로 건물·나무가 많은 영역을 부모 bounds 하나로 통째로 제외하면 CPU와 GPU 모두 이득일 수 있다.

초기 목표가 CPU라면 **제거한 triangle 수만으로 채택하지 않는다.** culling + 목록 구성 + 업로드 + 렌더 제출을 합친 CPU p95가 줄어야 한다. GPU만 개선되면 별도 품질 선택으로 분류한다.

또한 render culling으로 물리 solver·눈 데이터 갱신·UI CPU가 자동으로 줄지는 않는다. 기준 5~8ms 중 해당 렌더 경로의 비중을 먼저 알아야 세분화의 우선순위와 현실적인 절감 범위를 정할 수 있다.

### 지형 전체를 일괄 세분화하지 않는 이유

- Snow에는 이미 distant face batching이 있다. 무조건 잘게 나누면 CPU 제출을 줄이려던 기존 전략과 충돌한다.
- `MAIN_SUBDIVISIONS`를 3 → 4 → 6으로 바꾸면 descriptor는 120 → 200 → 420으로 증가한다. 이것만 바꾸면 cache key, near 최대 개수, 영향 반경, LOD 선택, worker payload까지 영향을 받는다.
- 현재 geometry builder의 `detail`은 face 수준 tessellation을 subchunk로 배분한다. 분할 수와 polygon 해상도는 별도 축이다. 새 실험도 동일한 전체 triangle 해상도를 유지해 분할 효과만 비교한다.
- `useFaceMesh`가 그대로 켜져 있으면 far 지형은 다시 face 하나로 합쳐져, 세분화했어도 원했던 culling 이득이 없을 수 있다.
- 컬링용 bounds만 세분화하고 실제 mesh/index를 그대로 제출하면 일부 leaf를 숨겨도 렌더 작업은 줄지 않는다. 판정 결과가 실제 제출 geometry에 연결되어야 한다.

## 6. 추천 구조: 경계만 세밀하게 검사

```mermaid
flowchart TD
    A["행성 root / view revision"] --> B["face 또는 큰 공간 cell bounds"]
    B --> C{"완전히 제외 가능?"}
    C -- 예 --> D["하위 검사·제출 생략"]
    C -- 아니오 --> E{"해당 검사에서 전체 포함 증명?"}
    E -- 예 --> F["그 검사는 하위에서 생략"]
    E -- 경계 또는 불확실 --> G["기존 subchunk / instance bounds 검사"]
    G --> H["필요한 고밀도 영역만 더 작은 leaf 검사"]
    F --> I["view mask + LOD + dirty 목록"]
    H --> I
    I --> J["material별 batch 유지 / 선택 영역 제출"]
```

### 6.1 삼상 판정이 필요하다

frustum AABB 검사 결과를 `OUTSIDE / INSIDE / INTERSECT`로 둔다. 완전히 내부에 있는 부모는 자식의 같은 frustum plane 검사를 생략할 수 있다. 경계에서는 통과한 plane bitmask를 자식에 내려 반복을 줄인다.

현재 `getCullingVisibility()`는 horizon의 보수적인 보임/숨김을 반환한다. **부모가 보인다고 자식이 모두 보인다는 의미는 아니다.** false인 부모를 통째로 제외하려면 부모 bounds가 모든 자식과 변형을 보수적으로 포함해야 한다. true만으로 자식 horizon 검사를 전부 생략하지 않는다. 별도의 완전 노출 증명이 없으면 INTERSECT로 취급한다.

occluder 반경은 실제 불투명 행성 내부에 안전하게 포함되어야 한다. 카메라가 occluder 안으로 들어가는 경우 기존 `insideBehavior`를 보존한다. 바람·눈 displacement·언덕·큰 나무의 bounds를 중심점만으로 대체하지 않는다.

### 6.2 지형: 기존 120개를 먼저 활용

첫 단계에서는 geometry 분할 수를 늘리지 않는다.

1. 현재 face batch를 선택할 때 face 전체의 가시성 분류도 사용한다.
2. 화면 안에 충분히 들어온 far face는 기존 batch를 유지한다.
3. frustum/horizon 경계 face는 **이미 있는 6개 subchunk**로 제출하는 대안을 비교한다.
4. subchunk의 LOD를 기존 face와 일치시키고 seam/near 전환을 보존한다. 멀리서 보이지 않던 subchunk가 갑자기 나타나지 않도록 dirty 신호를 연결한다.
5. 이 단계가 효과 있으면 큰 비용을 남기는 경계 subchunk만 추가 분할한다.

현재 Snow shell과 Ember terrain mesh는 `castShadow={false}`이므로 지형 본체의 main-view 최적화는 식생 caster보다 단순하다. 단, water depth의 별도 지형 scene에 같은 결과를 사용할 때는 그 pass의 geometry와 view를 다시 확인해야 한다.

CPU가 유리한 batch 정책은 가시 subchunk 수와 geometry 비용에 따라 달라진다. “부분 가시이면 항상 해체”도 확정 규칙이 아니다. 초기에 거리/가시 개수별 실험 결과로 임계값을 정하고, 매 프레임 측정 노이즈에 따라 batch가 출렁이지 않도록 hysteresis를 둔다.

### 6.3 식생·바위: 더 작은 부품보다 더 싼 개체 검사

이들은 이미 instance별 horizon 검사가 있으므로 우선순위는 잎/가지까지 분할하는 것이 아니다.

- 정적 instance를 공간 cell/BVH에 등록하고 부모 rejection으로 방문 수를 줄인다.
- 살아남은 instance에 frustum 검사를 추가하되 main와 shadow view를 구분한다.
- matrix와 bounds를 정적 배열에 유지한다. 매번 `Vector3`/`Matrix4` 객체를 따라가기보다 연속 배열에서 읽는다.
- visible 목록용 배열을 재사용하고 같으면 아무것도 업로드하지 않는다.
- swap-remove와 id → slot 매핑으로 바뀐 slot만 갱신한다. instance 순서를 참조하는 attribute·picking·파괴 id도 함께 갱신한다.
- 나무 하나를 여러 geometry 부품으로 더 쪼개는 것은 실제로 크고 자주 가려지는 구조물에서만 비교한다. 일반 나무는 기존 shadow proxy와 mesh LOD가 먼저다.

한 전역 batch를 수십 개 cell별 batch로 나누는 방법도 후보지만, material × cell 조합의 draw 증가를 함께 측정한다. 첫 단계는 **공간 index만 나누고 기존 batch를 유지**하는 방식으로 후보 검색과 draw 변화의 효과를 분리한다.

## 7. ECS와 visibility mask의 구체적 적용

### 7.1 hot data만 연속 배열로

```text
CullingRegistry
  centerX/Y/Z[], extentX/Y/Z[]        Float32Array
  horizonX/Y/Z[], occluderRadius[]    Float32Array
  parent[], firstChild[], childCount[] Uint32Array
  visibilityMask[], dirtyRevision[]   Uint32Array
  entityId[], generation[], batchId[], sourceSlot[]
  staticSourceMatrices[]

ViewState
  viewId / planes / transformRevision / projectionRevision
  boundsRevision / passEnabled / conservativeMargin
```

Koota는 생성·제거·게임 상태의 소유자로 유지하고 `Cullable`에는 registry slot/generation handle을 연결한다. 실제 hot loop는 registry 배열을 순회한다. 이것은 C++ ECS의 전체 재작성보다 작은 변경이다.

예를 들어 bounds 6 floats + horizon 4 floats + visibility 1 uint + metadata 4 uint만 계산하면 slot당 60 bytes, 10,000개에서 약 586KiB다. 이는 layout 예시의 raw 배열 용량이며 matrix·hierarchy·double buffer·JS 객체 overhead는 별도다. GC 절감 가능성을 표현한 예시이지 실측 절감치가 아니다.

### 7.2 view mask

예시 bit 배정: MAIN=0, WATER_DEPTH=1, SHADOW_NEAR=2, SHADOW_MID=3, SHADOW_FAR=4. view별 존재 여부와 lifetime을 registry에서 관리한다. JS bitwise 연산은 32bit이므로 unsigned 정규화와 최대 view 수를 명시한다.

동일한 카메라라도 layer, near/far, geometry 역할이 다르면 같은 visibility 결과를 무조건 공유하지 않는다. 수면 depth와 main이 정말 동일한 frustum이면 **frustum 검사 부분**은 공유하되 pass 참여 여부는 별도 필터다.

physics/streaming/AOI는 render mask의 부수 효과로 끄지 않는다. 그쪽은 각각 swept interaction bounds·거리와 별도 activity mask를 사용한다.

### 7.3 mask를 계산만 해서는 Three 비용이 줄지 않는다

현재 Three renderer와 CSM이 각 pass의 render list를 만든다. `visibilityMask`를 추가해도 소비자가 읽지 않으면 중복 검사가 그대로 남는다.

단계별 연결:

1. **작은 변경:** 공통 mesh/instance에는 필요한 모든 렌더 view의 합집합을 반영한다. 메인 밖 caster가 사라지는 오류를 방지한다. 패스별 최소 집합만 제출하는 이득까지 얻는 것은 아니다.
2. **패스 분리:** 기존 shadow proxy/layer 구조를 확장해 main와 shadow proxy가 서로 다른 visible membership을 갖게 한다. geometry/material의 불변 부분은 공유한다. proxy의 추가 scene traversal 비용도 측정한다.
3. **깊은 통합:** custom render-list adapter 또는 renderer/CSM 연결에서 view별 visible id buffer를 소비한다. 초기 범위를 식생 한 종류로 제한하고 main/depth/shadow 모두 검증한다.

공통 `object.visible`을 main frustum 결과로 설정하는 방법은 그림자를 잘못 제거할 수 있다. 또한 `onBeforeRender`에서 object.visible을 바꾸는 것은 render list의 앞선 후보 검사를 줄이는 수단이 아니다. 제출 준비 이전 단계에서 결과를 반영해야 한다.

### 7.4 갱신 조건

현재 root tick은 약 75ms 또는 위치 이동 1unit 기준이다. 순수 horizon은 시선 회전과 독립적일 수 있지만 frustum은 그렇지 않다.

- 카메라 회전, FOV/aspect, near/far, root transform, LOD/geometry 교체, 객체 등록/파괴, enabled 상태, shadow camera 변경을 dirty 조건에 포함한다.
- 정적 데이터는 변화가 있을 때만 갱신하고, 6개 plane·root 역행렬은 view당 한 번 준비한다.
- 느린 주기로 검사한다면 angular/linear velocity와 지연에 따른 frustum 확장 여유를 둔다. 급회전/teleport는 즉시 새 결과 또는 보수적인 visible fallback을 사용한다.
- 부모로 숨긴 뒤 재진입할 때 자식 dirty 결과가 즉시 반영되는지 확인한다.

## 8. 실제 draw를 유지하는 방법의 선택

| 방법 | 이점 | 비용과 판단 |
| --- | --- | --- |
| 작은 Mesh 여러 개 | 단순하고 기존 Three culling 사용 가능 | Object3D·render list·draw 증가; 제한된 경계에 먼저 적용 |
| InstancedMesh + visible prefix | 같은 geometry의 나무/바위에 적합 | 현재 방식; compaction/업로드와 pass별 membership이 관건 |
| static source matrix + visible id indirection | 큰 matrix를 반복 복사하는 대신 작은 id 목록 갱신 | custom shader/TSL, picking·shadow 경로 연결 필요; P2 |
| BatchedMesh | 같은 material의 다른 geometry 관리·개별 frustum 지원 | 설치된 WebGPU 구현은 subdraw별 API 호출을 반복; 한 Mesh = 한 draw라고 가정 금지 |
| static vertex + visible index compaction | 지형 leaf를 한 batch에 모을 수 있음 | index 복사·업로드가 커질 수 있음; leaf당 triangle 수에 따라 비교 |
| GPU culling + indirect instance draw | CPU 목록 생성/행렬 복사를 줄일 가능성 | GPU compute 비용·패스별 count·Three 연결·fallback; 후순위 |

[BatchedMesh 공식 문서](https://threejs.org/docs/pages/BatchedMesh.html)는 개별 객체 frustum과 정렬 기능을 제공한다. 다만 이 프로젝트의 설치된 `three/src/renderers/webgpu/WebGPUBackend.js`에서는 `isBatchedMesh` 분기에서 `_multiDrawCount`만큼 `drawIndexed/draw`를 호출하는 것을 확인했다. 일반적인 batching 설명만 보고 API 호출이 한 번으로 줄 것이라고 예측할 수 없다.

GPU 방식도 버려진 객체를 vertex shader에서 화면 밖으로 보내는 것만으로 끝내면 vertex 실행과 CPU 제출이 그대로 남는다. 실제 visible id compaction과 indirect instance count까지 연결되어야 CPU/vertex 절감 경로가 생긴다. 가능하면 결과는 GPU에서 소비하고 CPU로 매 프레임 readback하지 않는다.

## 9. Software Occlusion은 언제 검토할까

우리 행성에는 큰 불투명 구체에 의한 가림을 상수 시간의 horizon 수학으로 판단하는 이점이 이미 있다. 발표의 저해상도 CPU rasterizer는 그보다 비싼 일반 가림을 해결하는 도구다.

먼저 적용하기 좋은 조건:

- 큰 산·절벽·공장/건물 뒤에 다수의 expensive 객체가 반복해서 숨는다.
- horizon + frustum 이후에도 남는 불필요한 draw가 크다.
- 선택한 단순 occluder 수가 작고 보수적인 depth를 만들 수 있다.
- worker 계산·전달·동기화까지 포함해 순이득을 측정할 수 있다.

우선순위가 낮은 조건:

- 개방된 평지, 가는 나무/투명 잎, 낮은 geometry 비용의 작은 물체가 대부분이다.
- 이미 main-thread CPU가 병목인데 rasterizer를 JavaScript 메인 루프에 추가해야 한다.
- 결과를 늦게 받아 급회전마다 많은 객체가 튀어나오거나 동기 대기가 생긴다.

필요하다면 128×72, 256×144 같은 저해상도를 **실험값**으로 두고 정적 불투명 occluder만 사용한다. 외곽을 과장한 occluder는 실제로 보이는 물체까지 숨길 수 있으므로 보수적으로 작게 잡는다. 이전 프레임 depth 재사용은 카메라 이동·disocclusion·near plane을 처리하고 불확실하면 보이게 한다. 화면 main용 depth로 shadow caster까지 지우지 않는다.

WASM SIMD/worker는 후보지만 native C++의 cycle 수를 JS/WASM 성능으로 옮길 수 없다. SharedArrayBuffer가 필요한 설계는 cross-origin isolation 및 현재 Firebase/asset 배포와의 호환성까지 검토해야 한다. 우선 transferable/double buffer로 교환 비용부터 측정한다.

첨부자료의 persistent GPU mapping도 그대로 가져올 수 없다. WebGPU에서는 mapped buffer를 GPU 명령에 사용하기 전에 unmap해야 한다. 브라우저에서는 지원되는 queue write/copy 또는 GPU 내부 계산을 기준으로 설계한다. [WebGPU 규격: buffer mapping](https://gpuweb.github.io/gpuweb/#buffer-mapping).

## 10. 추천 실험 순서

| 단계 | 변경 | 비교할 결과 | 다음 단계 조건 |
| --- | --- | --- | --- |
| C0 | 현재 상태 capture | horizon/frustum 후보, visible 수, pass별 draw/triangle, CPU/GPU p95 | 재현 가능한 기준 확보 |
| C1 | 기존 `?snowShellBatch=off` A/B | far face batching의 CPU 이득과 GPU 손해 | 지형 세분화 방향을 판단 |
| C2 | 동일 분할/동일 제출에서 SoA·후보 계층만 적용 | 컬링 CPU/할당/방문 instance 수 | membership 동일, CPU 순이득 |
| C3 | 기존 120개 기반 경계 face만 batch 해체 | draw 증가 대비 GPU/CPU 변화 | CPU 목표를 해치지 않는 경계 조건 확인 |
| C4 | 식생 한 종류에 main/shadow mask·dirty visible id | 중복 검사·업로드·패스별 제출 | offscreen shadow 회귀 없음 |
| C5 | 경계 지형 추가 분할 또는 cell별 batch 크기 sweep | 120/200/420 descriptor 대안, 메모리·p99 | 품질 동일하고 순이득 |
| C6 | 선택적으로 GPU compaction 또는 software occlusion | worker/compute/전달 포함 전체 비용 | 앞 단계 이후 실제 잔여 병목일 때 |

`snowShellBatch=off`는 소스에 이미 있는 옵션이다. 이는 “batching의 효과”를 보는 실험이며 finer hierarchy의 이득을 직접 증명하지는 않는다. 링크의 query 변경은 이 조사에서 실행하지 않았다.

초기 microbenchmark에서는 등록 수·카메라 경로·bounds·geometry를 고정한다. 현재 JS object loop, TypedArray flat loop, TypedArray hierarchy를 같은 결과 집합으로 비교한다. 이어서 실제 Three draw/업로드까지 포함한 브라우저 측정을 한다. 배열 계산만 빨라진 결과로 전체 프레임 개선을 주장하지 않는다.

### 반드시 볼 카운터

- 부모/leaf 방문 수, horizon/frustum 거절 수, view별 visible 수.
- frame당 visibility 변경 수, matrix copy 수, 업로드 요청 bytes, buffer update 횟수.
- main/shadow/depth 각각의 actual draw 수·triangle 수·render list 구축/submit 시간.
- CPU p50/p95/p99, GPU p95, GC 및 worker 대기 시간.
- 정지·순수 회전·이동·급회전·장거리 시점별 결과.

### 회귀 조건

- 카메라가 occluder 내부/극지/지형 아래에 있는 경우 기존 표시 정책 유지.
- 시야 밖 caster가 화면 안에 만드는 그림자 유지.
- 바람 흔들림·눈 displacement·hill 생성·파괴 복구 bounds 누락 없음.
- face ↔ subchunk, LOD, near mesh 전환에서 crack/빈 mesh/깜빡임 없음.
- 순수 회전/FOV 변경에서 75ms 동안 새 화면의 객체가 누락되지 않음.
- visible slot 재배열 후 색상·picking·파괴 id·shadow 일치.
- 물리 collider·pickup·원격 권한 상태에 렌더 컬링이 영향을 주지 않음.
- WebGPU/WebGL 및 low/high에서 같은 기능 결과.

## 11. 결론과 첫 구현 범위

가장 추천하는 첫 범위는 **컬링 계측 + 정적 bounds/visible 배열 정리 + 기존 subchunk의 경계 선택 활용**이다. 식생은 이미 개체별 판정이 있으므로 자료구조와 후보 축소부터 개선한다.

발표에서 우선 가져올 것은 다음 세 가지다.

1. hot data를 연속 배열로 읽고 구조 변경을 정해진 시점에만 처리하는 방식.
2. main·shadow·depth의 가시성 결과를 공유하되 view별 의미를 보존하는 방식.
3. 세밀한 판정 결과를 적은 draw와 작은 업로드로 연결하는 방식.

전체 ECS 교체, native 렌더러 재작성, 소프트웨어 occlusion 도입은 첫 단계에 포함하지 않는다. 앞의 작은 변경에서 실제 CPU/GPU 손익을 확인한 뒤 결정한다.

제품 코드는 변경하지 않았다. 문서에 제시한 수치 중 descriptor 수는 소스에서 계산한 값이며, 실험 해상도·순서·자료구조는 제안이다. 첨부자료의 다른 게임 성능 수치를 우리 프로젝트의 예상 절감치로 사용하지 않았다.

## 12. 2026-10-03 구현 검토 이력: 위에서 본 Debug Camera 화면

2026-10-03, 사용자가 다른 세션에서 작업한 변경과 플레이어 수직 상공에서 찍은 화면을 검토했다. 이번 검토는 해당 세션의 변경을 덮어쓰지 않고 현재 working tree를 읽은 결과다.

### 당시 결과는 요청의 일부만 충족

`PlanetCullingRoot`는 debugCamera + showCulling일 때 basicCamera를 기준으로 선택한다. 이 방향은 맞다. 하지만 custom frustum 활성화가 SnowShell의 두 mesh 유형에만 연결되어 있다.

| 확인한 부분 | 현재 구현 | 결과 |
| --- | --- | --- |
| Snow shell | `frustumCulling: true` | 눈 표면에는 basicCamera frustum 판정 적용 |
| Snow 기본 지형 | `TerrainChunkMesh`는 `insideBehavior`만 전달 | 눈 표면이 사라져도 아래 지형은 넓게 남음 |
| 나무·바위·풀 | `updateInstancedTarget`는 horizon만 검사 | 카메라 뒤 instance가 basicCamera frustum으로 제거되지 않음 |
| 물·얼음·Ember 지형 | 이번 변경에서 custom frustum opt-in 없음 | 전체 장면을 같은 기준으로 검증하는 상태가 아님 |
| 디버그의 기본 Three frustum | opt-in object에서만 비활성화 | 나머지는 디버그 카메라의 넓은 관측 시야로 처리 |

따라서 넓게 남는 현상을 chunk bounds 크기 하나로 설명할 수 없다. **적용 대상 누락이 먼저이고, coarse bounds 문제는 그다음이다.**

추가 확인:

- face 경계 분리는 가시 subchunk 수가 기존 batch 상태에 따라 2/4 이하일 때만 수행한다. 경계를 걸친 모든 face가 분리되는 규칙은 아니다. 분리돼도 기존 subchunk 하나가 frustum에 일부 걸치면 전체가 남는다. 컬링은 triangle를 frustum 모양으로 절단하는 기능이 아니다.
- 새 `setFromProjectionMatrix()` 호출 두 곳은 coordinateSystem을 생략한다. 설치된 Three의 기본값은 WebGL이며 renderer는 camera.coordinateSystem/reversedDepth를 전달한다. camera와 동일한 규약을 사용하도록 수정해야 한다. 이 차이는 주로 depth plane 정확성 문제이며, 화면의 광범위한 옆/뒤쪽 잔존을 설명하는 주원인으로 단정하지 않는다.
- 새 테스트는 작은 BoxGeometry 하나의 회전/표시를 검증한다. 기본 terrain + shell + instanced 객체가 함께 있는 장면, WebGPU projection, 위에서 내려다보는 debug 관측은 검증하지 않는다.

### 완료 조건을 더 구체적으로 정정

1. normal mode와 debug showCulling mode의 기준 카메라·관측 카메라를 명시한다.
2. showCulling에서는 terrain/shell/instance 등 지원 대상의 **main-view 가시성**을 basicCamera 기준으로 통일한다. 그림자 전용 유지 객체는 별도 표시/통계로 구분한다.
3. basicCamera frustum helper와 대상 bounds를 선택적으로 표시해 큰 bounds 때문에 남는 영역과 미적용 대상을 구분한다.
4. 같은 위치의 뒤쪽 나무, 앞쪽 나무, 측면 지형, base terrain과 snow shell을 포함한 회귀 장면을 만든다.
5. debug camera만 이동하면 main-view membership은 바뀌지 않고, basicCamera 방향/FOV를 바꾸면 갱신되는지 확인한다.
6. 누락된 대상 연결 후에도 과도한 잔존이 있으면 bounds·경계 face 정책·추가 세분화를 조정한다.

기존 분석의 방향은 유지하되, 첫 단계의 제한된 Snow shell 개선을 전체 장면의 horizon + frustum 통합 완료로 간주해서는 안 된다. 원래 계획에서도 이 시각적 인수 조건을 첫 단계에 더 명확히 적었어야 한다.

## 13. 2026-10-24 구현 완료 반영

사용자의 완료 확인과 현재 소스를 근거로 기본 통합을 완료 처리한다. 12장의 수정 요구를 다시 실행하지 않는다. 참고 소스: [컬링 system](../frontend/src/core/systems/updateCullingSystem.ts), [Root](../frontend/src/features/planet/culling/PlanetCullingRoot.tsx), [Debug overlay](../frontend/src/features/planet/culling/PlanetCullingDebugOverlay.tsx), [instance main/shadow 연결](../frontend/src/global/components/canvas/helpers/InstancedPlanetObjects.tsx).

| 이전 요구 | 현재 상태 | 계획 처리 |
| --- | --- | --- |
| Snow shell 외 지형 연결 | Snow 기본 지형·Ember·물·얼음의 geometry frustum opt-in | 완료, 대상 누락 수정 반복 제외 |
| 식생 등 instance frustum | 개별 bounds를 main frustum으로 판정하고 visible prefix 구성 | 완료; 후보 순회·복사 비용은 측정 후 보강 |
| projection 규약 | camera.coordinateSystem 및 reversedDepth 전달 | 완료, WebGPU/WebGL 회귀 유지 |
| Debug에서 플레이어 시야 관측 | debugCamera + showCulling이면 basicCamera 기준 판정 | 완료; 관측 카메라 이동과 기준 카메라 이동을 구분해 검증 |
| frustum·bounds 표시 | showCullingBounds가 켜지면 CameraHelper와 main bounds 표시, 최대 512개 | 완료; 표시 제한을 전체 Cullable 수로 해석하지 않음 |
| 화면 밖 caster 보존 | main/shadow 역할 및 proxy/layer 분리, CSM/fallback shadow camera layer 연결 | 완료; 캐스케이드별 최소 후보 집합은 별도 후속 |
| 테스트 확대 | geometry·instance·shadow·FOV·WebGPU projection 회귀 추가 | 실제 브라우저 그림자/투명 객체 검증은 별도 |

### 남은 최적화와 착수 조건

1. **먼저 현재 비용을 측정:** 등록/방문/visible 수, membership 변경 수, matrix copy·upload, main/shadow/depth 제출 시간과 CPU/GPU 분포를 수집한다. 성능 baseline은 Debug bounds OFF로 측정한다.
2. **갱신 빈도 확인:** 75ms 생략 조건은 camera world/projection matrix가 같아야 한다. TPS 추적·회전·ADS FOV 변화에서는 매 프레임 컬링될 수 있다. 즉각적인 frustum 갱신을 유지하면서 horizon·bounds 준비의 재사용 가능성을 측정한다.
3. **후보 순회가 클 때:** C2의 TypedArray/SoA·공간 계층을 같은 visible 결과로 비교한다. 새로운 ECS 프레임워크나 전면 교체는 전제하지 않는다.
4. **경계 제출이 클 때:** 현재 subchunk와 선택적 far face 해체를 기준으로 C3/C5를 재설계한다. 화면 밖 geometry가 남는 양만으로 추가 분할을 결정하지 않고 draw/CPU/GPU 손익으로 채택한다.
5. **패스 중복이 클 때:** C4의 main/shadow 기본 분리는 완료된 상태에서 시작한다. 캐스케이드·water depth의 후보를 더 좁히는 안만 남기고, offscreen caster 누락을 회귀 조건으로 둔다.

컬링은 bounds가 frustum에 걸친 mesh 전체를 남길 수 있다. 따라서 상공에서 본 잔존 영역이 frustum의 지면 교차선과 정확히 일치할 필요는 없다. 플레이어 뒤 main 객체가 남는다면 기준 카메라·해당 bounds·지원 대상·shadow 전용 여부를 먼저 확인하고, 큰 bounds만 남는 경우에 추가 분할을 검토한다. 이 설명은 과거 화면의 원인을 새로 확정하는 것이 아니다.

### 현재 전체 CPU 계획과의 관계

[전체 계획](runtime-cpu-optimization-plan.md)의 R04 기본 통합은 완료이며 계층·추가 분할은 조건부 P2다. 현재 우선 대상은 collider 후보 검색, TPS ADS/레이저 쿼리 중복, 빈 드론/탄/이펙트 갱신, HUD, 렌더 패스 비용이다. 실제 측정에서 컬링이 지배적이면 다시 앞당긴다. 완료된 컬링으로 절감된 시간을 추정해 다른 항목의 예상값과 합산하지 않는다.
