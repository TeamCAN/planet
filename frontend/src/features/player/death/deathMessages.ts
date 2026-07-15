import type { DeathCause } from './types';

export const DEATH_MESSAGES: Record<DeathCause, readonly string[]> = {
  fall: [
    '발밑을 확인하지 못했습니다.',
    '너무 높은 곳에서 떨어졌습니다.',
    '중력이 한 수 위였습니다.',
  ],
  combat: [
    '전투에서 쓰러졌습니다.',
    '상대의 공격을 버티지 못했습니다.',
    '잠시 숨을 고를 시간이 필요합니다.',
  ],
  environment: [
    '환경 피해로 쓰러졌습니다.',
    '행성이 조금 거칠게 반겼습니다.',
    '위험 구역에서 오래 버티지 못했습니다.',
  ],
  unknown: [
    '알 수 없는 이유로 쓰러졌습니다.',
    '예상하지 못한 사고가 발생했습니다.',
    '잠시 후 다시 시도해 주세요.',
  ],
};

export const pickDeathMessage = (cause: DeathCause): string => {
  const messages = DEATH_MESSAGES[cause] ?? DEATH_MESSAGES.unknown;
  return messages[Math.floor(Math.random() * messages.length)] ?? DEATH_MESSAGES.unknown[0];
};
