# DB·인메모리·브라우저 저장소 검수

검수일: 2026-10-31 (Asia/Seoul)

현재 작업 트리의 `backend/src/main`, `frontend/src`에서 DB 접근, 데이터 서비스, 런타임 상태, 캐시, 영속 저장소, 정리 경로와 실제 호출부를 정적으로 확인했다. 운영 DB의 내용·요금·보안 규칙·실측 메모리는 조회하지 않았다. 아래의 적절성 판단은 현재 코드와 단일 소유 서버 구조를 기준으로 한다. 이 검수에서는 저장 계층을 변경하지 않았고, 별도 요청인 킬 피드 위치만 수정했다.

## 전체 판단

영구 사용자 데이터는 Firestore, 방 메타데이터와 서버 소유권은 RTDB, 실시간 게임 상태는 서버 메모리로 분리한 큰 방향은 적절하다. Redis·SQL/JPA·Spring Cache를 사용하는 명시적 구현은 발견하지 못했다.

다만 메모리에 있는 데이터를 모두 ‘캐시’라고 부르면 안 된다. 킬 수·HP·눈 깊이·전투 진행도는 해당 세션의 **원본 상태**이고, RTDB 세션 목록의 로컬 복사와 Firestore 밸런스의 로컬 복사가 **DB 캐시**이다. IndexedDB 지형 데이터는 재생성 가능한 **계산 결과 캐시**, 미전송 설정은 유실하면 안 되는 **쓰기 대기 데이터**이다.

## 분류표

| 대상 | 저장 방식·경로 | 메모리·동기화·수명 | 판단 |
|---|---|---|---|
| 계정·인증 | Firebase Authentication | 브라우저 Firebase Auth 상태 + Zustand. REST에는 Bearer ID token 검증, 로그인 API에는 Spring HttpSession도 존재 | 현재 구조 가능. 인증 세션과 게임 세션은 별개. 다중 인스턴스에서는 쿠키 세션 공유/고정 또는 token 방식 통일 검토 |
| 사용자 프로필·마지막 입장 닉네임 | 백엔드 → Firestore `users/{uid}` | 백엔드 명시적 프로필 캐시 없음. 화면 Zustand·입장 닉네임 localStorage는 보조 값 | 영구 저장 적절. 목록에서 반복 조회하는 비용 및 초기 생성 경쟁 개선 필요 |
| 오디오·그래픽·입력·모바일 배치·HUD 설정 | REST → Firestore `settings/{uid}` | 브라우저 계정별 `planet.user-settings.v2:*`: 서버 스냅샷 + pending. 메모리 즉시 적용, 500ms 병합 전송, revision 충돌 확인, 실패 재시도 | 적절. 저장 실패·계정 전환·재시도·마이그레이션 경로가 구현됨. 게스트는 로컬 저장 |
| Ember 몬스터 밸런스 | Firestore `gameBalance/ember` | snapshot listener → `volatile current`; 기본값/마지막 유효 값 유지, Socket.IO 전달 | 읽기 캐시 방식 적절. 쓰기 성공을 기다리지 않는 정합성 문제 있음 |
| 방 목록·멤버·행성·최대 인원·비밀번호 해시 | RTDB `<root>/sessions/{id}` | 시작 시 로드, `ConcurrentHashMap`에서 읽기. 생성은 DB 완료 후 캐시 반영, 입퇴장은 RTDB transaction 후 반영. 방별 mutation lock | 단일 소유 서버에 적절. 외부 변경을 실시간 구독하지 않아 운영 도구가 RTDB만 수정하면 캐시가 갱신되지 않음 |
| 전용 서버 소유권 | RTDB `<root>/serverLock` | transaction으로 lease 확보, 기본 10초 heartbeat / 60초 stale. 소유권 확인과 상실 시 종료, 이전 소유 세션 정리 | 현재 한 소유 서버 구조에 적절. 여러 게임 서버를 같은 root로 수평 확장하는 구조는 아님 |
| HP·킬 수·장비/성장·적·아이템·투사체·상태이상 | `DedicatedRoomRuntime.RoomState`의 Map/Queue, DB 저장 없음 | 방 잠금 안에서 서버 판정. 변경 상태·이벤트를 Socket.IO로 전달, 입장 시 스냅샷. 플레이어/방 제거 시 정리 | 세션 한정 데이터에 적절. 서버 재시작 복구나 영구 성장 저장은 제공하지 않음 |
| Ember 킬 랭킹 | 서버 `playerKills` Map이 원본, 브라우저는 수신 복사 | 사망 시 피해자 0, 유효한 타인 처치자 +1. 변경 시 전체 맵 전송, 클라이언트 정렬 | 현재 요구에 적절. 누적 전적·시즌 랭킹이 필요해지면 별도 영구 집계가 필요 |
| Snow 눈 깊이·눈덩이·눈 언덕 | 방별 서버 메모리 | 눈 깊이는 변경된 청크만 byte 배열 할당, 청크 revision별 gzip/base64 스냅샷 캐시. 원본 최대 약 20MiB/방(20×1024×1024byte), 압축본·객체 비용 별도 | 실시간 처리에 적절. 동시 방 수에 비례하므로 메모리 계측·입장 제한 기준 필요 |
| 연결·활동 lease·재접속 유예·중복 이벤트 판정 | 서버 ClientRegistry/ActivityLeases/CombatBudget 및 pending queue | 연결/퇴장/방 종료 시 정리. 발사 기록 만료, 최근 Snow 이벤트 4096개, 눈덩이 충돌 중복 집합 512 초과 시 비움 | 일시 상태에 적절. 중복 차단은 영구 이력이 아닌 유한 창이다. 큐 지연과 방별 메모리 관측 권장 |
| 세션 채팅·킬 피드·원격 플레이어·예측 상태 | 브라우저 Zustand/Map/배열, 세션 채팅은 Socket.IO | 채팅 최근 100건. 킬 피드 6초/최대 5건, 모바일 표시 3건. 세션 정리 시 초기화. 네트워크는 세션 generation/sequence 확인 | 적절. 영구 대화 기록을 제공하지 않는 의도와 일치 |
| 친구·친구 요청 | 프론트 Firebase SDK → Firestore `friends/{uid}`, `friendRequests/{uid}` | 문서 내부 배열, transaction/arrayUnion, Zustand 표시. 이름은 UID로 프로필 추가 조회 | 소규모에는 적절. 친구 수 확대 시 문서 집중·배열 크기·프로필 N+1 개선 필요. 운영 보안 규칙 확인 필요 |
| 1:1 메시지 | 프론트 SDK → `directMessages/{conversationId}/messages` | onSnapshot + 최대 100개, 훅에서 처리 ID 중복 방지, 구독 해제 | 영구 저장/실시간 구독 선택은 적절. 현재 쿼리는 최신 메시지를 놓치는 오류 있음 |
| 온라인 상태 | `presence/{uid}` CRUD 서비스 | setOnline/setOffline/getPresences 구현은 있지만 서비스 호출부를 찾지 못함 | 현재 작동하는 presence로 볼 수 없음. 활성화하려면 연결 종료/다중 탭/기한 만료 처리가 필요 |
| 세이브·활동 로그 | 프론트 SDK → `saves/{uid}`, `logs/{uid_timestamp}` | 서비스와 hook은 있으나 hook의 제품 호출부를 찾지 못함 | 현재 전투 자동 저장/운영 감사 로그로 간주할 수 없음. 활성화 전 동시성·무결성·페이지네이션 개선 필요 |
| 화면·닉네임·외형·개발용 그래픽 프리셋·로딩 측정 | localStorage, 일부 Zustand persist | 외형은 `planet.character-appearance` 기기 공용 키. 닉네임은 계정별 키도 존재. 로딩 측정은 최근 이력 제한 | 기기 설정/진단에는 적절. 외형이 계정 공통인지 기기 공통인지 정책 명시 필요. 서버 저장 설정과 중복되는 값은 동기화 계층이 우선해야 함 |
| 마지막 세션 ID | sessionStorage 삭제 코드 | 현재 `useServerNetwork`는 이전 세션 키를 지우며 입장을 다시 구성 | 저장된 방 ID로 영구 재접속하는 기능으로 해석하면 안 됨 |
| 지형·Snow LOD 생성 결과 | IndexedDB `planet-geometry-cache`, `planet-snow-lod-cache` | 스키마/지형 설정/LOD 키와 유효성 검사. 미스·저장 실패 시 재생성 | 재생성 가능한 고비용 결과에 적절. 이전 버전 키 삭제·총용량 제한은 확인하지 못함 |
| 렌더링·물리 계산·오디오 리소스 | 모듈 Map/WeakMap, Three geometry/texture, GPU resource | Snow subchunk는 lastUsed·byte budget 기반 trim + dispose. 물 깊이는 카메라/geometry version 비교. 사운드는 Promise 캐시/실패 시 삭제. 서버 지형·바위는 static singleton | 기본 방식 적절. 매 프레임 DB 사용 없음. 모든 리소스의 실제 최대 점유는 장시간 재입장 실측이 필요 |

## 개선 항목

### 1. 밸런스 저장이 실패해도 메모리에 적용되고 정상 반환됨 — 우선 수정

`EnemyBalanceStore.save()`는 `replace(next)`를 먼저 호출한 뒤 Firestore 비동기 쓰기를 시작한다. 실패하면 로그만 남기고 반환한 값을 취소하거나 클라이언트에 실패를 알리지 않는다. DB 초기화에 실패해 document가 null인 경우에도 메모리 적용만 진행한다.

- 영향: ‘저장됨’으로 해석한 설정이 재시작 후 사라지거나 다른 서버/DB와 달라질 수 있다.
- 권고: 영구 저장 성공을 확인한 후 확정 적용하거나, 임시 적용/저장 대기/저장 실패 상태를 명시적으로 전달하고 재시도를 관리한다. 여러 관리자의 쓰기는 revision 또는 transaction으로 보호한다.
- 근거: `backend/src/main/java/com/example/planet_server/dedicated/EnemyBalanceStore.java:89`.

### 2. DM 쿼리가 가장 오래된 100건을 구독함 — 우선 수정

현재 `orderBy("timestamp", "asc"), limit(100)`이다. 메시지가 100건을 넘으면 뒤에 추가한 최신 메시지가 조회 범위에 들어오지 않는다. 전송 시각도 클라이언트 `Date.now()`이므로 기기 시계 차이에 영향을 받는다.

- 권고: 최신 100건을 조회한 뒤 화면에서 시간순으로 배치하고, 과거 기록은 cursor로 페이지 조회한다. 정렬 기준은 서버 기록 시각을 사용한다.
- 근거: `frontend/src/features/social/chat/services/directMessageService.ts:45`, `frontend/src/features/social/chat/constants.ts`.

### 3. 클라이언트 직접 DB 접근의 운영 규칙은 검증 불가 — 배포 설정 확인 필요

친구 요청 수락·삭제는 상대방 friends 문서도 수정하고, DM은 클라이언트가 senderId를 보낸다. 서비스 코드만으로는 권한 강제가 되지 않는다. 저장소에서 찾은 rules는 설정 테스트 전용으로 명시된 `backend/settings-emulator/firestore.rules`뿐이다.

- 결론: 운영이 취약하다고 단정할 근거도, 안전하다고 확인할 근거도 부족하다.
- 권고: 실제 배포 rules를 버전 관리하고 요청자 UID·친구 요청·대화 참여자·수정 허용 필드를 검증하는 테스트를 둔다. Admin SDK를 쓰는 프로필/설정은 서버 인증·검증 경로를 별도로 확인한다.

### 4. 사용자 프로필 생성 및 반복 조회 — 동시성·비용 개선

`initializeProfile()`은 읽어서 문서가 없으면 기본 프로필 전체를 set한다. 동시 초기화 중 다른 요청이 먼저 만들거나 수정한 문서를 덮을 여지가 있다. 친구 목록/요청에서 사용자마다 REST→Firestore 조회를 별도로 수행하며 명시적 TTL 캐시는 없다.

- 권고: 최초 생성은 create-only/transaction으로 보호한다. 표시용 프로필은 batch 조회·동시 요청 합치기·짧은 TTL 캐시를 검토하되 본인 수정 시 무효화한다. 인증·권한 자체는 표시용 캐시에 맡기지 않는다.
- 근거: `UserProfileService.java:30`, `frontend/src/features/social/friends/hooks/useFriends.ts`.

### 5. 세이브·로그·presence는 구현과 사용을 구분해야 함 — 활성화 전 수정

현재 소스에서 presenceService 호출부, useSaveData/useLog를 사용하는 제품 호출부를 찾지 못했다. 따라서 DB에 현재 전투가 자동 보존되거나 접속 상태가 실시간 갱신된다고 판단할 수 없다.

- 세이브: get→클라이언트 병합→전체 set은 동시 저장에 취약하다. 실제 게임 보상/전적을 넣으려면 서버 권위 검증과 revision/transaction이 필요하다.
- 로그: `uid_Date.now()` ID는 같은 밀리초 쓰기에 덮어쓰기 가능성이 있고, 조회는 limit/cursor 없이 전체 결과를 읽는다. 자동 ID·페이지네이션·보존 정책이 필요하다. 클라이언트 로그는 신뢰할 운영 감사 로그가 아니다.
- presence: 단순 online boolean은 비정상 종료·여러 탭을 처리하지 못한다. 연결 단위 presence와 만료 정책 또는 RTDB onDisconnect 등을 설계한다.

### 6. 삭제 범위와 저장소 용량 정책 — 요구사항 명확화

`removeProfile()`의 DB batch는 users와 settings만 지운다. 친구 문서·친구 요청·DM·기존 saves/logs는 연쇄 삭제하지 않는다. 현재 API는 ‘프로필 삭제’이므로 이것이 계정 전체 삭제 요구인지 먼저 구분해야 한다. 그 요구라면 별도 정리 정책이 필요하다.

IndexedDB 캐시는 설정/버전별 키를 저장하되 이전 키를 비우는 경로를 확인하지 못했다. 캐시 자체는 올바르게 실패를 무시하고 재생성하지만 오래 사용하면 저장 공간이 누적될 수 있다. 버전별 정리 또는 LRU/총용량 기준을 권장한다. 서버 Snow 배열은 지연 할당이고 방 제거 시 참조가 해제되지만 동시 방 수에 대한 메모리 예산이 필요하다.

## 유지할 설계

- 매 킬·이동·피해마다 DB 쓰기를 추가하지 않는다. 현재 세션의 킬 수는 서버 메모리 원본과 전체 동기화가 적절하다.
- RTDB 방 캐시는 DB 성공 후 갱신하는 순서를 유지한다. 외부 도구의 직접 변경 지원이 필요할 때 구독/무효화를 추가한다.
- 사용자 설정의 계정 분리, pending 로컬 보관, revision 충돌 처리와 재시도는 유지한다.
- 생성 가능한 지형/LOD는 IndexedDB와 메모리 캐시를 유지한다. 삭제돼도 게임 데이터가 손실되지 않아야 한다.
- 서버/방 상태, 표시용 DB 캐시, 브라우저 환경설정, 재생성 가능한 리소스 캐시의 소유권·수명을 구분해 문서화한다.

## 이번 UI 수정과 검증

실제 `.mobile-controls`가 존재할 때 킬 피드를 설정 버튼 아래로 이동했다. 기본 버튼은 `max(12px, safe-area-top) + 44px`, 화면 비율 고정 모드에서는 `max(12px, safe-area-top) + clamp(24px, 10cqh, 44px)`를 사용하며, 그 아래에 물리적 10px 여백을 둔다. HUD 축소 배율 때문에 이 간격이 줄어들지 않는다.

로컬 헤드리스 Chrome에서 실제 킬 피드·랭킹 React 컴포넌트와 모바일 설정 버튼 CSS를 사용해 1280×800, 390×844, 844×390, 비율 고정 844×390, 320×568을 검증했다. 모바일 버튼 하단과 피드 상단 사이 10px, 랭킹과 비중첩, 긴 이름 말줄임과 행 넘침 없음을 확인했다. 전체 게임 플레이나 운영 DB 부하 테스트는 이 검수에 포함하지 않았다.
