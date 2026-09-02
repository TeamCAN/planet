# 작업 계획서: 세션 룸 저장소 인메모리 → Firebase Realtime Database 마이그레이션

- 작성일: 2026-08-14 (v2, 리뷰 피드백 반영)
- 대상 브랜치: `feature/dedicated-server-migration/donghyeok`
- 작성 목적: `DedicatedSessionRegistry`의 세션(룸) 메타데이터를 서버 프로세스 인메모리(`ConcurrentHashMap`)에서 Firebase Realtime Database(RTDB)로 이전. 코드 수정은 사용자가 직접 진행하고, Claude는 이 문서를 기준으로 변경점을 리뷰함.

---

## 0. 전제 조건 (구현 전 반드시 확정)

- **단일 dedicated 서버 인스턴스 전제.** `DedicatedClientRegistry`(소켓 매핑)와 `DedicatedRoomRuntime`(트랜스폼/눈덩이 등 30Hz 런타임)은 이번 마이그레이션 이후에도 로컬 인메모리로 남는다. 따라서 dedicated 서버가 2대 이상 동시에 떠 있으면 다음 문제가 그대로 발생한다:
  - 세션 메타데이터는 RTDB로 공유되지만, 실제 소켓 룸/플레이어 상태는 서버별로 분리됨
  - 서로 다른 서버가 같은 세션에 각기 다른 플레이어를 입장시킬 수 있음(중복 입장)
  - 한 서버의 클라이언트가 다른 서버가 관리하는 룸의 실시간 데이터를 못 받음
  - 다중 인스턴스 지원은 서버 소유권(ownership)/라우팅/분산 소켓 구조가 필요한 별도 과제이며 **이번 범위에서 제외**한다.
- **RTDB는 세션 메타데이터 전용.** 룸 런타임(트랜스폼/눈덩이)과 클라이언트 소켓 매핑은 마이그레이션 대상이 아니다(1장 표 참고).

### 0-1. 단일 인스턴스 운영을 실제로 보장하는 방법

"운영으로 보장"만으로는 실수(수동 배포 시 이전 프로세스 종료 누락, 오토스케일 설정 실수 등)를 막지 못하므로 아래 세 겹으로 강제한다. **배포 레벨의 단일 replica 정책이 최종 안전장치이며, 아래 애플리케이션 레벨 lock은 이를 보조하는 2차 방어선이다** — lock만으로는 네트워크 단절/RTDB 지연 상황에서 split-brain(기존 서버가 실제로는 살아있는데 새 서버가 lock을 탈취해 두 서버가 동시에 세션을 처리)을 완전히 막을 수 없다는 점을 명시한다.

- **배포 설정 레벨 (최종 안전장치)**: 컨테이너/오케스트레이션 설정(예: k8s Deployment, ECS Service 등 실제 채택한 배포 방식 기준)에서 `replicas: 1` 고정, `maxSurge`/롤링 업데이트 시 신규 인스턴스가 뜨기 전 기존 인스턴스를 먼저 종료하는 전략(`RollingUpdate` 대신 `Recreate` 방식 또는 이에 준하는 설정)을 사용해 배포 중 순간적으로도 2개 프로세스가 동시에 뜨지 않도록 한다.
- **애플리케이션 레벨(중복 기동 감지 + fencing token)**: RTDB에 `/serverLock` 단일 노드를 아래 스키마로 둔다.

  ```
  /serverLock
    serverId: string
    leaseVersion: number       # lock을 새로 획득할 때마다 +1 (fencing token)
    lastHeartbeatAt: number    # ServerValue.TIMESTAMP
  ```

  - **`serverId` 재사용 여부 확정**: 매 기동마다 새 UUID를 발급한다("자신이 이전 소유자일 때"라는 판별은 재기동 시 ID가 항상 바뀌므로 성립하지 않음 — 이 판별 로직 자체를 제거). 정상 재기동이든 비정상 종료 후 재기동이든 항상 새 `serverId`로 lock 획득을 "새로 시도"하는 것으로 통일한다.
  - **lock 획득**: 기동 시 `runTransaction()`으로 `/serverLock`을 읽어 (a) 값이 없거나 (b) 기존 `lastHeartbeatAt`이 임계값(예: 30초)을 초과했을 때만 자신의 `serverId`로 덮어쓰고 `leaseVersion`을 +1 한다. 그 외의 경우(다른 `serverId`가 heartbeat 유효 상태로 lock을 보유 중)는 **새 프로세스가 기동을 중단(fail-fast)**한다.
  - **`leaseVersion` 검증의 실제 보장 범위 (중요 — 과장 금지)**: `/sessions/{sessionId}` 트랜잭션과 `/serverLock` 트랜잭션은 RTDB에서 서로 다른 경로이므로, 세션 쓰기 트랜잭션이 `/serverLock`의 값까지 원자적으로 함께 고정해주지 않는다. 즉 "세션 쓰기 직전에 `/serverLock`을 확인한 것"과 "그 쓰기가 실제로 커밋되는 순간"의 사이에는 미세한 간극(TOCTOU)이 남는다. 이 계획에서는 아래 방식을 채택한다:
    - 세션 생성/수정 로직 실행 직전에 `/serverLock`을 읽어 `serverId`/`leaseVersion`이 자신이 획득했던 값과 같은지 **사전 확인**한다. 다르면(다른 서버가 lock을 탈취해 세대가 바뀐 것) 그 자리에서 쓰기를 시도하지 않고 즉시 `SESSION_STORE_UNAVAILABLE`로 처리한다.
    - 이 검증은 **lock 탈취 이후의 신규 쓰기를 걸러내는 방어 로직이며, `/serverLock`과 세션 노드 간 완전한 분산 원자성(cross-path atomicity)을 제공하는 것은 아니다.** 단일 인스턴스 전제(0장)와 위의 자가 정지 메커니즘이 실질적인 안전판이고, 이 사전 확인은 그 사이의 짧은 창을 좁히는 보조 방어선으로 문서화한다.
    - 완전한 원자성이 필요해지면(예: 다중 인스턴스로 범위 확장 시) `/serverLock`과 대상 세션을 공통 상위 경로에서 하나의 트랜잭션으로 묶거나, 세션 노드 자체에도 `leaseVersion`을 저장해 세션 트랜잭션 내부에서 검증하는 방식으로 재설계가 필요하다 — 이번 범위에서는 채택하지 않음.
  - **lock 탈취 감지 시 자기 자신 강제 정지**: 기존 서버도 매 heartbeat 주기마다 `/serverLock`을 읽어 자신의 `serverId`/`leaseVersion`과 일치하는지 확인한다. 불일치가 감지되면(자신이 탈취당함) 모든 세션 작업(생성/조인/leave 등 신규 요청)을 즉시 거부 상태로 전환하고, 가능하면 프로세스를 스스로 종료한다. 이 자가 정지가 split-brain을 실질적으로 차단하는 핵심 장치이며, 배포 레벨의 단일 replica 정책은 애초에 이런 상황 자체가 생기지 않도록 하는 상위 안전장치로 기능한다.

---

## 1. 마이그레이션 범위 정의

| 클래스 | 데이터 | 이번 마이그레이션 대상 여부 | 이유 |
|---|---|---|---|
| `DedicatedSessionRegistry` | 세션 메타데이터 (`sessionId`, `sessionName`, `members`, `maxPlayers`, `autoMatch`, `inviteOnly`, `password`, `createdAt`, `updatedAt`) | **✅ 대상** | 쓰기 빈도 낮음, 재시작 후에도 살아있어야 하는 데이터 |
| `DedicatedRoomRuntime` | 플레이어 트랜스폼/눈덩이 위치(30Hz), 네임태그, 눈 언덕(snowHills) | **❌ 대상 아님** | 고빈도 쓰기 — RTDB 비용/지연 문제. 재시작 시 복원 불필요 |
| `DedicatedClientRegistry` | 소켓 UUID ↔ playerId ↔ sessionId 매핑 | **❌ 대상 아님** | 로컬 TCP 연결에 종속, 외부 저장소로 옮기면 유령 데이터화 |

> 과거 P2P 구조에서는 Firestore로 세션 문서를 저장한 이력이 있으나(`docs/dedicated-server-architecture.md`, `schemaVersion: 2`), 이번엔 Realtime Database로 지정되었으므로 이 문서 기준으로 진행.

---

## 2. 데이터 모델 — 내부 RTDB 스키마와 외부 DTO 분리 (필수)

**원칙: RTDB 내부 저장 구조와 소켓 API로 나가는 `DedicatedSessionView`/프론트 `RoomDocument`는 서로 다른 스키마이며, 반드시 변환 계층을 거친다.** 필드를 그대로 노출하지 않는다.

### 2-1. RTDB 내부 스키마

```
/sessions/{sessionId}
  sessionName: string
  passwordHash: string | null      # 평문 저장 금지 (2-2 참고)
  maxPlayers: number
  autoMatch: boolean
  inviteOnly: boolean
  createdAt: number                # ServerValue.TIMESTAMP로 기록 (2-4 참고)
  updatedAt: number                # ServerValue.TIMESTAMP로 기록
  ownerServerId: string            # 이 세션을 생성한 서버 인스턴스 식별자 (3-6 참고, 세션 자체엔 heartbeat 없음)
  members: { [playerId]: true }    # List<String> 대신 Map 사용 (2-3 참고)

/serverLock
  serverId: string
  leaseVersion: number             # fencing token, lock 획득마다 +1 (0-1 참고)
  lastHeartbeatAt: number          # ServerValue.TIMESTAMP, 이 노드만 주기적으로 갱신
```

세션마다 개별 `lastHeartbeatAt`을 두지 않는다 — `/serverLock` 단 하나만 heartbeat 대상이다. 세션 stale 정리는 `/serverLock`의 현재 상태를 주기적으로/조회 시점마다 비교해서 수행하지 않는다. 새 lock 획득이 "기존 lock이 stale해서 탈취에 성공한 경우"로 판정될 때만, 탈취 직전에 읽은 `previousServerId`를 소유한 세션을 1회 정리한다(3-6 참고). 세션 수가 늘어도 heartbeat 쓰기 비용은 고정(O(1))이다.

### 2-2. `password` 처리 (충돌 해소)

- 기존 계획의 RTDB 스키마에 `password`가 있었으나, `DedicatedSessionView`/프론트 `RoomDocument`엔 애초에 필드가 없어 정의가 어긋나 있었음. 아래로 확정한다.
  - RTDB에는 `passwordHash`만 저장(BCrypt 등). **평문 저장 금지.**
  - `DedicatedSessionView`/`RoomDocument`에는 여전히 password 관련 필드를 포함하지 않는다 — 응답 DTO 변환 시 명시적으로 제외.
  - `join` 시 비교 로직은 `equals()`가 아니라 `PasswordEncoder.matches(rawPassword, storedHash)` 형태의 검증 함수로 교체.
  - `inviteOnly`인데 비밀번호가 없는 경우를 막는 기존 생성자 검증 로직은 해싱 이후에도 동일하게 유지(빈 문자열/`null` 체크는 해싱 전에 수행).

### 2-3. `members`: 내부 Map ↔ 외부 배열 변환

- RTDB 내부에는 `members: { playerId: true }` 형태의 Map으로 저장(동시 추가/삭제 시 트랜잭션 충돌을 줄이기 위함, 3-2 참고).
- 프론트는 여전히 `members: string[]`를 기대하므로(`frontend/src/features/network/types.ts`의 `RoomDocument`), 서버가 `DedicatedSessionView`로 변환하는 시점에 **반드시 Map → `List<String>` 변환**을 수행한다. 이 변환은 `DedicatedSessionRegistry.view()`(또는 대체 메서드)에서 전담하고, 다른 계층에서 Map을 직접 노출하지 않는다.
- `LinkedHashSet`이 보장하던 "삽입 순서"가 실제로 프론트 표시 로직에 필요한지 먼저 확인. 필요하다면 Map 값에 `joinedAt` 같은 순번/타임스탬프를 추가로 저장해 변환 시 정렬, 불필요하다면 정렬 없이 변환.

### 2-4. 타임스탬프 기준 (서버 간 시계 편차 방지)

- `createdAt`/`updatedAt`은 애플리케이션 서버의 `System.currentTimeMillis()`가 아니라 **RTDB 서버 타임스탬프**(`ServerValue.TIMESTAMP`)로 기록한다. 단일 인스턴스 전제라도, 서버 재시작/시간 동기화 오차로 인한 버그를 원천 차단하기 위함.
- `updatedAt` 갱신 책임: 세션 상태를 변경하는 모든 쓰기 경로(`create`/`join`/`autoJoin`/`leave`)가 동일 트랜잭션 내에서 `updatedAt`을 함께 갱신한다. 별도 배치/스케줄러가 갱신하지 않는다.

---

## 3. 구현 단계

### 3-1. `FirebaseAdminProvider` 확장

- `FirebaseOptions.builder()`에 `.setDatabaseUrl(...)` 추가 (RTDB는 Auth와 달리 URL 명시 필요).
- 설정값 추가: `firebase.database-url` (필수 — 미설정 시 애플리케이션 기동 실패하도록 처리, silent fallback 금지).
- `getDatabase()` 메서드 추가 — `FirebaseDatabase.getInstance(app)` 반환, 지연 초기화 유지.
- **의존성 확인**: `firebase-admin:9.7.0`(기존 `build.gradle`)이 RTDB 클라이언트를 포함하는지 버전 확인 — 별도 아티팩트 분리가 필요한 버전이면 추가.
- **기존 fallback 동작과의 충돌 확인**: `FirebaseAdminProvider`는 현재 `firebase.service-account-base64` → `firebase.service-account-path` → ADC(Application Default Credentials) 순으로 조용히 fallback하며 `FirebaseApp`을 초기화한다. `firebase.database-url`이 없을 때 이 fallback 체인을 그대로 타서 **RTDB URL 없이 기본 앱으로 조용히 기동되는 상황을 반드시 차단**한다 — 자격증명 fallback과 `databaseUrl` 필수 검증은 서로 별개의 체크이므로, `databaseUrl` 누락 시에는 자격증명 소스가 무엇이든 상관없이 애플리케이션 기동 자체를 명시적으로 실패시킨다(예: `@PostConstruct`에서 프로퍼티 존재 검증 후 없으면 즉시 예외).
- **로컬 개발**: Firebase Emulator Suite(RTDB 에뮬레이터) 사용 여부 결정. 사용한다면 `application-local.yml` 등 프로필별로 에뮬레이터 URL을 다르게 주입하는 방식 정의.
- **서비스 계정 권한/리전**: 서비스 계정에 RTDB 읽기/쓰기 권한이 있는지, RTDB 인스턴스 리전이 백엔드 배포 리전과 가까운지 확인(레이턴시).
- 변경 파일 체크리스트: `backend/build.gradle`, `backend/src/main/resources/application.yml`, `backend/.env.example`, 실제 배포 환경 변수(CI/CD 시크릿).

### 3-2. 데이터 접근 계층 분리 + 동시성 재설계

- `DedicatedSessionRegistry`의 public 메서드 시그니처(`create`/`join`/`autoJoin`/`leave`/`list`)는 유지하고, 내부 구현만 RTDB 호출로 교체(호출부인 `DedicatedSocketHandler` 변경 최소화).
- **동기 vs 비동기 — 블로킹 방식으로 확정 시 아래 수치를 명시할 것** (호출부가 소켓 이벤트 동기 핸들러이므로 1차는 블로킹 유지를 기본안으로 하되, 아래 조건을 코드에 반영):
  - Firebase 호출 타임아웃: 예) 3초
  - 소켓 이벤트 스레드 차단 허용 시간: 위 타임아웃과 동일하게 상한
  - 타임아웃/장애 시 fallback 여부: fallback 없음 — 클라이언트에 `SESSION_STORE_UNAVAILABLE` 에러 응답(3-4 참고)
  - `ApiFuture.get(timeout, unit)` 형태로 반드시 타임아웃을 지정하고, 무기한 대기 금지
- **트랜잭션**: `join`/`autoJoin`(정원 체크 후 멤버 추가)과 `leave`(멤버 제거 후 0명이면 세션 삭제)는 `runTransaction()`으로 원자성 보장. 단순 `set()`/`update()` 사용 금지 — 동시 접속 시 정원 초과·유령 세션 발생 가능.
- **`list()` 호출 비용**: 현재 `broadcastSessionList()`가 상태 변경마다 `sessions.list()`를 호출하는데, 이를 그대로 RTDB 전체 읽기로 옮기면 매 변경마다 전체 컬렉션을 읽게 되어 비용/지연이 커진다.
  - 1차 방안: 서버 내에 세션 목록의 로컬 캐시를 두고, RTDB 쓰기 성공 시 캐시도 함께 갱신 → `list()`는 캐시에서 반환.
  - 캐시와 RTDB 간 정합성이 깨질 가능성(다른 서버가 없다는 전제이므로 이 서버가 유일한 writer — 정합성 리스크는 낮음)을 문서화하고, 필요 시 주기적으로 캐시를 RTDB와 재동기화하는 안전장치만 추가.
- **캐시 초기화(hydrate) 절차와 순서를 고정한다.** 서버 기동 시 아래 순서를 반드시 지키고, 어느 단계든 실패하면 다음 단계로 넘어가지 않는다(빈 캐시 상태로 서비스를 오픈해 "세션이 전부 사라진 것처럼" 보이는 상황 방지):

  ```text
  1. RTDB 연결 및 인증 확인
  2. /serverLock 획득 시도 (0-1) — 실패 시 기동 중단
  3. /sessions 전체 읽기
  4. previousServerId 세션 정리 (lock 탈취로 획득한 경우에만, 3-6)
  5. 정리 결과를 반영해 내부 캐시(local cache) hydrate — 3의 결과에서 4가 정리한 세션은 제외하고 채움
  6. heartbeat 스케줄러 시작 (/serverLock만 갱신, 3-6)
  7. 소켓 이벤트 리스너 등록 / 서비스 오픈 (이 시점 전까지는 클라이언트 연결을 받지 않음)
  ```

  - 3(`/sessions` 전체 읽기)이 타임아웃/실패하면 **캐시를 빈 상태로 열지 않고 애플리케이션 기동을 실패시킨다.** 재시도 정책(예: 지수 백오프로 N회)을 두되, 모두 실패하면 기동 중단.
  - 4(`previousServerId` 정리)가 실패해도 기동은 중단하지 않는다(3-6). 다만 이 경우 **5의 캐시 hydrate 시점에 `previousServerId` 소유 세션은 RTDB 삭제 여부와 무관하게 캐시에서 제외**하고 채운다 — RTDB에는 정리 실패로 stale 세션이 남아있을 수 있지만, 최소한 클라이언트에 노출되는 세션 목록(`list()`)에서는 걸러내기 위함. 이후 재시도/재기동 시 RTDB 쪽 잔여 데이터도 함께 정리된다.
  - 7 이전에는 `DedicatedSocketHandler`가 소켓 연결을 수락하지 않도록 하여, 캐시가 준비되지 않은 상태에서 `list()`/`join`이 호출되는 경우 자체를 차단한다.

### 3-3. `autoJoin` 동률 규칙 확정 + 캐시 경합(fallback) 처리

- 기존: "여유 자리 수가 가장 많은 세션" 선택, 동률 시 Java 스트림 순서(사실상 미보장)에 의존.
- RTDB에서 읽은 데이터의 순서는 보장되지 않으므로 아래로 명시적 정렬 규칙을 확정한다:
  - **1순위**: 여유 자리 수(= `maxPlayers - members.size()`) 내림차순
  - **2순위(동률 시)**: `createdAt` 오름차순(먼저 생성된 세션 우선)
  - 정렬은 항상 애플리케이션 레벨에서 명시적 `Comparator`로 수행하고, RTDB 쿼리 순서에 의존하지 않는다.
- **캐시 기준 후보와 실제 트랜잭션 시점 상태가 어긋나는 경합(race) 처리.** `list()`가 3-2의 로컬 캐시에서 반환되므로, 캐시에서 "여유 자리 있음"으로 보였던 세션이 실제 `join` 트랜잭션 시점엔 이미 정원이 찼을 수 있다(다른 클라이언트가 그 사이 먼저 채움). 이 경우 단순히 `SESSION_CONFLICT`를 반환하면 자동매칭 성공률이 떨어지므로 아래 폴백 절차를 따른다:

  ```text
  1. 캐시 기준 정렬된 후보 목록을 준비 (위 1순위/2순위 규칙)
  2. 후보 목록의 1번째 세션에 join 트랜잭션 시도
  3. 정원 초과 등으로 트랜잭션 실패 시, 그 세션을 후보에서 제외하고 다음 후보로 재시도
  4. 후보 목록을 모두 소진했는데도 성공하지 못하면 새 autoMatch 세션을 생성해 그곳에 join
  ```

  - 후보 순회 재시도 횟수에도 상한(예: 캐시 후보 목록 전체, 또는 최대 5개)을 두어 무한 재시도를 방지한다.
  - 각 후보 재시도는 3-4의 `SESSION_CONFLICT` 재시도 정책과는 별개의 단계다 — `SESSION_CONFLICT`는 "같은 세션에 대한 트랜잭션 재시도", 여기서는 "다음 후보 세션으로 넘어가는" 상위 레벨의 폴백이다.

### 3-4. 소켓 전용 에러 코드 도입 (기존 `AuthApiException` 재사용 금지)

`AuthApiException`은 HTTP API(REST) 용도로 설계되어 있어 소켓 핸들러의 실패 모드를 표현하기에 부적합하다. 아래와 같이 소켓 전용 에러 코드 체계를 신설한다.

| 코드 | 상황 |
|---|---|
| `SESSION_STORE_UNAVAILABLE` | RTDB 호출 실패/타임아웃 |
| `SESSION_TIMEOUT` | RTDB 호출이 지정 시간 내 응답 없음 |
| `SESSION_CONFLICT` | 트랜잭션 충돌(예: 정원 초과 경합) 재시도 소진 |
| `SESSION_NOT_FOUND` | 대상 세션이 이미 삭제됨(leave/join 경합) |

- 재시도 정책: 트랜잭션 충돌(`SESSION_CONFLICT`) 발생 시 최대 재시도 횟수(예: 3회, 지수 백오프)를 코드에 명시.
- 클라이언트로는 `session:error` 이벤트에 위 코드를 실어 전달(기존 이벤트 채널 재사용).

### 3-5. Cutover(전환) 절차 (신규 — 기존 계획에 누락되어 있었음)

기존 프로세스가 살아있는 상태에서 배포하면 "인메모리 세션"과 "RTDB 세션"이 공존하며 중복 세션/상태 불일치가 발생할 수 있다. 아래 절차로 확정한다.

- **전제**: 이 마이그레이션 시점의 인메모리 세션 데이터는 **이관하지 않고 버린다.** (게임 세션은 짧은 생명주기의 휘발성 데이터이므로 영구 보존 가치가 낮다고 판단 — 다른 결정을 원하면 이 항목만 별도 조율)
- **배포 순서**:
  1. 배포 전 공지/점검 시간을 두고 신규 세션 생성을 막거나 사용자 접속을 최소화
  2. dedicated 서버 프로세스를 정상 종료(그레이스풀 셧다운) — 이 시점 인메모리 세션은 소실됨(원래도 재시작 시 소실되던 데이터와 동일한 특성)
  3. RTDB 연동이 포함된 새 버전 배포 및 기동
  4. 기동 직후 `/sessions` 하위에 잔존 데이터가 없는지 확인(최초 배포이므로 비어 있어야 정상)
  5. 신규 세션 생성/조인 스모크 테스트 후 서비스 재개
- 이중 기록(인메모리+RTDB 동시 유지) 방식은 **채택하지 않음** — 이번 범위에서 복잡도 대비 이득이 낮다고 판단.

### 3-6. Stale 세션 정리 / Heartbeat 전략 (신규 — 구체화)

Admin SDK는 클라이언트 SDK의 `onDisconnect()`(연결 종료 시 자동 실행되는 서버 측 쓰기 예약)를 동일하게 사용할 수 없다. 따라서 "서버 강제 종료 시 RTDB에 세션이 남는 문제"는 아래 방식으로 해결한다.

**세션마다 개별 heartbeat를 쓰지 않는다.** 대신 0-1에서 정의한 `/serverLock` 노드 하나만 주기적으로 heartbeat를 갱신하고, 각 세션은 자신을 생성한 `ownerServerId`만 기록한다.

> **주의: "`ownerServerId != 현재 serverId`"만으로는 stale을 판정할 수 없다.** 새 서버가 `/serverLock`을 획득하는 순간 `lastHeartbeatAt`은 즉시 최신값으로 갱신되므로, 새 서버 입장에서는 "이전 서버가 소유했던 세션(`ownerServerId != 현재 serverId`)"이면서 동시에 "`/serverLock.lastHeartbeatAt`은 방금 막 갱신되어 fresh"한 상태가 항상 발생한다. 이 두 조건만으로 정리하면 이전 서버의 정상 세션까지 즉시 지워버리는 오탐이 생긴다. 따라서 stale 판정은 **lock 탈취 이벤트 자체**를 기준으로 해야 한다.

- 서버 기동 시 발급한 `serverId`(0-1 — 매 기동마다 새로 발급)를, 이 서버가 생성하는 모든 세션에 `ownerServerId`로 기록한다.
- 서버는 주기적으로(예: 10초 간격) **`/serverLock/lastHeartbeatAt` 하나만** `ServerValue.TIMESTAMP`로 갱신한다(세션별 쓰기 없음 — 세션 수와 무관하게 쓰기 비용 고정).
- **lock 탈취 시점에만 이전 소유자 세션을 정리한다 (0-1의 lock 획득 절차와 연결).** 기동 시 `/serverLock` 획득을 시도하는 트랜잭션 안에서, 기존 lock이 stale(heartbeat 임계값 초과)이라 탈취에 성공한 경우에 한해 **탈취 직전에 읽은 기존 `serverId`를 `previousServerId`로 보관**하고, lock 획득에 성공한 직후 다음 조건으로 1회성 정리를 수행한다:

  ```text
  lock 탈취에 성공한 경우에만:
    ownerServerId == previousServerId 인 세션을 모두 정리
  ```

  - lock을 새로 만든 경우(`/serverLock`이 아예 없던 최초 기동)에는 `previousServerId`가 없으므로 정리를 수행하지 않는다.
  - lock 획득에 실패한 경우(다른 서버가 이미 살아있음)는 fail-fast로 기동을 중단하므로 이 정리 로직 자체가 실행되지 않는다.
  - **정리 시점**: 이 `previousServerId` 정리는 3-2 기동 순서에서 `/sessions` 전체 읽기(3번) **직후, 로컬 캐시 hydrate(5번) 이전**에 수행한다(3-2의 순서 고정 참고). 캐시는 정리가 끝난 뒤의 결과를 반영해서 채워지므로, 정상적으로 정리에 성공하면 캐시에는 애초에 stale 세션이 들어오지 않는다.
  - **정리 실패 시 처리**: 정리 자체가 실패(RTDB 오류 등)하더라도 **기동을 중단하지 않는다.** 경고 로그를 남기고 다음 단계(캐시 hydrate)로 계속 진행한다 — 이 정리는 "죽은 이전 서버가 남긴 세션을 청소"하는 부가 작업이지, 새 서버의 정상 동작을 위한 필수 전제조건이 아니기 때문이다(hydrate 실패와는 성격이 다름 — hydrate 실패는 3-2에서 기동을 막지만, 정리 실패는 막지 않는다). 다만 이 경우에도 **캐시 hydrate 시점에 `previousServerId` 소유 세션은 명시적으로 걸러내고 채운다**(3-2 참고) — RTDB 삭제가 실패했더라도 최소한 클라이언트에 노출되는 목록에는 남기지 않기 위함. 남은 RTDB 쪽 잔여 데이터는 다음 재기동 시 다시 정리 대상이 되거나, 별도 주기적 정리 잡으로 보완한다.
- **현재 서버 자신이 소유한 세션은 이 메커니즘으로 절대 삭제하지 않는다.** `ownerServerId == 현재 serverId`인 세션이 stale로 분류되는 경로는 만들지 않는다 — 자신의 heartbeat 스케줄러가 GC pause/네트워크 지연 등으로 일시적으로 지연되더라도, 그 자신의 세션이 "자기 자신에 의해" 삭제되는 상황을 원천 차단하기 위함이다. 현재 서버가 소유한 세션의 삭제는 오직 다음 두 경로로만 발생한다: (a) 정상적인 `leave` 흐름으로 세션이 비어 명시적으로 삭제되는 경우, (b) 위의 "lock 탈취 직후 `previousServerId` 정리" 경로로 **다른(다음) 서버**가 이 서버를 정리하는 경우.
- 단일 인스턴스 전제이므로 "다른 서버의 세션을 함부로 정리"하는 상황 자체가 없다는 점도 문서화(0장 전제와 연결) — 위 정리는 lock 탈취라는 명확한 단일 이벤트에서만 트리거되므로 이 전제와 상충하지 않는다.

### 3-7. `DedicatedRoomRuntime.removeRoom` 정리 로직 함께 처리

RTDB 마이그레이션과 직접적 인과관계는 없지만, 세션 삭제 흐름을 이번에 다시 손대는 김에 기존 데드 코드 문제를 함께 해결한다.

```text
마지막 멤버 leave
→ RTDB 세션 삭제 (트랜잭션)
→ DedicatedRoomRuntime.removeRoom(sessionId)   # 현재 미호출 상태 — 이번에 연결
→ 브로드캐스트 (SESSION_LEFT / sessions:updated)
```

- **`removeRoom()`은 예외를 던지지 않는 정리 전용 메서드로 구현한다.** 내부에서 발생 가능한 오류(예: 이미 제거된 room 재접근)는 로깅만 하고 삼킨다 — RTDB 삭제가 이미 성공적으로 커밋된 뒤이므로, 로컬 인메모리 정리 단계의 실패가 전체 흐름을 막아서는 안 된다.
- **브로드캐스트는 `removeRoom()`의 성공/실패와 무관하게 항상 실행되도록 순서를 보장한다.** `removeRoom()` 호출을 `try/catch`(또는 위 원칙에 따라 애초에 예외 없는 메서드)로 감싸 브로드캐스트 단계가 스킵되지 않게 한다. RTDB 메타데이터 삭제(정합성의 기준점)는 이미 끝났으므로, 로컬 런타임 정리가 일부 실패하더라도 클라이언트에게는 "세션이 종료됐다"는 사실이 반드시 전달되어야 한다(메타데이터와 브로드캐스트가 어긋나는 것보다, 로컬 런타임 잔여 데이터가 남는 편이 안전).

---

## 4. 검증 계획

### 4-1. 리뷰 체크리스트 (Claude가 코드 리뷰 시 확인)

1. `join`/`autoJoin`/`leave`가 RTDB 트랜잭션으로 원자성을 보장하는지
2. 블로킹 호출 시 타임아웃/재시도/fallback이 3-2, 3-4에 정의된 수치·정책과 일치하는지
3. RTDB 오류가 `AuthApiException`이 아닌 신설 소켓 에러 코드(3-4)로 매핑되는지
4. `SessionState`(내부) ↔ RTDB 노드(2-1) ↔ `DedicatedSessionView` ↔ 프론트 `RoomDocument` 네 곳의 필드 매핑이 어긋나지 않는지, 특히 `members`(Map→Array)와 `password`(해시, 응답 미노출) 변환이 누락 없이 이루어지는지
5. `autoJoin` 동률 규칙(3-3)이 명시적 `Comparator`로 구현되었는지, 캐시-실제 상태 경합 시 다음 후보로 재시도 후 최종 실패 시 신규 세션을 생성하는 폴백이 구현되었는지(3-3)
6. `createdAt`/`updatedAt`이 `ServerValue.TIMESTAMP`로 기록되는지
7. `/serverLock`의 `leaseVersion`(fencing token)이 세션 쓰기마다 검증되는지, lock 탈취 감지 시 기존 서버가 스스로 세션 작업을 중단하는지(0-1)
8. stale 정리가 "lock 탈취 성공 시점에 `previousServerId` 소유 세션만" 대상으로 하는지 — `ownerServerId != 현재 serverId` 단독 조건이나 `ownerServerId == 현재 serverId`인 자기 자신의 세션을 stale로 지우는 경로가 코드에 없는지(3-6)
9. `DedicatedRoomRuntime.removeRoom`이 세션 삭제 시점에 호출되고, 예외를 던지지 않으며, 실패해도 브로드캐스트가 항상 실행되는지(3-7)
10. `list()` 호출 비용 절감 방안(캐시 등, 3-2)과 기동 순서(RTDB 연결 → lock 획득 → 전체 읽기 → `previousServerId` 정리 → 캐시 hydrate → heartbeat → 서비스 오픈, 3-2)가 정확히 이 순서로 구현되었는지, `/sessions` 읽기 실패 시 빈 목록으로 서비스가 열리지 않는지, `previousServerId` 정리가 실패해도 그 세션만큼은 캐시 hydrate 단계에서 제외되는지(3-2, 3-6)
11. `firebase.database-url` 누락 시 기존 자격증명 fallback 체인과 무관하게 기동이 확실히 실패하는지(3-1)

### 4-2. 동시성/장애 테스트 (필수)

- 최대 인원보다 많은 동시 `join` 요청 → 정원 초과 없이 정확히 `maxPlayers`명만 성공하는지
- 같은 플레이어의 중복 `join`(더블 클릭 등)
- 마지막 두 명의 동시 `leave` → 세션이 정확히 한 번만 삭제되는지(중복 삭제/삭제 누락 없는지)
- `autoJoin` 동시 호출 다수 → 동일 세션에 정원 초과 없이 분산 배정되는지
- RTDB 연결 실패/타임아웃 상황을 인위로 발생시킨 상태에서 `create`/`join` 시도 → 정의된 에러 코드가 정상 반환되는지
- 서버 재시작 후 세션 목록이 RTDB로부터 정확히 복원되는지(런타임 데이터는 비어있는 게 정상임을 함께 확인)
- 강제 종료(kill -9 등) 후 새 프로세스가 lock을 탈취 → `previousServerId` 소유 세션만 정리되고, 그 외 세션은 영향받지 않는지
- 새 서버가 lock을 탈취하는 시점 직후 `ownerServerId == 새 serverId`인 세션(방금 생성된 것)이 즉시 stale로 오탐되어 삭제되지 않는지
- (구 서버 관점) heartbeat 스케줄러가 일시 지연되었다가 복구되는 상황을 재현 → 그동안 자기 자신이 소유한 세션이 스스로에 의해 삭제되지 않는지
- `autoJoin` 동시 호출 중 캐시 기준 1순위 후보가 다른 클라이언트에 의해 트랜잭션 시점에 정원이 찬 경우 → 다음 후보로 자동 재시도되고, 모든 후보 소진 시 신규 세션이 생성되는지
- 기존 서버가 살아있는 상태에서 강제로 `/serverLock`을 다른 `serverId`로 덮어써 탈취 상황을 인위로 재현 → 기존 서버가 다음 heartbeat 주기 내에 자가 정지(세션 작업 거부)하는지
- `/sessions` 전체 읽기를 인위로 실패시킨 상태로 기동 → 캐시가 빈 상태로 서비스가 열리지 않고 기동 자체가 실패하는지
- `firebase.database-url`을 비운 상태로 기동 → (서비스 계정 자격증명은 정상이더라도) 애플리케이션이 확실히 기동 실패하는지

---

## 5. 결정이 필요했던 오픈 이슈 — 확정 결과

- [x] 동기(블로킹) 유지, 단 타임아웃·재시도·에러코드 명시(3-2, 3-4)
- [x] `members`는 내부 Map / 외부 Array로 계층 분리(2-3)
- [x] 초대 비밀번호는 해시 저장(BCrypt), 검증 함수로 비교(2-2)
- [x] `DedicatedRoomRuntime.removeRoom`은 이번 작업에 포함(3-7)
- [x] RTDB 실시간 리스너 기반 브로드캐스트는 1차 미도입 — 로컬 캐시 + 명시적 쓰기 후 브로드캐스트 방식 유지(3-2)
- [x] 다중 서버 인스턴스는 이번 범위에서 제외, 단일 인스턴스 전제 명시(0장)
- [x] Cutover 방식은 인메모리 데이터 폐기 + 그레이스풀 셧다운 후 배포(3-5)
- [x] Stale 세션 정리는 `ownerServerId` + `/serverLock` 단일 heartbeat 기반이되, 실제 삭제 트리거는 "lock 탈취 성공 시점의 `previousServerId`" 단일 이벤트로 한정 — `ownerServerId != 현재 serverId` 단독 조건이나 자기 자신(`ownerServerId == 현재 serverId`) 세션 삭제 경로는 제거(3-6)
- [x] `autoJoin`은 캐시 기준 후보 목록을 정렬해 순차 시도하고, 트랜잭션 시점 정원 초과 등으로 실패하면 다음 후보로 재시도, 전부 실패하면 신규 세션을 생성하는 폴백 절차로 확정(3-3)
- [x] `leaseVersion` 검증은 `/serverLock`↔세션 노드 간 완전한 분산 원자성을 제공하지 않는 "사전 확인 방어 로직"임을 명시(0-1) — 완전한 원자성은 이번 범위에서 채택하지 않음
- [x] 기동 순서를 `RTDB 연결 → /serverLock 획득 → /sessions 전체 읽기 → previousServerId 정리 → 캐시 hydrate → heartbeat 시작 → 서비스 오픈`으로 단일 고정(3-2, 3-6 문구 통일). 정리 자체가 실패해도 기동은 중단하지 않되, 캐시 hydrate 시점에 `previousServerId` 소유 세션은 명시적으로 제외하고 채운다
- [x] 단일 인스턴스 보장은 배포 레벨 `replicas: 1`을 최종 안전장치로, `/serverLock` + `leaseVersion`(fencing token) + 자가 정지를 2차 방어선으로 이중화(0-1)
- [x] `serverId`는 재기동마다 항상 새로 발급(재사용 판별 로직 없음)(0-1)
- [x] 로컬 캐시는 기동 시 `/sessions` 전체 읽기 → `previousServerId` 정리 → hydrate → heartbeat 시작 → 서비스 오픈 순서로 초기화하며, `/sessions` 읽기 실패 시 기동 중단, `previousServerId` 정리 실패 시에도 해당 세션은 캐시에서 제외(3-2)
- [x] `removeRoom()`은 예외 없는 정리 메서드로 구현, 실패해도 브로드캐스트는 항상 실행(3-7)
- [x] `firebase.database-url` 누락 시 기존 자격증명 fallback 체인과 무관하게 기동 실패(3-1)
