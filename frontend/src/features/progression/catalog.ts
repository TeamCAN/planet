import type { PathUpgradeId, ProgressionSnapshot, UpgradeId } from './types';
import type { SecondaryWeaponId } from '@/features/weapon/weaponDefs';

// 무기별 갈래 강화 두 갈래. 서버 Secondary.paths()와 순서까지 맞춘다.
export const WEAPON_PATHS: Partial<Record<SecondaryWeaponId, readonly [PathUpgradeId, PathUpgradeId]>> = {
  LASER: ['MASTER_LASER_OVERLOAD', 'MASTER_LASER_FOCUS'],
  GATLING: ['MASTER_GATLING_INCENDIARY', 'MASTER_GATLING_FRENZY'],
  RPG: ['MASTER_RPG_INFERNO', 'MASTER_RPG_JUMP'],
  SNIPER: ['MASTER_SNIPER_RELOAD', 'MASTER_SNIPER_PIERCE'],
  KATANA: ['MASTER_KATANA_GAMBLER', 'MASTER_KATANA_WAVE'],
};

// 지금 든 종결 무기의 갈래일 때만 랭크를 센다(서버 PlayerProgression.path와 같은 규칙).
export function pathRank(snapshot: ProgressionSnapshot, id: PathUpgradeId) {
  return WEAPON_PATHS[snapshot.stats.secondaryWeapon]?.includes(id) ? snapshot.upgradeRanks[id] ?? 0 : 0;
}

// 클라이언트가 직접 쓰는 갈래 수치. 피해 계산은 서버가 하고, 여기는 화면과 이동에 쓰는 값만 둔다.
export const PATH_TUNING = {
  laserStreakGapMs: 300,
  laserOverloadRampMs: 2000,
  // 과열 만충일 때 광선 굵기 배율 증가분(랭크당)
  laserOverloadWidthPerRank: 0.5,
  laserFocusConeDeg: (rank: number) => rank === 0 ? 0 : 4 + 2 * rank,
  frenzyDurationMs: (rank: number) => 2000 + 1000 * rank,
  frenzySpeedBonus: (rank: number) => 0.2 + 0.1 * rank,
  rocketJumpVelocity: (rank: number) => 24 + 2 * rank,
  rocketJumpDoubleTapMs: 300,
} as const;

interface UpgradePresentation { name: string; category: string; maxRank?: number; describe: (rank: number) => string }
export const DEFAULT_MAX_RANK = 5;
const CAPSTONE = '종결 무기';
export const upgrades: Record<UpgradeId, UpgradePresentation> = {
  RIFLE_POWER: { name: '소총 강화', category: '총기', describe: r => `소총의 적 대상 피해 ${Number((25 * (1 + .15 * r)).toFixed(2))}` },
  // 종결 무기를 얻으면 같은 랭크가 종결 무기 피해에 랭크당 10%로 이어진다(PlayerProgression.secondaryPowerFactor).
  PISTOL_POWER: { name: '보조무기 강화', category: '총기', describe: r => `권총 피해 ${45 * (1 + .2 * r)} · 종결 무기를 얻으면 종결 무기 피해 +${r * 10}%` },
  REGENERATION: { name: '재생', category: '패시브', describe: r => `생존 중 초당 체력 ${r} 회복` },
  VITALITY: { name: '생명력', category: '패시브', describe: r => `최대 체력 ${100 + 40 * r} · 선택 시 체력 40 회복` },
  ARMOR: { name: '방어', category: '패시브', describe: r => `적에게 받는 피해 ${r} 감소(최소 1) · 플레이어에게 받는 피해 ${r * 6}% 감소` },
  MAGNET: { name: '자석', category: '패시브', describe: r => `경험치 획득 반경 ${(3.5 * (1 + .2 * r)).toFixed(1)}m` },
  ARC_BOLT: { name: '전격탄', category: '자동 무기', describe: r => `가까운 적 ${1 + Math.floor((r - 1) / 2)}명에게 피해 ${20 + 10 * (r - 1)} · ${(1.8 - .15 * (r - 1)).toFixed(2)}초마다 · 사거리 ${18 + 2 * (r - 1)}m` },
  PULSE: { name: '충격 파동', category: '자동 스킬', describe: r => `반경 ${5 + .75 * (r - 1)}m 내 적에게 피해 ${15 + 10 * (r - 1)} · ${4 - .25 * (r - 1)}초마다` },
  RAPID_FIRE: { name: '연사 강화', category: '총기', describe: r => `총기 발사 속도 +${r * 10}%` },
  EXTENDED_MAGAZINE: { name: '확장 탄창', category: '총기', describe: r => `종결 총기 포함 기본 장탄수·레이저 에너지 용량 +${r * 20}% (올림, 최소 +${r}발) · 재장전·충전 시 적용` },
  QUICK_RELOAD: { name: '빠른 장전', category: '총기', describe: r => `재장전 시간 ${r * 8}% 단축 · 레이저 충전과 카타나 재사용에도 적용` },
  SHIELD: { name: '보호막', category: '액티브 · Q', describe: r => `Q로 나를 따라다니는 보호막 생성 · 피해 ${60 + 30 * r}까지 흡수 · 최대 5초 · 재사용 ${20 - r}초` },
  KILL_HEAL: { name: '포식', category: '패시브', describe: r => `적을 처치할 때마다 체력 ${2 + 2 * r} 회복 · 엘리트는 3배` },
  KILL_RUSH: { name: '질주 본능', category: '패시브', describe: r => `처치마다 이동 속도 +4% 중첩(최대 ${2 + 2 * r}중첩, +${(2 + 2 * r) * 4}%) · 3초간 처치가 없으면 사라짐` },
  // 수류탄 갈래: 넷 중 하나만 고를 수 있고 기본 폭발은 그대로 남는다. 수치는 PlayerProgression과 맞춘다.
  GRENADE_FIRE: { name: '화염탄', category: '수류탄 갈래', maxRank: 3, describe: r => `폭발 자리에 ${3 + r}초간 불 장판 · 초당 ${30 + 15 * r} 피해` },
  GRENADE_FLASH: { name: '섬광탄', category: '수류탄 갈래', maxRank: 3, describe: r => `범위 안의 적 ${1 + .5 * r}초 기절 · 폭발을 정면으로 본 플레이어는 같은 시간 시야가 하얗게 막힘` },
  GRENADE_FROST: { name: '빙결탄', category: '수류탄 갈래', maxRank: 3, describe: r => `범위 안의 적과 플레이어 3초간 ${30 + 10 * r}% 둔화` },
  GRENADE_BLAST: { name: '폭발탄', category: '수류탄 갈래', maxRank: 3, describe: r => `넉백이 크게 늘고 맞은 대상을 공중으로 띄움(던진 사람 포함) · 도약 속도 ${18 + 4 * r}` },
  SWIFT: { name: '신속', category: '패시브', describe: r => `이동 속도 +${r * 8}%` },
  SHRINK: { name: '작아지기', category: '패시브', describe: r => `몸 크기와 피격 범위 ${r * 8}% 감소` },
  BLINK: { name: '점멸', category: '액티브 · Shift 연타', describe: r => `Shift 두 번 연타로 ${5 + r}m 순간 이동 · 재사용 ${6.5 - .5 * r}초` },
  GRENADE_POWER: { name: '수류탄 강화', category: '총기', describe: r => `수류탄의 적 대상 피해 ${250 * (1 + .25 * r)} · 폭발 반경 ${(7 * (1 + .1 * r)).toFixed(1)}m · 최대 ${2 + Math.floor(r / 2)}개 보유` },
  RECOIL_CONTROL: { name: '반동 제어', category: '총기', maxRank: 3, describe: r => `모든 총기의 반동 ${r * 15}% 감소` },
  // 무기 전용 강화. 수치는 PlayerProgression.secondaryStats와 맞춘다.
  MASTER_LASER: { name: '레이저 증폭', category: '레이저건 전용', maxRank: 3, describe: r => `레이저 피해 +${r * 10}% · 에너지 충전 속도 +${r * 25}%` },
  MASTER_GATLING: { name: '개틀링 개조', category: '개틀링건 전용', maxRank: 3, describe: r => `개틀링 피해 +${r * 10}% · 반동 ${r * 15}% 감소` },
  MASTER_RPG: { name: '탄두 개량', category: 'RPG-7 전용', maxRank: 3, describe: r => `폭발 반경 ${(9 * (1 + .1 * r)).toFixed(1)}m · 피해 +${r * 5}%` },
  MASTER_SNIPER: { name: '정밀 사격', category: '저격소총 전용', maxRank: 3, describe: r => `저격 피해 +${r * 10}% · 약점 크기 +${r * 20}% · 방어구 관통 ${Math.round(r / 3 * 100)}%` },
  MASTER_KATANA: { name: '검술 수련', category: '카타나 전용', maxRank: 3, describe: r => `질풍참 피해 +${r * 15}% · 거리 ${(15.4 * (1 + .08 * r)).toFixed(1)}m${r >= 3 ? ' · 돌진 후 0.2초 무적' : ''}` },
  // 갈래 강화: 무기마다 둘 중 하나만 고를 수 있다. 수치는 PlayerProgression의 갈래 계수와 맞춘다.
  MASTER_LASER_OVERLOAD: { name: '과열', category: '레이저건 갈래', maxRank: 3, describe: r => `계속 쏘면 2초에 걸쳐 광선이 굵어지고 피해 최대 +${r * 25}%` },
  MASTER_LASER_FOCUS: { name: '집중', category: '레이저건 갈래', maxRank: 3, describe: r => `조준점 ${4 + 2 * r}도 안의 적에게 광선이 저절로 따라붙음 · 피해 +${r * 5}%` },
  MASTER_GATLING_INCENDIARY: { name: '소이탄', category: '개틀링건 갈래', maxRank: 3, describe: r => `명중 피해 +${r * 8}% · 맞은 적은 3초간 초당 ${3 + 3 * r} 화상` },
  MASTER_GATLING_FRENZY: { name: '광폭', category: '개틀링건 갈래', maxRank: 3, describe: r => `과열되면 ${2 + r}초간 이동 속도 +${PATH_TUNING.frenzySpeedBonus(r) * 100}% · 주변 5m 적에게 초당 ${150 + 75 * r} 피해` },
  MASTER_RPG_INFERNO: { name: '열정', category: 'RPG-7 갈래', maxRank: 3, describe: r => `폭발 자리에 ${3 + r}초간 불 장판 · 초당 ${40 + 20 * r} 피해` },
  MASTER_RPG_JUMP: { name: '로켓 점프', category: 'RPG-7 갈래 · Space 연타', maxRank: 3, describe: r => `Space 두 번 연타로 발밑을 터뜨려 높이 도약 · 주변 적에게 최대 ${120 + 60 * r} 피해(자해 없음) · 재사용 ${(8 - 1.5 * r).toFixed(1)}초` },
  MASTER_SNIPER_RELOAD: { name: '신속 장전', category: '저격소총 갈래', maxRank: 3, describe: r => `약점으로 처치하면 즉시 재장전 · 몬스터 약점 ${3 + .25 * r}배 · 플레이어 머리 ${2 + .25 * r}배` },
  MASTER_SNIPER_PIERCE: { name: '관통', category: '저격소총 갈래', maxRank: 3, describe: r => `탄이 첫 적을 뚫고 뒤의 적 ${r}명까지 ${60 + 10 * r}% 피해` },
  MASTER_KATANA_GAMBLER: { name: '도박꾼', category: '카타나 갈래', maxRank: 3, describe: r => `${15 + 10 * r}% 확률로 치명타 · 치명타는 베기와 출혈 피해 2배` },
  MASTER_KATANA_WAVE: { name: '무공', category: '카타나 갈래', maxRank: 3, describe: r => `질풍참이 끝난 자리에서 반경 ${6 + r}m 검기 · 피해 ${100 + 50 * r}` },
  // 아래 수치는 PlayerProgression.Secondary와 맞춘다.
  ULT_LASER: { name: '레이저건', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 광선 초당 20회 피해 21.8 · 탄약 대신 저절로 차는 에너지' },
  ULT_GATLING: { name: '개틀링건', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 초당 18발 피해 36 · 탄창 150 · 연사하면 과열' },
  ULT_RPG: { name: 'RPG-7', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 착탄 2m 안 직격 230 + 반경 9m 폭발 최대 230' },
  ULT_SNIPER: { name: '저격소총', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 한 발 피해 450 · 고배율 조준경 · 몬스터 약점 3배 · 플레이어 머리 2배' },
  ULT_KATANA: { name: '카타나', category: CAPSTONE, maxRank: 1, describe: () => '보조무기 교체 · 15.4m 질풍참, 경로의 적 전부에게 피해 320 · 베인 대상은 4초간 초당 15 출혈' },
  HEAL: { name: '응급 회복', category: '반복 보상', describe: () => '체력 25 회복 · 최대 체력에서는 회복량 0' },
};
