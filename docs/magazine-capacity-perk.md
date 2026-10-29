# 장탄수 증가 퍽

- 기준: 사용자가 원격 fetch 완료를 확인한 `origin/dev` (`dbb1e39b`).
- 브랜치: `feature/magazine-capacity/donghyeok`, 별도 워크트리 없음.
- 기존 구조: 서버 `PlayerProgression`이 선택지와 랭크를 관리한다. 클라이언트의 재장전, HUD, 보조무기 교체, 저격총 약점 처치 보상은 기본 `magazineSize`를 직접 참조한다. 장탄수 퍽 및 용량 배율은 없다.
- 사용자 확인 동작: `EXTENDED_MAGAZINE`(확장 탄창), 총기 분류, 최대 5랭크, 랭크당 기본 용량 +20%, 소수점 올림. 재장전하는 총기(소총, 권총, 개틀링, RPG, 저격총)에 적용. 레이저 에너지, 카타나, 수류탄은 제외.
- 선택 즉시 남은 탄약을 보충하지 않는다. 이후 재장전으로 확장 용량을 채운다. 보조무기 교체와 저격총 약점 처치의 탄창 보충에도 적용한다.

## 체크포인트

1. 원인 및 적용 지점 기록.
2. 서버 퍽 등록과 배율 스냅샷, 클라이언트 타입 및 표시 추가.
3. 공통 탄창 용량 계산과 재장전/HUD/보조무기 보충 연결.
4. 서버 선택·랭크 제한·초기화와 클라이언트 탄약 회귀 검증.

모든 커밋은 `docs:`, `feat:`, `test:` 형식으로 로컬에만 생성하며 push하지 않는다.

## 검증 결과

- `npm run test:magazine-capacity`: 통과. 1랭크 용량(소총 29, 권총 15, 개틀링 180, RPG 2, 저격총 6), 5랭크 2배, 기존 가득 찬 탄창의 추가 재장전, 선택 시 탄약 미보충, 예비 탄창 소모와 고갈, HUD, 보조무기 교체, 저격총 약점 처치 보충, 레이저·카타나 제외, 초기화 및 구형 스냅샷 기본값 확인.
- `npm run test:progression`, `npm run test:augments`: 통과.
- `gradlew.bat test --tests '*PlayerProgressionTest' --tests '*ProgressionAuthorityTest'`: 통과. 새 퍽 습득, 최대 랭크 제한, 서버 스냅샷 배율과 사망 초기화 포함.
- `npm run build`: 통과. 저격총 회귀 테스트 추가 후 `tsc -b --pretty false`도 통과.
- 변경한 TypeScript 파일 ESLint 및 `git diff --check`: 통과.
- 실게임 수동 플레이 및 멀티플레이 브라우저 검증은 수행하지 않았다. Node 회귀 테스트의 오디오 미초기화 메시지는 실제 오디오 장치 없이 처치 보상 경로를 실행하면서 발생했다.
