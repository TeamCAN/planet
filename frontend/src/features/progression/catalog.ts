import type { UpgradeId } from './types';

interface UpgradePresentation { name: string; category: string; maxRank?: number; describe: (rank: number) => string }
export const DEFAULT_MAX_RANK = 5;
const CAPSTONE = '종결 무기';
export const upgrades: Record<UpgradeId, UpgradePresentation> = {
  RIFLE_POWER: { name: '소총 강화', category: '총기', describe: r => `소총의 적 대상 피해 ${Number((25 * (1 + .15 * r)).toFixed(2))}` },
  PISTOL_POWER: { name: '권총 강화', category: '총기', describe: r => `권총의 적 대상 피해 ${45 * (1 + .2 * r)}` },
  REGENERATION: { name: '재생', category: '패시브', describe: r => `생존 중 초당 체력 ${r} 회복` },
  VITALITY: { name: '생명력', category: '패시브', describe: r => `최대 체력 ${100 + 40 * r} · 선택 시 체력 40 회복` },
  ARMOR: { name: '방어', category: '패시브', describe: r => `적에게 받는 피해 ${r} 감소(최소 1) · 플레이어에게 받는 피해 ${r * 6}% 감소` },
  MAGNET: { name: '자석', category: '패시브', describe: r => `경험치 획득 반경 ${(3.5 * (1 + .2 * r)).toFixed(1)}m` },
  ARC_BOLT: { name: '전격탄', category: '자동 무기', describe: r => `가까운 적 ${1 + Math.floor((r - 1) / 2)}명에게 피해 ${20 + 10 * (r - 1)} · ${(1.8 - .15 * (r - 1)).toFixed(2)}초마다 · 사거리 ${18 + 2 * (r - 1)}m` },
  PULSE: { name: '충격 파동', category: '자동 스킬', describe: r => `반경 ${5 + .75 * (r - 1)}m 내 적에게 피해 ${15 + 10 * (r - 1)} · ${4 - .25 * (r - 1)}초마다` },
  RAPID_FIRE: { name: '연사 강화', category: '총기', describe: r => `총기 발사 속도 +${r * 10}%` },
  QUICK_RELOAD: { name: '빠른 장전', category: '총기', describe: r => `재장전 시간 ${r * 8}% 단축 · 레이저 충전과 카타나 재사용에도 적용` },
  SHIELD: { name: '보호막', category: '액티브 · Q', describe: r => `Q로 ${2 + .5 * r}초간 전투 피해 차단 · 재사용 20초` },
  SWIFT: { name: '신속', category: '패시브', describe: r => `이동 속도 +${r * 8}%` },
  SHRINK: { name: '작아지기', category: '패시브', describe: r => `몸 크기와 피격 범위 ${r * 8}% 감소` },
  BLINK: { name: '점멸', category: '액티브 · Shift 연타', describe: r => `Shift 두 번 연타로 ${5 + r}m 순간 이동 · 재사용 ${6.5 - .5 * r}초` },
  GRENADE_POWER: { name: '수류탄 강화', category: '총기', describe: r => `수류탄의 적 대상 피해 ${250 * (1 + .25 * r)} · 폭발 반경 ${(7 * (1 + .1 * r)).toFixed(1)}m · 최대 ${2 + Math.floor(r / 2)}개 보유` },
  RECOIL_CONTROL: { name: '반동 제어', category: '총기', maxRank: 3, describe: r => `모든 총기의 반동 ${r * 15}% 감소` },
  // 무기 전용 강화. 수치는 PlayerProgression.secondaryStats와 맞춘다.
  MASTER_LASER: { name: '레이저 증폭', category: '레이저건 전용', maxRank: 3, describe: r => `레이저 피해 +${r * 10}% · 에너지 충전 속도 +${r * 25}%` },
  MASTER_GATLING: { name: '개틀링 개조', category: '개틀링건 전용', maxRank: 3, describe: r => `개틀링 피해 +${r * 10}% · 반동 ${r * 15}% 감소` },
  MASTER_RPG: { name: '탄두 개량', category: 'RPG-7 전용', maxRank: 3, describe: r => `폭발 반경 ${(9 * (1 + .1 * r)).toFixed(1)}m · 피해 +${r * 5}%` },
  MASTER_SNIPER: { name: '정밀 사격', category: '저격소총 전용', maxRank: 3, describe: r => `저격 피해 +${r * 10}% · 약점 크기 +${r * 20}%` },
  MASTER_KATANA: { name: '검술 수련', category: '카타나 전용', maxRank: 3, describe: r => `질풍참 피해 +${r * 15}% · 거리 ${(15.4 * (1 + .08 * r)).toFixed(1)}m${r >= 3 ? ' · 돌진 후 0.2초 무적' : ''}` },
  // 아래 수치는 PlayerProgression.Secondary와 맞춘다.
  ULT_LASER: { name: '레이저건', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 광선 초당 20회 피해 21.8 · 탄약 대신 저절로 차는 에너지' },
  ULT_GATLING: { name: '개틀링건', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 초당 18발 피해 36 · 탄창 150 · 연사하면 과열' },
  ULT_RPG: { name: 'RPG-7', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 직격 230 + 반경 9m 폭발 최대 230' },
  ULT_SNIPER: { name: '저격소총', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 한 발 피해 450 · 고배율 조준경 · 약점 명중 시 2배' },
  ULT_KATANA: { name: '카타나', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 15.4m 질풍참, 경로의 적 전부에게 피해 320 · 베인 대상은 4초간 초당 15 출혈' },
  HEAL: { name: '응급 회복', category: '반복 보상', describe: () => '체력 25 회복 · 최대 체력에서는 회복량 0' },
};
