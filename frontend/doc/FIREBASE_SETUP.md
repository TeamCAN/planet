# Firebase 프로젝트 설정 가이드

이 문서는 Firebase 프로젝트를 생성하고, 인증 및 Firestore를 활성화한 뒤, 필요한 키값을 `.env` 파일에 설정하는 전체 과정을 안내합니다.

---

## 1. Firebase 프로젝트 생성

1. [Firebase Console](https://console.firebase.google.com/) 에 접속합니다.
2. **프로젝트 추가** 버튼을 클릭합니다.
3. 프로젝트 이름을 입력합니다 (예: `teamCAN-planet`).
4. Google Analytics는 필요에 따라 활성화/비활성화합니다.
5. **프로젝트 만들기**를 클릭하고 생성이 완료될 때까지 기다립니다.

---

## 2. 웹 앱 등록 및 키 발급

1. 프로젝트 대시보드에서 **웹 아이콘 (`</>`)** 을 클릭합니다.
2. 앱 닉네임을 입력합니다 (예: `planet-web`).
3. **앱 등록** 버튼을 클릭합니다.
4. 화면에 표시되는 Firebase 설정 객체에서 아래 값들을 복사합니다:

```javascript
const firebaseConfig = {
  apiKey: "AIzaSy...",            // ← VITE_FIREBASE_API_KEY
  authDomain: "xxx.firebaseapp.com",  // ← VITE_FIREBASE_AUTH_DOMAIN
  projectId: "xxx",              // ← VITE_FIREBASE_PROJECT_ID
  storageBucket: "xxx.firebasestorage.app", // ← VITE_FIREBASE_STORAGE_BUCKET
  messagingSenderId: "123456789",     // ← VITE_FIREBASE_MESSAGING_SENDER_ID
  appId: "1:123:web:abc..."      // ← VITE_FIREBASE_APP_ID
};
```

5. 프로젝트 루트의 `.env` 파일을 열어 각 값을 입력합니다:

```
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_AUTH_DOMAIN=xxx.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=xxx
VITE_FIREBASE_STORAGE_BUCKET=xxx.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
VITE_FIREBASE_APP_ID=1:123:web:abc...
```

> `.env` 파일은 `.gitignore`에 등록되어 있어 git에 커밋되지 않습니다.
> 팀원은 `.env.example`을 참고하여 본인의 `.env` 파일을 생성하면 됩니다.

---

## 3. Authentication 활성화

1. Firebase Console 좌측 메뉴에서 **빌드 > Authentication** 을 클릭합니다.
2. **시작하기** 버튼을 클릭합니다.
3. **Sign-in method** 탭에서 사용할 인증 방식을 활성화합니다:

### 이메일/비밀번호
- **이메일/비밀번호** 항목을 클릭합니다.
- **사용 설정** 토글을 켭니다.
- **저장**을 클릭합니다.

### Google 로그인
- **Google** 항목을 클릭합니다.
- **사용 설정** 토글을 켭니다.
- **프로젝트 지원 이메일**을 선택합니다.
- **저장**을 클릭합니다.

### GitHub 로그인 (선택사항)
- **GitHub** 항목을 클릭합니다.
- **사용 설정** 토글을 켭니다.
- [GitHub Developer Settings](https://github.com/settings/developers) 에서 OAuth App을 생성합니다:
  - **Application name**: 앱 이름
  - **Homepage URL**: `http://localhost:5173` (개발용)
  - **Authorization callback URL**: Firebase에서 제공하는 콜백 URL을 복사하여 입력
- GitHub에서 발급받은 **Client ID**와 **Client Secret**을 Firebase에 입력합니다.
- **저장**을 클릭합니다.

---

## 4. Firestore Database 활성화

1. Firebase Console 좌측 메뉴에서 **빌드 > Firestore Database** 를 클릭합니다.
2. **데이터베이스 만들기** 버튼을 클릭합니다.
3. 위치를 선택합니다 (예: `asia-northeast3` - 서울).
4. **보안 규칙**에서 **테스트 모드에서 시작**을 선택합니다.
   > 개발이 완료되면 보안 규칙을 반드시 수정해야 합니다.
5. **만들기**를 클릭합니다.

---

## 5. 설정 확인

모든 설정이 완료되면 아래 항목을 확인합니다:

- [ ] `.env` 파일에 6개의 Firebase 설정값이 모두 입력되었는가
- [ ] Authentication에서 이메일/비밀번호 인증이 활성화되었는가
- [ ] Authentication에서 Google 로그인이 활성화되었는가 (사용 시)
- [ ] Firestore Database가 생성되었는가
- [ ] `npm run dev`로 앱이 정상 실행되는가

---

## 참고: 나중에 키값을 다시 확인하는 방법

1. Firebase Console > 프로젝트 설정 (좌측 상단 톱니바퀴 아이콘)
2. **일반** 탭 하단의 **내 앱** 섹션에서 웹 앱을 선택
3. **SDK 설정 및 구성**에서 `firebaseConfig` 객체를 확인
