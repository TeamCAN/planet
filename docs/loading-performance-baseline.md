# 로딩 시간 기준선 (개선 전)

측정 브랜치: `feature/loading-metrics/donghyeok` (`3bf9bca`)
= `dev`(`5d301cb`)에 측정 로그만 추가한 상태. 로딩 동작은 `dev`와 동일하다.

측정일: 2026-10-02, 같은 Windows PC, Chrome, WebGPU, 게스트, Snow Planet, 로컬 서버 온라인.

> 주의: 아래는 각 조건 1회 측정값이다. 개선 비교에 쓰려면 같은 조건으로 5회 이상 반복해
> 중앙값을 다시 확보해야 한다. 측정 방법은 맨 아래 참고.

## 측정 A — 개발 서버(`npm run dev`), Entry부터 정상 진입

지형 캐시: 미적중(`geometry=generated`).

### ① 페이지 진입 → Entry 조작 가능: **1,216ms**

| 단계 | 누적(ms) | 직전 대비(ms) |
|---|---:|---:|
| entry-mounted | 1,112.6 | 1,112.6 |
| entry-images-loaded | 1,179.7 | 67.1 |
| auth-resolved (종료) | 1,216.0 | 36.3 |

### ② Entry 확인 → 행성 선택 조작 가능: **34,266ms**, 50ms 초과 프레임 **72개**

| 단계 | 누적(ms) | 직전 대비(ms) | 비고 |
|---|---:|---:|---|
| entry-launch | 0.3 | 0.3 | |
| select-scene-set | 1,104.9 | 1,104.6 | Entry 전환 고정 대기 |
| session-work-start | 1,192.1 | 87.2 | 유휴 콜백 |
| socket-connected | 2,783.2 | 1,591.1 | |
| session-join-request | 2,783.9 | 0.7 | |
| session-joined | 3,627.9 | 844.0 | 서버 입장 왕복 |
| initial-sync | 3,630.4 | 2.5 | |
| geometry-start | 4,020.9 | 390.5 | 씬 전환 후 2.9초 뒤에야 지형 Worker 시작 |
| canvas-created | 4,030.4 | 9.5 | WebGPU 초기화 완료 |
| geometry-worker-done | 7,402.6 | 3,372.2 | 지형 생성(캐시 미적중) |
| geometry-hydrated | 7,908.6 | 506.0 | |
| shaders-complete | 18,241.7 | 10,333.1 | 메시 마운트·물리 초기화·셰이더 컴파일 혼재 |
| preview-meshes-mounted | 18,276.1 | 34.4 | |
| preview-gpu-ready | 32,908.2 | 14,632.1 | Snow·Ember·Violet 미리보기 GPU 준비 |
| loader-exit-start | 33,162.6 | 254.4 | 로더 안정화 대기 |
| loader-exit-complete (종료) | 34,265.8 | 1,103.2 | 로더 퇴장 연출 |

### ③ 행성 선택 → 플레이어 조작 가능: **33,214ms**, 50ms 초과 프레임 **78개**

| 단계 | 누적(ms) | 직전 대비(ms) | 비고 |
|---|---:|---:|---|
| select-yielded | 37.9 | 37.9 | 클릭 후 2회 양보 |
| planet-access-ready | 38.4 | 0.5 | 첫 동기화 이미 완료 |
| landing-planned | 38.8 | 0.4 | |
| player-spawn-ready | 508.7 | 469.9 | |
| close-lods-ready | 1,381.5 | 872.8 | 근거리 눈 LOD |
| terrain-colliders-ready | 4,012.1 | 2,630.6 | |
| shaders-complete | 4,019.7 | 7.6 | |
| landing-cpu-ready | 4,020.5 | 0.8 | |
| snow-depth-ready | 10,468.1 | 6,447.6 | 눈 깊이 필드 |
| landing-shaders-compiled | 24,263.0 | 13,794.9 | 착륙 뷰 셰이더 컴파일 |
| landing-gpu-ready | 28,752.6 | 4,489.6 | 착륙 장면·그림자 준비 |
| flight-start | 28,945.9 | 193.3 | |
| flight-end | 32,699.5 | 3,753.6 | 비행 연출(설정 3,400ms) |
| gameplay-scene-set | 32,699.8 | 0.3 | |
| 종료(플레이어 물리 해제) | 33,213.9 | 514.1 | |

착륙 직후 8초 `LandingPerformanceTracker`: 평균 0fps, p95 3,449ms, 최악 4,996ms,
50ms 초과 4개. 측정 중 창 전환 영향인지 실제 정지인지 미확인.

## 측정 B — 배포 빌드(`npm run preview`), 게임 화면에서 새로고침 복귀

지형 캐시: 적중. 당시에는 복귀 경로 구간(`restore`)이 없어 종료 시각이 기록되지 않았다.
값은 페이지 탐색 시작 기준 누적 시간이다.

| 단계 | 누적(ms) | 직전 대비(ms) | 비고 |
|---|---:|---:|---|
| socket-connected | 1,441.6 | 1,441.6 | JS 로드 포함 |
| geometry-start | 1,520.4 | 78.3 | |
| canvas-created | 1,527.5 | 7.1 | |
| geometry-worker-done | 1,690.3 | 162.8 | 캐시 적중 |
| geometry-hydrated | 2,104.8 | 414.5 | |
| session-joined | 2,320.7 | 215.9 | |
| initial-sync | 2,338.9 | 18.2 | |
| shaders-compile-start | 4,226.4 | 1,887.5 | |
| close-lods-ready | 5,828.4 | 1,602.0 | |
| terrain-colliders-ready | 12,376.3 | 6,547.9 | |
| player-spawn-ready | 12,497.1 | 120.8 | |
| shaders-complete | 15,523.0 | 3,025.9 | |
| landing-cpu-ready | 15,524.5 | 1.5 | |
| preview-meshes-mounted | 16,443.3 | 918.8 | |
| preview-gpu:landing-planet-content | 24,731.2 | 8,287.9 | Snow 미리보기 GPU 준비 |
| snow-depth-ready | 25,793.8 | 1,062.6 | |
| landing-gpu-ready | 26,952.6 | 1,158.8 | |
| loader-exit-start | 27,241.0 | 288.4 | |
| loader-exit-complete | 28,343.7 | 1,102.7 | 화면 공개 |
| preview-gpu:planet-select-ember | 33,036.7 | 4,693.0 | 로더 퇴장 뒤 진행 |
| preview-gpu:planet-select-violet | 34,287.2 | 1,250.5 | |
| preview-gpu-ready | 34,424.7 | 137.5 | |

## 기준선에서 보이는 큰 덩어리

| 구간 | 소요 | 관련 계획 단계 |
|---|---:|---|
| ② 세 행성 미리보기 GPU 준비 | 14.6초 (B: Snow 8.3 / Ember 4.7 / Violet 1.3초) | 3단계 |
| ② 수화 → 셰이더 완료 | 10.3초 | 3단계 |
| ② 씬 전환 → 지형 Worker 시작 | 2.9초 | 2단계 |
| ② Entry 고정 대기 + 로더 퇴장 | 2.5초 | 6단계 |
| ③ 착륙 뷰 셰이더 컴파일 | 13.8초 | 4·6단계 |
| ③ 눈 깊이 필드 | 6.4초 | 4단계 |
| ③ 비행 연출 | 3.8초 | 6단계 |
| B 복귀 시 불필요한 선택 화면 미리보기 준비 | 8.3초 이상 | 계획 외 후보 |

## 다시 측정하는 방법

1. 백엔드: `cd /d <repo>\backend && set DEDICATED_RTDB_ROOT_PATH=dev/kimdh&& gradlew.bat bootRun`
2. 프런트: `cd /d <repo>\frontend && npm run build && npm run preview -- --port 3000`
3. 브라우저: `http://localhost:3000/?loadingMetrics`
4. 매 회 Entry부터 시작: 콘솔에서 `localStorage.removeItem('scene-storage'); location.reload()`
5. 결과: `planetLoadingMetrics.summary(); copy(JSON.stringify(planetLoadingMetrics.runs()))`
6. 서버: 터미널의 `Session entry timing` 로그
