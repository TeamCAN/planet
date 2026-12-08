# 사용자 설정 백엔드 연동 구현 계획

최초 작성: 2026-09-17. 구현 정합성 검토: 2026-09-20. 이 문서를 기준으로 구현 진행 중이다. 1장의 현재 상태와 2장의 수정 이유는 구현 전 조사 기록이며, 실제 완료/검증 상태와 인수인계는 13~14장을 확인한다.

## 1. 목표와 범위

로그인 사용자의 그래픽·사운드·조작 설정을 Spring 백엔드와 Firestore에 저장하고, 새로고침·재로그인·다른 기기에서도 복원한다. 그래픽 적용과 서버 저장의 성공 여부는 별도로 표시한다. 비로그인은 브라우저에서만 저장한다.

이번 구현은 아래 표의 1차 범위를 완료하는 것으로 정의한다. 소셜 기능 전체 이관이나 영구 성장 시스템을 설정 API에 섞지 않는다.

| 정보 | 현재 상태 | 저장 주체/이번 처리 |
|---|---|---|
| 그래픽 | 실제 `GraphicsValues`와 계정 설정의 구형 타입이 다름. 현재 프리셋 이름만 localStorage 저장 | 1차: 실제 적용에 성공한 사용자 요청값을 계정 설정으로 저장 |
| 사운드 | `AudioSettingsPanel` → 메모리 스토어 → 오디오 엔진. 서버 자동 저장 없음 | 1차: master/sfx/music 3개 음량 저장 |
| 조작 | 계정 타입에 감도/invertY가 있지만 실제 카메라는 `debugCameraSettings.mouseSensitivity` 사용 | 1차: 감도·Y축 반전 저장 및 플레이 카메라 연결, 조작 UI 추가 |
| 프로필 | `users/{uid}` 및 `/api/users`로 이미 백엔드 연동 | 유지. 설정은 프로필 응답에 포함하지 않음 |
| 이동속도 | 구형 계정 설정에 있으나 실제 플레이 상수와 별개 | 설정에서 제거. 전투/이동 규칙을 개인 설정으로 변경하지 않음 |
| 런 레벨·경험치·업그레이드 | `PlayerProgression`이 서버 메모리에 보유, 사망 시 초기화 | 기존 런 규칙 유지. 영구 성장으로 저장하지 않음 |
| 위치·회전·플레이 시간 | `saves` 서비스와 타입 존재, 검색상 `useSaveData()` 사용처 없음 | 1차 제외. 실제 이어하기 요구가 생기면 월드/행성/버전 포함 별도 서버 체크포인트 설계 |
| 친구·친구 요청·DM·접속 상태 | 별도 서비스가 Firestore 직접 접근 | 기존 서버 저장은 있음. 백엔드 이관은 별도 작업으로 관리 |
| 로그 | `logs` Firestore 서비스 존재, 검색상 `useLog()` 사용처 없음 | 설정 저장에 연결하지 않음. 서버 오류는 서버 로깅으로 처리 |
| GPU 제한·렌더러 강제 선택·화면 크기·개발자 패널·현재 scene | 기기 또는 실행 상태 | 계정 동기화 제외 |

기본 정책: 그래픽도 계정 간 기기 이동 시 복원한다. GPU 제약에 따른 실제 보정은 기존 `resolveGraphicsSettings`에 맡기며, 보정된 값을 원래 사용자 설정에 덮어쓰지 않는다. 기기별 그래픽 프로필은 후속 기능이다.

### 제안 A/B 비교와 이번 계획의 결정

사용자가 제공한 초안의 B안(Java 백엔드 경유)을 채택한다. 기존 프로필 API와 같은 인증·저장 경계를 재사용하고 설정 검증/버전 이전/동시 수정 처리를 한곳에서 담당하기 위해서다. A안도 단순 preference에는 가능하지만, 이번 요청이 백엔드 연결이고 이미 프로필 백엔드가 있으므로 별도 선택 질문 없이 B안을 구현 기준으로 삼는다.

그래픽 설정을 서버에 저장한다고 클라이언트 렌더링 조작이나 치트를 방지할 수 있는 것은 아니다. 전투 판정의 서버 authority는 기존 dedicated 서버 책임이며 설정 API는 사용자 선호값의 유효성과 소유권을 보장한다.

초안에서 구체화하거나 수정한 결정:

- 그래픽 전용 API 대신 `/api/users/me/settings`로 그래픽·음량·조작 설정을 묶되, 공개 프로필과 문서는 분리한다.
- 로그인에서는 서버값을 baseline으로 삼고 해당 UID의 미전송 변경만 재병합한다. 게스트 변경은 계정에 자동 업로드하지 않는다.
- 클라이언트 timestamp 최신값 비교는 쓰지 않는다. 서버 revision과 transaction으로 충돌을 검출한다.
- Apply 클릭 시점이 아닌 runtime 적용 성공 시점에 저장한다. 실패 복구와 서버 hydrate는 저장을 다시 유발하지 않는다.
- 그래픽 스토어에 HTTP를 직접 넣지 않는다. 적용 상태머신과 동기화 controller를 분리한다.
- saves/logs에는 설정의 마지막 값 덮어쓰기 정책을 그대로 재사용하지 않는다. API client/오류 처리 같은 기반만 재사용하고, 세이브는 서버 권위 체크포인트, 로그는 추가 기록과 중복 방지 정책으로 별도 설계한다.

## 2. 확인한 코드와 수정 이유

- `frontend/src/features/accounts/settings/services/settingsService.ts`: 백엔드라는 주석과 달리 `firestoreService("settings")` 직접 사용. HTTP로 교체한다.
- `accounts/settings/types.ts`: `antialiasing/shadowQuality/renderDistance`는 현재 그래픽 화면과 불일치. 제거한다.
- `graphic/settings/useGraphicsSettingsStore.ts`: draft/requested/applied, revision, 실패 복구가 이미 있으므로 유지·확장한다.
- `graphic/settings/GraphicsSettingsPanel.tsx`: 적용/이전 적용값 버튼만 있음. 슬롯 저장 UI는 없다.
- `graphic/settings/graphicsSnapshotStorage.ts`: 스냅샷 저장 헬퍼는 있으나 프로덕션 호출은 발견되지 않음. 프리셋 커스터마이징 동기화를 이번에 새로 활성화하지 않는다.
- `accounts/settings/hooks/useSettings.ts`: 외부 호출부가 검색되지 않음. 앱 최상단의 단일 동기화 진입점으로 대체한다.
- `features/audio/AudioManager.tsx`, `SoundObject.tsx`: 현재 설정 스토어를 읽으므로 유지한다.
- `global/hooks/leva/useAudioLeva.ts`: 마운트 시 초기 음량을 다시 쓰는 effect가 서버 복원값을 덮지 않도록 수정한다.
- `core/systems/updateBasicCameraPosition.ts`: 플레이 카메라 감도/반전을 설정 스토어에서 읽는다. 디버그 카메라는 기존 개발자 설정을 유지한다.
- 인증은 쿠키 세션과 Firebase ID token이 함께 존재한다. 신규 설정 요청은 기존 userService와 동일하게 Bearer token 및 credentials를 사용하되 요청 직전 UID 일치를 검사한다.

## 3. 저장 모델

Firestore 컬렉션은 기존 `settings/{uid}`를 유지한다. RTDB의 dedicated session 경로와 분리한다. 문서는 사용자 본인 API만 접근한다.

```ts
interface UserSettingsV2 {
  schemaVersion: 2;
  revision: number; // 서버에서만 증가. 그래픽 런타임 revision과 별개
  updatedAt: number; // 서버에서 생성하는 epoch milliseconds
  graphics: {
    preset: 'low' | 'medium' | 'high';
    values: GraphicsValues; // graphic/settings/types.ts의 현재 타입 재사용
  };
  audio: {
    masterVolume: number;
    sfxVolume: number;
    musicVolume: number;
  };
  controls: {
    mouseSensitivity: number;
    invertY: boolean;
  };
}
```

`graphics.values`는 마지막으로 적용 성공한 `applied.values`다. 현재 구현에서 이 값은 GPU 보정 전 요청값이다. `preset`은 해당 적용의 `applied.preset`이다. 커스텀 값은 프리셋과 달라도 허용한다. 프리셋 선택은 여전히 코드 내 기본 스냅샷을 불러오며 마지막 커스텀 값은 별도로 복원된다.

저장하지 않는 항목: draft, selectedPreset(미적용 선택), effective, runtimes, 런타임 revision/status/error, previousApplied, 전체 기본 스냅샷, 이동속도.

기본값:

- 그래픽: 현재 `GRAPHICS_SNAPSHOTS.high.values`의 깊은 복사 및 preset high.
- 음량: master 0, sfx 1, music 0.5로 현재 동작 유지.
- 조작: sensitivity 0.002, invertY false.
- 신규 문서가 없는 GET 응답: revision 0, updatedAt 0. GET은 신규 문서를 생성하지 않는다.
- TS/Java 기본값 일치 여부는 공통 JSON fixture를 각 언어 테스트에서 읽어 확인한다.

## 4. API 계약

### GET /api/users/me/settings

- 인증 UID는 `Principal.getName()`에서 얻는다.
- 응답 200: `UserSettingsV2` 전체 객체. `Cache-Control: no-store`.
- 문서 미존재만 기본값을 반환한다. DB 장애를 미존재로 취급하지 않는다.

### PATCH /api/users/me/settings

```json
{
  "schemaVersion": 2,
  "expectedRevision": 4,
  "changes": {
    "audio": { "masterVolume": 0.6 },
    "controls": { "invertY": true }
  }
}
```

- `changes`는 비어 있지 않아야 한다. audio/controls는 지정한 필드만 병합한다.
- graphics를 보낼 경우 `{preset, values}` 전체를 필수로 받는다. 그래픽은 하나의 일관된 설정 묶음으로 충돌 처리한다.
- 미지 필드, null, uid/updatedAt/revision 직접 지정은 400. 필드 누락과 null을 구분하는 parser/DTO를 쓴다.
- 성공 200: 저장 완료한 전체 객체. 별도 GET을 호출하지 않는다.
- Firestore transaction에서 문서 읽기 → 필요시 구형 데이터 정규화 → revision 비교 → 부분 병합 → 전체 검증 → revision + 1 및 서버 시각 저장.
- 미존재 문서는 expectedRevision 0일 때 생성한다. 신규 생성 경쟁도 transaction으로 처리한다.
- 현재 값과 변경값이 완전히 같으면 revision을 올리지 않고 현재 문서를 반환한다. 다만 revision 비교를 먼저 수행한다.
- 타임아웃 등으로 성공 여부를 모르는 요청은 GET으로 확인 후 아직 다른 필드만 재전송한다.

공통 오류 형식:

```json
{
  "code": "SETTINGS_REVISION_CONFLICT",
  "message": "설정이 다른 곳에서 변경되었습니다.",
  "fieldErrors": {},
  "current": { "...": "409에서만 현재 UserSettingsV2 전체 포함" }
}
```

| HTTP | code | 클라이언트 동작 |
|---|---|---|
| 400 | SETTINGS_VALIDATION_FAILED | 해당 필드 오류 표시, 자동 재시도 중지 |
| 401 | AUTH_REQUIRED | 같은 UID 토큰 갱신 1회 후 실패하면 동기화 정지 |
| 404 | USER_PROFILE_NOT_FOUND | 프로필 삭제/미존재로 저장 중지 |
| 409 | SETTINGS_REVISION_CONFLICT | current 기준으로 미저장 의도만 재병합 |
| 409 | SETTINGS_SCHEMA_UNSUPPORTED | 자동 재시도 중지, 업데이트 안내 |
| 503 | SETTINGS_STORE_UNAVAILABLE | 현재 적용값 유지, 로컬 대기 저장 및 재시도 |
| 503 | SETTINGS_DATA_INVALID | 저장 문서 손상으로 자동 재시도 중지, 데이터 복구 필요 |

인증 실패는 신규 API에서 JSON 401을 보장하도록 SecurityConfig의 entry point를 확인/보완한다. settings 전용 예외 처리기를 추가하며 기존 프로필 오류 응답은 불필요하게 바꾸지 않는다.

## 5. 검증 규칙

| 필드 | 허용값 |
|---|---|
| schemaVersion | 2 |
| expectedRevision | 0 이상의 안전한 정수 |
| graphics.preset | low, medium, high |
| resolution.renderScale | 유한수 0.5~1 |
| resolution.maxDpr | 1, 1.5, 2 |
| particles.density | 유한수 0.25~1 |
| shadows.cascades | 정수 1, 2, 3 |
| shadows.mapSizes | 정확히 3개, 각각 512/1024/2048/4096 |
| shadows.maxDistance | 유한수 30~200 |
| water.depthScale | 0.25, 0.5, 0.75, 1 |
| enabled 계열 및 invertY | boolean |
| 음량 3개 | 유한수 0~1 |
| mouseSensitivity | 유한수 0.0001~0.02, 기본 0.002 |

그래픽 검증은 기존 `validateGraphicsSettings.ts`와 정확히 맞춘다. 서버도 모든 중첩 필드를 검증하고 문자열 숫자를 숫자로 자동 변환해 허용하지 않는다. 감도 범위는 이번 구현에서 새로 정한 제품 값이다. UI step은 0.0001로 한다.

## 6. 프론트 구조와 동기화 상태

렌더링 스토어와 서버 동기화 책임을 분리한다.

- `useGraphicsSettingsStore`: 기존 GPU 적용/복구 상태의 원본.
- `useSettingsStore`: audio/controls 런타임 값의 원본. 구형 graphics 필드 삭제. 사용자 변경과 서버 hydrate 액션을 구분하고 깊은 기본값 복사를 사용한다.
- `SettingsSyncController` 신규: GET/PATCH, 캐시, dirty 필드, 재시도, 계정 세대 관리. React 없이 주입한 API/storage/timer로 테스트 가능하게 작성한다.
- `useSettingsSync` 신규: App에서 한 번 마운트하고 auth UID 변경과 controller 생명주기 연결. Canvas 및 설정 패널 마운트 여부에 종속시키지 않는다.
- `useSettingsSyncStore` 신규: UI에 노출할 `loading | synced | pending | saving | offline | error`와 오류 메시지.

controller 내부 필수 상태:

```ts
type SyncContext = {
  uid: string | null;
  generation: number;
  serverSnapshot: UserSettingsV2 | null;
  pending: SettingsChanges;
  fieldSequence: Record<string, number>;
  // graphics는 단일 key, audio/controls는 leaf key 단위
  inFlight: null | { generation: number; uid: string; changes: SettingsChanges;
    fieldSequence: Record<string, number> };
};
```

### 로그인·재접속

1. UID가 바뀌면 generation 증가, 이전 GET/PATCH abort, 타이머와 구독 해제.
2. 이전 계정의 draft/applied/undo/audio/controls를 제거한다. 그래픽 runtimes 등록 목록은 유지하되 새 revision을 발급하고 안전한 기본 요청부터 시작한다. 이전 revision의 보고는 기존 검사로 무시한다.
3. 해당 UID의 캐시만 읽는다. 없으면 기본값으로 실행한다. 새 계정에 이전 계정 캐시나 게스트 설정을 자동 복사하지 않는다.
4. GET을 실행한다. 성공 시 서버값 + 이 UID의 미저장 변경을 병합한다. 조회 중 생긴 사용자 변경이 서버 응답에 지워지지 않게 한다.
5. audio/controls는 hydrate 액션으로 반영하고 graphics는 `hydratePreferences()`를 통해 정상 적용 경로에 넣는다. hydrate 자체는 dirty 변경으로 만들지 않는다.
6. 조회 중 사용자가 그래픽 draft를 편집한 경우 draft 편집 sequence가 달라졌으면 draft를 보존한다. 복원할 requested 값과 사용자 편집값을 구분한다.
7. 대기 중 graphics는 복원 후 해당 기기의 runtime 적용 성공을 확인해야 전송 가능하다. 실패한 대기 그래픽은 자동 전송을 중단하고 재적용 UI를 제공한다.
8. GET 실패 시 같은 UID 캐시/기본값으로 계속 실행하되 서버 기본값 덮어쓰기 금지. GET이 성공하기 전 PATCH하지 않는다.
9. focus/online 이벤트에서 재조회한다. 이미 요청 중이면 합친다. 다른 탭/기기 변경은 이 시점 또는 다음 PATCH의 충돌 응답으로 반영한다. 실시간 구독은 이번 범위에 없다.

### 변경·저장

- 오디오/조작 변경: 화면에 즉시 반영, leaf 필드 dirty 기록, 로컬 캐시 저장, 마지막 변경 500ms 뒤 PATCH.
- 그래픽 draft 편집·프리셋 선택: 서버 요청 없음.
- `applyDraft()`/`undo()`: 요청 origin을 user로 기록. 모든 현재 runtime이 동일 revision 보고를 완료하고 status가 applied가 된 경우에만 `{preset, values}`를 pending에 넣고 즉시 저장 시도.
- 복원 origin은 hydrate, 실패 복구 origin은 recovery로 표시해 성공 보고가 서버 저장으로 되먹임되지 않게 한다. runtime이 없는 상태는 applied로 확정하지 않고 실제 runtime 등록 후 완료를 기다린다.
- Apply 실패: 이전 값 복구, 실패한 값을 pending/서버에 기록하지 않음. 이미 저장된 서버 선호값도 fallback으로 덮지 않음.
- 한 계정에 PATCH는 한 개만 진행한다. 요청 중 추가 변경은 별도 pending으로 유지한다.
- 성공 응답에서는 전송 때 field sequence와 현재 sequence가 같은 항목만 dirty 해제한다. 이전 응답으로 최신 UI 값을 덮지 않는다.
- 서버 응답을 직접 사용자 setter로 반영하지 않는다. hydrate/ack 경로만 사용한다.
- 409 revision 충돌: current를 새 baseline으로 두고 로컬 dirty 필드만 다시 병합. 같은 필드는 마지막으로 서버가 수락한 사용자 편집이 최종값이 된다. graphics는 전체 단위. 연속 3회 충돌 후 자동 반복 중지, 재시도 버튼 표시.
- 네트워크/503(SETTINGS_DATA_INVALID 제외): 1초, 2초, 4초, 8초, 16초, 최대 30초의 기본 간격에 0~249ms jitter를 더한다. 재확인 GET이 성공해도 pending이 남아 있으면 실패 횟수를 유지하며, PATCH 성공 또는 GET으로 pending 전체 반영을 확인하면 초기화한다. 수동 재시도와 계정 전환도 횟수를 초기화한다. offline에서는 타이머 중지, online이면 GET 후 재시도. 변경값이 없으면 요청하지 않는다.
- 401 갱신은 요청에 캡처한 UID와 `auth.currentUser.uid`가 일치할 때만 수행한다. 토큰 획득 후에도 generation/UID를 검사하여 A의 pending을 B의 token으로 전송하지 않는다.
- abort는 서버 커밋을 취소한다고 가정하지 않는다. 이전 UID 응답은 무시하며 다음 A 로그인에서 GET으로 실제 서버 상태를 확인한다.

### 캐시·로그아웃

- 키: `planet.user-settings.v2:user:<uid>`, 게스트는 `planet.user-settings.v2:guest`. UID가 guest여도 게스트 캐시와 충돌하지 않는다.
- 내용: cacheVersion, serverSnapshot, pending. fieldSequence는 메모리에서만 유지하고 캐시 재로드 시 pending 필드별로 재발급한다. token/쿠키/프로필 이메일 저장 금지.
- 캐시 읽기에도 스키마 검증. 손상되면 해당 캐시만 무시한다. 용량/권한 오류는 메모리로 계속 동작하고 저장 실패 안내.
- 로그아웃 시 이미 pending은 사용자 전용 캐시에 남기고 즉시 런타임을 게스트값으로 초기화한다. 서버 flush 완료를 로그아웃 조건으로 삼지 않는다.
- 재로그인 시 GET 후 pending을 재병합한다. 브라우저 데이터 삭제 시 미전송 변경은 잃을 수 있다.
- beforeunload/pagehide는 로컬 캐시만 최선 노력으로 기록한다. 창 닫기 HTTP 성공을 보장하지 않는다.
- 기존 전역 `planet.graphics.preset.v1`는 게스트 초기값에만 사용하고 신규 UID의 계정 설정으로 자동 업로드하지 않는다. 기존 전역 프리셋 구독은 제거하여 계정 간 값이 섞이지 않게 한다.

## 7. UI·조작 적용

- GraphicsSettingsPanel: 기존 적용 상태 옆에 별도 서버 저장 상태 표시. 예: `화면 적용 완료 · 서버 저장 대기`, `서버 저장 완료`, `오프라인: 이 기기에 보관 중`. 오류 시 재시도 버튼.
- AudioSettingsPanel: 동일한 저장 상태 컴포넌트 사용. 슬라이더 조작은 즉시 반영.
- ControlsSettingsPanel 신규: 감도 슬라이더/수치 출력 및 Y축 반전 체크박스. 기존 EscapeMenu의 설정 탐색 구조에 탭 추가.
- `updateBasicCameraPosition`: 감도는 현재 settings.controls에서 가져오고, 마우스 pitch delta에만 invertY 부호를 적용한다. recoil/shake pitch에는 반전/감도를 곱하지 않는다.
- `updateDebugCameraPosition`: 개발자 카메라 설정 유지.
- `useAudioLeva`: 초기 렌더 effect로 스토어에 쓰지 않고 실제 사용자 onChange에서 변경 액션을 호출한다. 서버 복원 시 표시값을 갱신하되 다시 write하지 않도록 guard를 둔다.
- `hydratePreferences`는 snapshots를 기본 프리셋으로 유지하고 requested/preset을 복원한다. draft는 사용자 미편집일 때만 교체한다. 계정 전환 시 previousApplied는 반드시 null로 초기화한다.

## 8. 백엔드 파일 구성

`backend/src/main/java/com/example/planet_server/settings/` 아래 추가:

| 파일 | 역할 |
|---|---|
| UserSettingsController.java | GET/PATCH 라우팅, Principal UID 추출 |
| UserSettingsService.java | 기본값, migration, 검증 및 부분 병합 정책 |
| UserSettingsRepository.java | 테스트 가능한 저장소 인터페이스 |
| FirestoreUserSettingsRepository.java | Admin SDK 읽기 및 transaction CAS |
| UpdateSettingsRequest.java | schemaVersion/expectedRevision/changes 요청 파싱 |
| UserSettingsValidator.java | 허용 필드/타입/범위 검증 |
| UserSettingsDefaults.java | 서버 기본값 |
| UserSettingsMigration.java | 구형 문서에서 V2 변환 |
| SettingsApiException.java, SettingsExceptionHandler.java | 전용 오류 계약 |

V2 문서는 별도 중첩 DTO 클래스로 만들지 않는다. 강제 숫자 변환을 막고 필드 누락과 null을 구분하기 위해 검증된 Map으로 표현하며, 전체 스키마 검사는 UserSettingsValidator가 담당한다.

Firestore 접근은 기존 FirebaseAdminProvider 초기화 패턴을 따른다. API 요청이 DB 응답을 무한 대기하지 않도록 읽기/transaction 결과 대기는 설정값 `app.settings.store-timeout-ms=5000`으로 제한한다. 타임아웃은 503이며 실제 커밋 여부는 이후 GET으로 확인한다. transaction 재시도 callback 내부에서 외부 부작용이나 로그 중복 기록을 하지 않는다.

## 9. 데이터 이전·접근 제어·배포

구형 `settings/{uid}`는 schemaVersion이 없고 graphics/controls/audio/updatedAt가 있는 문서로 인식한다.

1. 서버 조회 transaction에서 구형 문서이면 V2로 변환 후 revision 1 및 서버 시각으로 저장한다. 동시에 최초 GET이 와도 한 번만 변환한다.
2. 기존 audio, mouseSensitivity, invertY는 유효한 필드만 승계한다. 누락/잘못된 필드는 각각 기본값 적용.
3. 구형 antialiasing/shadowQuality/renderDistance는 현재 그래픽으로 의미가 같다고 간주하지 않고 기본 high로 전환한다. movementSpeed 제거.
4. 이미 V2인데 구조가 손상됐으면 조용히 덮어쓰지 말고 서버 오류/운영 로그로 처리한다. 미래 schemaVersion은 409 SETTINGS_SCHEMA_UNSUPPORTED로 보호한다.
5. legacy 로컬 snapshot 파일은 자동 업로드하지 않는다. 현재 UI에 없는 슬롯 기능을 이 작업에서 확대하지 않는다.

Firestore settings 경로의 클라이언트 직접 read/write는 최종적으로 차단하고 Admin SDK만 사용한다. 저장소에는 격리 테스트용 `backend/settings-emulator/firestore.rules`만 있고 운영 규칙은 없으므로 현재 배포 규칙을 확보해 기존 정책에 settings 제한만 병합해야 한다. 테스트용 규칙을 운영에 배포하거나 기존 rules 전체를 추정하여 교체하지 않는다. 상위 wildcard allow가 settings를 다시 허용하지 않는지도 검증한다. 친구/DM 경로의 현재 접근 권한을 이번 작업으로 일괄 차단하지 않는다.

배포 순서: 백엔드/fixture 검증 → 신규 프론트 배포 → settings 직접 접근 차단 및 이전 탭 갱신 안내 → smoke test. 구형 클라이언트의 직접 쓰기가 V2 문서를 되돌리지 않도록 전환 시간에는 설정 변경 기능을 잠시 제한하거나 규칙과 프론트를 함께 전환한다. 롤백은 V2 호환 버전으로만 하며 데이터 다운그레이드는 하지 않는다.

현재 `DELETE /api/users/me`는 인증 계정 삭제가 아닌 프로필 삭제다. 이번 구현에서는 사용자 프로필 삭제 시 settings 문서도 동일 Firestore batch로 삭제하도록 서비스/repository 경계를 조정하고, 프론트 성공 처리에서 해당 UID 설정 캐시도 지운다. 삭제를 호출하기 전에 sync controller를 정지하여 in-flight 쓰기가 삭제 뒤 문서를 재생성하지 않게 하며, 서버에서도 프로필 존재를 PATCH transaction에서 확인해 삭제 뒤 쓰기를 거절한다. 별도 실제 회원 탈퇴 기능은 범위 밖이다.

## 10. 구현 순서와 완료 기준

### 단계 1 — 타입·기본값·계약 확정

- `accounts/settings/types.ts`를 V2/SettingsChanges로 교체, graphics 타입 재사용.
- `constants.ts` 깊은 복사 factory, `validateUserSettings.ts` 신규.
- `docs/contracts/user-settings-v2.json`에 기본값/정상 PATCH/오류 fixture 추가.
- 구형 movementSpeed/graphics 참조 제거. 완료: TS 타입 검사 및 fixture 검증 통과.

### 단계 2 — 서버 저장 API

- 위 Java 파일들 구현, GET/PATCH/transaction/migration/401/409/503 처리.
- 신규 설정 PATCH는 프로필 존재를 확인하고 없으면 `404 USER_PROFILE_NOT_FOUND`로 재시도 중지. 정상 가입/로그인은 기존 프로필 초기화 흐름 유지.
- 프로필 삭제와 settings 삭제 batch 연결.
- 완료: 서버 단위 테스트 및 Firestore emulator 동시성 검증 통과.

### 단계 3 — HTTP 서비스·동기화 엔진

- `frontend/src/global/services/apiClient.ts` 신규: token, credentials, status/code/body를 보존하는 ApiError, AbortSignal, UID 검사. 기존 auth API를 무리하게 합치지 않는다.
- settingsService는 `getMySettings`, `patchMySettings`로 변경. 호출자가 uid를 URL/body에 넘기지 않음. controller가 인증 일치 검사용 UID만 apiClient에 전달.
- `settings/services/SettingsSyncController.ts`, `settings/storage/settingsCache.ts`, `settings/stores/useSettingsSyncStore.ts`, `settings/hooks/useSettingsSync.ts` 신규.
- 기존 useSettings 훅의 중복 GET/쓰기 경로 제거 또는 신규 controller facade로 교체.
- 완료: 지연 응답/추가 변경/401/409/계정 변경/재시도 테스트 통과.

### 단계 4 — 실제 런타임 연결

- App에 단일 sync hook 연결, StrictMode 재마운트 정리 보장.
- graphics store에 origin, hydratePreferences, 계정 reset, 사용자 성공 적용 이벤트 추가.
- 오디오 스토어, Leva, 카메라 소비부 연결. ControlsSettingsPanel 및 저장 상태 UI 추가.
- 완료: Apply 성공만 저장되고 audio/controls가 실제 동작에 반영됨.

### 단계 5 — 이전·규칙·회귀 검증

- legacy migration, UID별 캐시, 프로필 삭제 정리 검증.
- 실제 rules 확보 후 emulator에서 settings 직접 접근 차단 검증.
- README에 API/동작/개발용 emulator 검증 절차 추가.
- 완료: 아래 시나리오 전부 통과 및 서버 재시작 후 계정 설정 유지.

## 11. 테스트 명세

서버 단위/통합 테스트:

1. 신규 GET 기본값과 DB 미생성, 신규 PATCH revision 1 생성.
2. 유효한 설정 round-trip 및 잘못된 타입/범위/null/미지 필드 거부.
3. audio 한 필드 PATCH가 나머지 audio/controls/graphics를 보존.
4. 같은 revision 동시 PATCH에서 하나만 성공, 다른 요청 409와 최신 current.
5. DB 장애 503, 미존재 기본값과 구분, 미인증 401, 사용자 A가 B 문서를 수정할 입력 경로 없음.
6. legacy migration의 필드별 승계/기본값 적용 및 동시 migration 안전성.
7. 미래 schemaVersion 보존, V2 손상 데이터 자동 덮어쓰기 금지.
8. 프로필/settings batch 삭제 및 삭제와 PATCH 경쟁에서 설정 재생성 방지. emulator에서 동일 시작 gate로 삭제/PATCH를 10회 경합시키고 두 작업 종료 후 두 문서 모두 미존재인지 확인한다. PATCH는 삭제 전 성공(200) 또는 프로필 미존재(404)만 허용한다. 이 테스트는 저장소 경합을 검증하며 HTTP 삭제 경로와 브라우저 캐시 정리의 통합 검증을 대체하지 않는다.

프론트 controller 테스트 (`tsx` + 기존 node assert 스타일, 가짜 clock/API/storage 주입):

1. 로그인 GET 1회, 서버 hydrate가 다시 PATCH를 유발하지 않음.
2. 500ms debounce, in-flight 중 입력 보존, 과거 ack가 최신 dirty를 지우지 않음.
3. GET 도중 사용자 입력 및 draft 편집 보존.
4. Apply 실패/복구/단순 프리셋 선택 시 저장 없음. Apply/Undo 성공은 정확한 값을 저장.
5. 계정 A 요청 지연 중 B 로그인 시 A 응답/토큰/캐시가 B에게 적용되지 않음.
6. offline → 새로고침 → 같은 UID 재로그인 → GET/병합/동기화, 다른 UID에는 미전송 값 미적용.
7. 409 서로 다른 필드 병합 및 같은 필드 정책, 3회 상한, 성공 응답 유실 후 GET 확인.
   GET 성공/PATCH 연속 실패에서도 1→2→4→8→16→30초 기본 재시도 간격 유지 및 PATCH 복구 후 1초 초기화 확인.
8. localStorage 손상/예외, StrictMode mount/unmount 후 중복 타이머/구독 없음.
9. 그래픽 런타임 미등록 대기, 계정 전환 후 이전 runtime 보고/undo 차단.
10. 감도와 invertY가 마우스 입력에만 적용되고 recoil/shake는 유지.

수동 인수 테스트:

- 로그인 → 그래픽 커스텀 적용 → 저장 완료 → 새로고침: 값과 UI 일치.
- 음량 변경 후 새로고침: 실제 master/music/sfx 출력에 적용.
- 계정 A/B 전환: 그래픽·음량·감도·Undo 이력 혼합 없음.
- 다른 기기/브라우저에서 설정 복원, GPU 제한은 effective에만 반영.
- 서버 중단 중 변경 후 복구: 화면은 계속 사용 가능, 대기값 정상 저장.
- 다중 탭에서 서로 다른 음량 필드 변경: 충돌 후 둘 다 유지.
- 서버 재시작: Firestore에서 동일 설정 복원.
- 로그아웃/새 계정 로그인 시 이전 계정의 사용자 요청이 전송되지 않음.

검증 명령(구현 시 실행):

```powershell
# frontend 디렉터리
npm run test:graphics
npm run test:settings  # _test-user-settings.ts에 연결하는 신규 script
npm run build
npm run lint

# backend 디렉터리
.\gradlew.bat test
```

Firestore emulator 통합 테스트는 별도 `settingsIntegrationTest` Gradle task/tag로 분리하고, emulator host가 없으면 실행을 실패시켜 실제 운영 DB에 접속하지 않도록 한다. 설정 문서 검증에는 dedicated RTDB 서버를 띄우지 않는 격리 구성을 사용한다. 기존 빌드/린트 오류가 있다면 변경 유발 오류와 구분해 기록한다.

## 12. 최종 완료 정의

설정 서비스의 Firestore 직접 접근이 제거되고, 본인 인증 API를 통해 그래픽·음량·조작값이 저장/복원된다. Apply 실패값, 다른 계정 값, 오래된 응답은 저장 데이터를 오염시키지 않는다. 사용자에게 화면 적용 상태와 서버 저장 상태가 각각 보이며, 오프라인 변경은 해당 계정에만 남아 재연결 시 처리된다. 코드·테스트·migration·rules 전환·README까지 완료해야 작업을 완료로 본다.

## 13. 작업 체크리스트

작업 단위별 진행 상태를 여기에 기록한다. 상태 표기: `[ ]` 미착수, `[~]` 진행 중, `[x]` 완료, `[!]` 보류/차단.

### 단계 1 — 타입·기본값·계약 확정

- [x] 1-1. `accounts/settings/types.ts`를 `UserSettingsV2` / `SettingsChanges`로 교체하고 `graphic/settings`의 `GraphicsValues` 재사용
- [x] 1-2. `accounts/settings/constants.ts`에 깊은 복사 기본값 factory 추가 (그래픽 high, 음량 0/1/0.5, 감도 0.002·invertY false)
- [x] 1-3. `validateUserSettings.ts` 신규 작성 (5장 검증 규칙, `validateGraphicsSettings.ts`와 일치)
- [x] 1-4. `docs/contracts/user-settings-v2.json` fixture 추가 (기본값/정상 PATCH/오류 케이스)
- [x] 1-5. 구형 `movementSpeed`, `antialiasing/shadowQuality/renderDistance` 참조 전부 제거
- [x] 1-6. 완료 확인: TS 타입 검사 통과 + fixture 검증 통과

### 단계 2 — 서버 저장 API

- [x] 2-1. `settings/` 패키지에 Document/Defaults/Request DTO 작성
- [x] 2-2. `UserSettingsValidator` 구현 (서버측 전체 중첩 검증, 문자열→숫자 변환 금지)
- [x] 2-3. `UserSettingsMigration` 구현 (구형 문서 → V2, 필드별 승계/기본값)
- [x] 2-4. `UserSettingsRepository` 인터페이스 + `FirestoreUserSettingsRepository` (transaction CAS, `app.settings.store-timeout-ms=5000`)
- [x] 2-5. `UserSettingsService` 구현 (기본값·병합·revision 증가·동일값 시 revision 유지)
- [x] 2-6. `UserSettingsController` GET/PATCH 라우팅, `Principal.getName()` UID 추출
- [x] 2-7. `SettingsApiException` / `SettingsExceptionHandler` 및 401 JSON 응답 보장 (SecurityConfig entry point 확인)
- [x] 2-8. PATCH 시 프로필 존재 확인 → 없으면 `404 USER_PROFILE_NOT_FOUND`
- [x] 2-9. 프로필 삭제와 settings 문서 batch 삭제 연결
- [~] 2-10. 완료 확인: 서버 단위 테스트(11장 1~8) + Firestore emulator 동시성 검증 통과

### 단계 3 — HTTP 서비스·동기화 엔진

- [x] 3-1. `global/services/apiClient.ts` 신규 (token, credentials, ApiError, AbortSignal, UID 검사)
- [x] 3-2. `settingsService`를 `getMySettings` / `patchMySettings`로 교체, Firestore 직접 접근 제거
- [x] 3-3. `settings/storage/settingsCache.ts` 신규 (`planet.user-settings.v2:user:<uid>`, 스키마 검증, 손상 시 무시)
- [x] 3-4. `settings/services/SettingsSyncController.ts` 신규 (generation, pending, fieldSequence, inFlight)
- [x] 3-5. 로그인·재접속 흐름 구현 (6장 1~9: GET 병합, draft 보존, focus/online 재조회)
- [x] 3-6. 변경·저장 흐름 구현 (500ms debounce, 단일 in-flight, ack sequence 검사)
- [x] 3-7. 오류 처리 구현 (401 1회 갱신, 409 재병합·3회 상한, 503 백오프+jitter)
- [x] 3-8. `settings/stores/useSettingsSyncStore.ts` 신규 (`loading|synced|pending|saving|offline|error`)
- [x] 3-9. `settings/hooks/useSettingsSync.ts` 신규, 기존 `useSettings` 중복 경로 제거/대체
- [x] 3-10. 완료 확인: 프론트 controller 테스트(11장 1~9) 통과

### 단계 4 — 실제 런타임 연결

- [x] 4-1. App 최상단에 단일 sync hook 연결, StrictMode 재마운트 정리 보장
- [x] 4-2. `useGraphicsSettingsStore`에 origin(user/hydrate/recovery), `hydratePreferences()`, 계정 reset 추가
- [x] 4-3. 사용자 적용 성공 이벤트 → pending 반영 (모든 runtime이 동일 revision applied 보고 시에만)
- [x] 4-4. `useSettingsStore` 구형 graphics 필드 삭제, 사용자 변경/hydrate 액션 분리
- [x] 4-5. `useAudioLeva` 초기 effect write 제거 및 hydrate guard 추가
- [x] 4-6. `updateBasicCameraPosition` 감도/invertY 연결 (마우스 pitch delta에만 적용, recoil/shake 제외)
- [x] 4-7. `ControlsSettingsPanel` 신규 + EscapeMenu 탭 추가
- [x] 4-8. 저장 상태 UI 컴포넌트 추가 및 Graphics/Audio 패널에 연결
- [x] 4-9. 기존 전역 `planet.graphics.preset.v1` 구독 제거 (게스트 초기값 용도만 유지)
- [~] 4-10. 완료 확인: Apply 성공만 저장되고 audio/controls가 실제 동작에 반영됨

### 단계 5 — 이전·규칙·회귀 검증

- [x] 5-1. legacy migration 실동작 검증 (localhost Firestore emulator)
- [x] 5-2. UID별 캐시 격리 및 계정 전환 회귀 검증
- [~] 5-3. 프로필 삭제 시 settings·캐시 정리 검증 (저장소 삭제/PATCH 10회 경합 및 controller 캐시 삭제 테스트 통과. 실제 HTTP 삭제와 브라우저 연결 인수 검증 대기)
- [!] 5-4. 현재 배포 중인 Firestore rules 확보 (추정 교체 금지)
- [!] 5-5. settings 직접 접근 차단 규칙 병합 및 emulator 검증 (상위 wildcard allow 확인 포함)
- [x] 5-6. README에 API 계약·동작·emulator 검증 절차 추가
- [ ] 5-7. 완료 확인: 11장 수동 인수 테스트 전부 통과, 서버 재시작 후 계정 설정 유지

### 배포

- [ ] D-1. 백엔드/fixture 검증 완료
- [ ] D-2. 신규 프론트 배포
- [ ] D-3. settings 직접 접근 차단 및 이전 탭 갱신 안내
- [ ] D-4. smoke test

## 14. 진행 기록

각 단계를 마칠 때마다 아래에 날짜·항목·실제 변경 내용·검증 결과·다음 작업을 한 줄 이상으로 추가한다. 계획과 달라진 결정이 생기면 해당 본문 섹션도 함께 수정하고 여기에 이유를 남긴다.

| 날짜 | 항목 | 변경 내용 | 검증 | 비고 |
|---|---|---|---|---|
| 2026-09-17 | — | 계획 문서 작성 및 체크리스트 추가 | — | 구현 시작 전 |
| 2026-09-17 | 1~4차 구현 | V2 모델, GET/PATCH·CAS·migration, 계정별 캐시/동기화, 그래픽 성공 저장, 음량/조작 UI 연결 | test:settings, test:graphics, 백엔드 test 통과 | emulator·실브라우저·배포 규칙 검증 대기 |
| 2026-09-17 | 검증 재확인 | 코드 변경 없음. 체크리스트 1~4단계 주장과 실제 파일 대조 | lint 통과, build(tsc -b + vite) 통과, test:settings/test:graphics 통과, `gradlew test --rerun-tasks` 통과 | `gradlew test`는 UP-TO-DATE로 건너뛰므로 재검증 시 `--rerun-tasks` 필요. 남은 블로커는 운영 rules 확보(5-4/5-5) |

### 인수인계 메모 (진행 중)

2026-09-20 보강 및 재검증:

- GET 성공/PATCH 연속 실패에서 backoff가 매번 1초로 초기화되던 문제를 수정했다. 1→2→4→8→16→30초 및 상한 유지, 저장 복구 후 초기화 회귀 테스트를 추가했다.
- emulator 테스트의 `NoCredentials`가 SDK의 별도 연결 경로를 선택하던 문제를 수정했다. 검증된 loopback 주소를 host/emulatorHost 양쪽에 지정하고 SDK의 emulator 관리자 인증을 유지한다. 테스트용 deny-all 규칙은 그대로 유지한다.
- 프로필/settings batch 삭제와 PATCH의 10회 동시 실행 테스트를 추가했다. 두 작업 종료 후 두 문서 미존재를 확인한다.
- 검증: `test:settings`, `test:graphics`, `lint`, `tsc -b` 통과. 백엔드 설정 단위/API 테스트 6개 및 localhost emulator 통합 테스트 2개 통과. 이번에는 전체 백엔드 테스트와 Vite production build를 재실행하지 않았다.
- 본문의 캐시 키/fieldSequence 저장 정책, 오류 코드, 운영/테스트 규칙 구분과 README 실행 명령을 실제 구현에 맞췄다. 2-10은 11장 전체 시나리오 커버리지까지 완료한 의미로 올리지 않고 진행 중으로 유지한다.

- Java 문서는 강제 숫자 변환과 null 누락 구분을 위해 중첩 DTO 대신 검증된 Map으로 표현한다. 별도 UserSettingsDocument.java는 만들지 않았고 UserSettingsValidator가 전체 스키마를 검사한다.
- UID가 실제 문자열 guest인 계정과 비로그인 캐시 충돌을 막기 위해 키는 `planet.user-settings.v2:user:<uid>` 및 `planet.user-settings.v2:guest`를 사용한다. fieldSequence는 메모리에서 유지하고 캐시 재로드 시 재발급한다.
- SettingsSyncController의 API/storage/timer를 주입하여 네트워크 없는 회귀 테스트 작성. 이전 useSettings 훅은 사용처가 없어 제거했다.
- 기존 전체 백엔드 테스트 통과. Gradle은 기본 sandbox에서 사용자 캐시 lock 접근 거부가 발생하여 승인된 elevated 실행으로 검증했다. tsx/esbuild도 sandbox spawn EPERM 때문에 elevated 실행했다.
- 현재 운영 Firestore rules와 Firebase 배포 설정이 저장소에 없으므로 운영 규칙 확보/병합/배포는 미완료. 추정 규칙을 배포하지 않았다.
- 프론트 build/lint는 2026-09-17 검증 기록에서 통과했다. 과거 검증과 이번 재검증 범위는 위 기록에서 구분한다. 남은 작업은 실브라우저 인수 테스트, 11장 미포함 시나리오 검증 보강, 운영 rules 확보/병합/검증 및 배포다.
