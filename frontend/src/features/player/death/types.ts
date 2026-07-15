export const DEATH_CAUSES = [
  'fall',
  'combat',
  'environment',
  'unknown',
] as const;

export type DeathCause = (typeof DEATH_CAUSES)[number];

export type DeathStatus = 'alive' | 'dead';

export interface TriggerDeathOptions {
  autoRespawn?: boolean;
}

export type RespawnPlayerHandler = () => boolean;
