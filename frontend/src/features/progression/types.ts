export type UpgradeId = 'RIFLE_POWER' | 'PISTOL_POWER' | 'REGENERATION' | 'VITALITY' | 'ARMOR' | 'MAGNET'
  | 'ARC_BOLT' | 'PULSE' | 'RAPID_FIRE' | 'QUICK_RELOAD' | 'SHIELD' | 'HEAL';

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
  };
  shieldCooldownMs: number;
  shieldRemainingMs: number;
}
export interface ProgressionResult { state: ProgressionSnapshot; result: string }
export interface ProgressionSelectRequest { offerId: string; upgradeId: UpgradeId; expectedRevision: number }
export interface SkillCast {
  id: string;
  playerId: string;
  skillId: 'ARC_BOLT' | 'PULSE' | 'SHIELD';
  origin: { x: number; y: number; z: number };
  targets: { x: number; y: number; z: number }[];
  radius: number;
}
