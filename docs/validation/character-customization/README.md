# 캐릭터 커스터마이징 검증

- 작업일: 2026-10-27
- 브랜치: `feature/character-customization/donghyeok` (기반: `dev`, `182cd02e`)
- 브랜치명과 커밋 형식은 기존 저장소 이력의 `feature/<기능>/donghyeok`, `feat:`, `fix:`, `test:` 형식을 따랐다.

## 동작

닉네임 입력 화면에서 기본 캐릭터의 높이를 80~120%로 조절한다. 너비와 깊이는 높이의 제곱근에 반비례하므로 부피가 유지된다. 모자(없음/캡/왕관), 눈(기본/동그란 눈/졸린 눈)을 선택할 수 있다. 선택은 브라우저 로컬 저장소에 즉시 저장되고 실제 플레이 모델에도 적용된다. 계정별 서버 프로필 저장은 추가하지 않았다.

드래그로 미리보기를 회전한다. 정지/웅크리기/이동/점프 버튼은 선택한 동작을 반복 재생한다. 이동·점프 변형은 기존 `ProceduralPlayerModel` 애니메이션을 공유하며 점프는 게임의 중력·초속도, 웅크리기는 기존 prone 시각 배율을 사용한다. 외형 변경은 충돌체나 전투 판정을 변경하지 않는다.

외형은 기존 transform 메시지에 추가했다. 서버의 transform 저장·전달은 JSON 전체를 보존하는 기존 경로를 사용한다. 원격 모델은 수신된 외형을 사용하며 외형이 없는 구버전 메시지는 기본 캐릭터로 표시한다. 실제 두 클라이언트 사이의 멀티플레이 확인은 이번 자동화 범위에 포함되지 않았다.

## 검증 명령

`frontend` 디렉터리에서 실행:

```powershell
npm.cmd run test:character-customization
npm.cmd run test:character-customization-browser
$env:PREVIEW_RENDERER = 'webgl'
npm.cmd run test:character-customization-browser
npm.cmd run build
```

브라우저 실행기는 로컬 Vite와 임시 프로필의 headless Chrome을 시작하고 종료한다. `CHROME_PATH`로 Chrome 경로를 지정할 수 있다. 기본 렌더러는 WebGPU이며 `PREVIEW_RENDERER=webgl`이면 WebGL 백엔드를 사용한다.

## 확인 항목

- 체형 상·하한, NaN/비정상 입력, 알 수 없는 프리셋 기본값, 부피 보존
- 위치가 같아도 외형이 바뀌면 원격 플레이어 store가 갱신되는지
- 모든 프리셋·모션 버튼 선택, 체형 슬라이더, 로컬 저장·재수화·초기화
- 실제 3D 장면의 웅크리기 배율, 점프 높이 변화, 이동 애니메이션 진행
- 실제 `EntryScreen` 게스트 닉네임 화면에 미리보기 표시
- 외형 버튼이 닉네임 폼을 제출하지 않는지
- 375×667, 667×375, 1280×900에서 가로 넘침 없이 확정 버튼까지 스크롤 가능한지
- 브라우저 예외 없음, 수정한 신규 컴포넌트·데이터·테스트 ESLint 통과, TypeScript 및 프로덕션 빌드 통과

스크린샷은 실행할 때 갱신된다. 모바일 캡처는 닉네임 확정 버튼이 보이도록 스크롤한 상태다. 실제 모바일 기기의 터치 조작과 로그인 계정의 서버 응답을 포함한 입장 과정은 별도 확인 대상이다.
