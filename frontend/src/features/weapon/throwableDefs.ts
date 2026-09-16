export type ThrowableId = "FRAG_GRENADE";

export interface ThrowableDefinition {
  id: ThrowableId;
  label: string;
  throwSpeed: number;
  throwUpAngle: number;
  fuseTimeMs: number;
  cookMaxMs: number;
  tapThresholdMs: number;
  explosionRadius: number;
  maxDamage: number;
  minDamage: number;
  maxCarryCount: number;
  radius: number;
}

export const THROWABLE_DEFS: Record<ThrowableId, ThrowableDefinition> = {
  FRAG_GRENADE: {
    id: "FRAG_GRENADE",
    label: "Frag",
    throwSpeed: 32,
    throwUpAngle: Math.PI / 10,
    fuseTimeMs: 3200,
    cookMaxMs: 2800,
    tapThresholdMs: 180,
    explosionRadius: 7,
    maxDamage: 75,
    minDamage: 15,
    maxCarryCount: 2,
    radius: 0.22,
  },
};
