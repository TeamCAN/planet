import type { UpgradeId } from './types';

interface UpgradePresentation { name: string; category: string; describe: (rank: number) => string }
export const upgrades: Record<UpgradeId, UpgradePresentation> = {
  RIFLE_POWER: { name: '소총 강화', category: '총기', describe: r => `소총의 적 대상 피해 ${Number((25 * (1 + .15 * r)).toFixed(2))}` },
  PISTOL_POWER: { name: '권총 강화', category: '총기', describe: r => `권총의 적 대상 피해 ${45 * (1 + .2 * r)}` },
  REGENERATION: { name: '재생', category: '패시브', describe: r => `생존 중 초당 체력 ${r} 회복` },
  VITALITY: { name: '생명력', category: '패시브', describe: r => `최대 체력 ${100 + 20 * r} · 선택 시 체력 20 회복` },
  ARMOR: { name: '방어', category: '패시브', describe: r => `적 접촉 피해 ${r} 감소 · 최소 피해 1` },
  MAGNET: { name: '자석', category: '패시브', describe: r => `경험치 획득 반경 ${(3.5 * (1 + .2 * r)).toFixed(1)}m` },
  ARC_BOLT: { name: '전격탄', category: '자동 무기', describe: r => `가까운 적 ${1 + Math.floor((r - 1) / 2)}명에게 피해 ${20 + 10 * (r - 1)} · ${(1.8 - .15 * (r - 1)).toFixed(2)}초마다 · 사거리 ${18 + 2 * (r - 1)}m` },
  PULSE: { name: '충격 파동', category: '자동 스킬', describe: r => `반경 ${5 + .75 * (r - 1)}m 내 적에게 피해 ${15 + 10 * (r - 1)} · ${4 - .25 * (r - 1)}초마다` },
  RAPID_FIRE: { name: '연사 강화', category: '총기', describe: r => `총기 발사 속도 +${r * 10}%` },
  QUICK_RELOAD: { name: '빠른 장전', category: '총기', describe: r => `재장전 시간 ${r * 8}% 단축` },
  SHIELD: { name: '보호막', category: '액티브 · Q', describe: r => `Q로 ${2 + .5 * r}초간 전투 피해 차단 · 재사용 20초` },
  HEAL: { name: '응급 회복', category: '반복 보상', describe: () => '체력 25 회복 · 최대 체력에서는 회복량 0' },
};
