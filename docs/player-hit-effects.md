# 플레이어 피격 효과와 사운드

Ember에서 서버가 승인한 플레이어 피격에 몸 색상의 파편을 추가합니다. 기존 플래시와 반동은 함께 유지됩니다. 파편은 한 번에 약 115~160개, 최대 2,048개이며 연속 피격 시 프레임당 최근 12회까지 처리합니다.

## 피격음 넣기

1. 음원을 `frontend/public/assets/audio/sfx/player-hit.mp3`에 넣습니다.
2. `frontend/src/features/audio/soundCatalog.ts`의 `playerHit.url`을 `/assets/audio/sfx/player-hit.mp3`로 바꿉니다. OGG/WAV 등을 사용하면 실제 파일 확장자에 맞춰 경로를 지정합니다.
3. 내 캐릭터가 Ember에서 직접 피격되면 재생됩니다. 출혈, 환경 피해, 초기 동기화, 중복 서버 판정에는 재생하지 않습니다. 기존 효과음/전체 볼륨 설정을 따릅니다.

빈 URL은 비활성화 상태이며 음원 다운로드를 시도하지 않습니다. 기본 재생 음량은 `processPlayerDamageSystem.ts`의 `sound.play('playerHit', { volume: 0.8 })`에서 조절합니다.

## 파편 조절

`PlayerHitParticles.tsx`의 `count`, `speed`, `size`, `lifetime`, `emitterRadius`를 조절합니다. 플레이어 몸 색상을 주색으로 사용하고 밝은 파편을 섞습니다. 실제 게임 상태나 충돌 판정에는 영향을 주지 않습니다.
