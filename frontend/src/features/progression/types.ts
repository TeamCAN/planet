import type { SecondaryWeaponId } from '@/features/weapon/weaponDefs';

export type CapstoneUpgradeId = 'ULT_LASER' | 'ULT_GATLING' | 'ULT_RPG' | 'ULT_SNIPER' | 'ULT_KATANA';
// 해당 종결 무기를 든 뒤에만 나오는 무기 전용 강화
export type MasteryUpgradeId = 'MASTER_LASER' | 'MASTER_GATLING' | 'MASTER_RPG' | 'MASTER_KATANA' | 'MASTER_SNIPER';
export type UpgradeId = 'RIFLE_POWER' | 'PISTOL_POWER' | 'REGENERATION' | 'VITALITY' | 'ARMOR' | 'MAGNET'
  | 'ARC_BOLT' | 'PULSE' | 'RAPID_FIRE' | 'QUICK_RELOAD' | 'SHIELD' | 'SWIFT' | 'SHRINK' | 'BLINK' | 'GRENADE_POWER' | 'RECOIL_CONTROL'
  | MasteryUpgradeId
  | CapstoneUpgradeId | 'HEAL';

export interface ProgressionSnapshot {
  level: number;
  experience: number;
  experienceToNext: number;
  pendingChoices: number;
  upgradeRanks: Partial<Record<UpgradeId, number>>;
  offer: { offerId: string; options: UpgradeId[] } | null;
  revision: number;
  stats: {
    maxHealth: number; regeneration: number; armor: number; pickupRadius: number;
    rifleDamage: number; pistolDamage: number; fireRateMultiplier: number; reloadMultiplier: number;
    moveSpeedMultiplier: number; bodyScale: number; blinkDistance: number; blinkCooldownMs: number;
    secondaryWeapon: SecondaryWeaponId;
    // 수류탄: 적 대상 최대 피해, 폭발 반경, 최대 보유 수, 서버가 센 현재 보유 수
    grenadeDamage: number; grenadeRadius: number; maxGrenades: number; grenades: number;
    // 반동 배율, 레이저 에너지 충전 배율, 근접 무기의 돌진 거리(근접 무기가 아니면 0)
    recoilMultiplier: number; energyRegenMultiplier: number; dashDistance: number;
    // 조준경에 보이는 적 약점의 크기 배율
    weakPointScale: number;
    // 다른 플레이어에게 맞았을 때 실제로 받는 피해 비율(방어 증강 반영)
    pvpDamageTaken: number;
  };
  shieldCooldownMs: number;
  shieldRemainingMs: number;
}
export interface ProgressionResult { state: ProgressionSnapshot; result: string }
export interface ProgressionSelectRequest { offerId: string; upgradeId: UpgradeId; expectedRevision: number }
// 개발 모드 전용: 증강 랭크를 직접 정하거나 경험치를 준다.
export type ProgressionDebugGrant = { ranks: Partial<Record<UpgradeId, number>> } | { experience: number };
export interface SkillCast {
  id: string;
  playerId: string;
  skillId: 'ARC_BOLT' | 'PULSE' | 'SHIELD' | 'ROCKET' | 'SLASH';
  origin: { x: number; y: number; z: number };
  targets: { x: number; y: number; z: number }[];
  radius: number;
}
