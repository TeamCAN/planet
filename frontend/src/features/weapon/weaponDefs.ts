import { THROWABLE_DEFS } from "@/features/weapon/throwableDefs";
import { INFINITE_RESERVE_AMMO } from "@/features/weapon/weaponAmmo";

export type WeaponId = "RIFLE" | "PISTOL" | "GRENADE";
export type FirearmWeaponId = "RIFLE" | "PISTOL";
export type ThrowableWeaponId = "GRENADE";

export const WEAPON_ORDER = ["RIFLE", "PISTOL", "GRENADE"] as const satisfies readonly WeaponId[];

export interface WeaponAmmo {
  magazineAmmo: number;
  reserveAmmo: number;
}

export interface WeaponDefinitionBase {
  id: WeaponId;
  label: string;
  slotType: "firearm" | "throwable";
}

export interface FirearmWeaponDefinition extends WeaponDefinitionBase {
  slotType: "firearm";
  fireMode: "auto" | "single";
  fireRate: number;
  magazineSize: number;
  reloadTime: number;
  range: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilRecovery: number;
  hipSpreadDeg: number;
  adsSpreadDeg: number;
  adsRecoilMultiplier: number;
}

export interface ThrowableWeaponDefinition extends WeaponDefinitionBase {
  slotType: "throwable";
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

export type WeaponDefinition = FirearmWeaponDefinition | ThrowableWeaponDefinition;

export interface WeaponRecoilSettings {
  recoilPitch: number;
  recoilYaw: number;
  recoilRecovery: number;
}

export const WEAPON_DEFS = {
  RIFLE: {
    id: "RIFLE",
    label: "Rifle",
    slotType: "firearm",
    fireMode: "auto",
    fireRate: 9,
    magazineSize: 24,
    reloadTime: 1450,
    range: 900,
    recoilPitch: 0.0104,
    recoilYaw: 0.0028,
    recoilRecovery: 13,
    hipSpreadDeg: 1.8,
    adsSpreadDeg: 0,
    adsRecoilMultiplier: 0.65,
  },
  PISTOL: {
    id: "PISTOL",
    label: "Pistol",
    slotType: "firearm",
    fireMode: "single",
    fireRate: 3,
    magazineSize: 12,
    reloadTime: 1100,
    range: 1200,
    recoilPitch: 0.0272,
    recoilYaw: 0.0044,
    recoilRecovery: 17,
    hipSpreadDeg: 1.2,
    adsSpreadDeg: 0,
    adsRecoilMultiplier: 0.75,
  },
  GRENADE: {
    id: "GRENADE",
    label: THROWABLE_DEFS.FRAG_GRENADE.label,
    slotType: "throwable",
    throwSpeed: THROWABLE_DEFS.FRAG_GRENADE.throwSpeed,
    throwUpAngle: THROWABLE_DEFS.FRAG_GRENADE.throwUpAngle,
    fuseTimeMs: THROWABLE_DEFS.FRAG_GRENADE.fuseTimeMs,
    cookMaxMs: THROWABLE_DEFS.FRAG_GRENADE.cookMaxMs,
    tapThresholdMs: THROWABLE_DEFS.FRAG_GRENADE.tapThresholdMs,
    explosionRadius: THROWABLE_DEFS.FRAG_GRENADE.explosionRadius,
    maxDamage: THROWABLE_DEFS.FRAG_GRENADE.maxDamage,
    minDamage: THROWABLE_DEFS.FRAG_GRENADE.minDamage,
    maxCarryCount: THROWABLE_DEFS.FRAG_GRENADE.maxCarryCount,
    radius: THROWABLE_DEFS.FRAG_GRENADE.radius,
  },
} satisfies Record<WeaponId, WeaponDefinition>;

let weaponRecoilSettings: Record<WeaponId, WeaponRecoilSettings> = {
  RIFLE: pickWeaponRecoilSettings(WEAPON_DEFS.RIFLE),
  PISTOL: pickWeaponRecoilSettings(WEAPON_DEFS.PISTOL),
  GRENADE: { recoilPitch: 0, recoilYaw: 0, recoilRecovery: 0 },
};

export function isFirearmWeaponDefinition(def: WeaponDefinition): def is FirearmWeaponDefinition {
  return def.slotType === "firearm";
}

export function isThrowableWeaponDefinition(def: WeaponDefinition): def is ThrowableWeaponDefinition {
  return def.slotType === "throwable";
}

export function isFirearmWeaponId(weaponId: WeaponId): weaponId is FirearmWeaponId {
  return WEAPON_DEFS[weaponId].slotType === "firearm";
}

export function getWeaponRecoilSettings(weaponId: WeaponId): WeaponRecoilSettings {
  // 종결 무기는 조정 패널의 권총 반동 대신 자기 정의의 반동을 쓴다.
  if (weaponId === "PISTOL" && getSecondaryWeaponId() !== "PISTOL") return getSecondaryWeaponDef();
  return weaponRecoilSettings[weaponId];
}

export function setWeaponRecoilSettings(weaponId: WeaponId, settings: WeaponRecoilSettings) {
  weaponRecoilSettings = {
    ...weaponRecoilSettings,
    [weaponId]: settings,
  };
}

export function updateWeaponRecoilSettings(weaponId: WeaponId, settings: Partial<WeaponRecoilSettings>) {
  weaponRecoilSettings = {
    ...weaponRecoilSettings,
    [weaponId]: {
      ...weaponRecoilSettings[weaponId],
      ...settings,
    },
  };
}

function pickWeaponRecoilSettings(def: FirearmWeaponDefinition): WeaponRecoilSettings {
  return {
    recoilPitch: def.recoilPitch,
    recoilYaw: def.recoilYaw,
    recoilRecovery: def.recoilRecovery,
  };
}

export function createInitialAmmoByWeaponId(): Record<WeaponId, WeaponAmmo> {
  return {
    RIFLE: { magazineAmmo: WEAPON_DEFS.RIFLE.magazineSize, reserveAmmo: INFINITE_RESERVE_AMMO },
    PISTOL: { magazineAmmo: WEAPON_DEFS.PISTOL.magazineSize, reserveAmmo: INFINITE_RESERVE_AMMO },
    GRENADE: { magazineAmmo: 0, reserveAmmo: 0 },
  };
}

// 종결 증강이 보조무기 슬롯을 차지하는 무기. 네트워크와 이펙트에서는 계속 "PISTOL"로 다뤄지고
// 성능과 모델만 바뀐다. 수치는 서버 PlayerProgression.Secondary와 맞춘다.
export type SecondaryWeaponId = "PISTOL" | "LASER" | "GATLING" | "RPG" | "SNIPER" | "KATANA";

export interface SecondaryWeaponDefinition extends FirearmWeaponDefinition {
  // 0보다 크면 탄약 없이 이 거리만큼 돌진하며 베는 근접 무기
  dashDistance: number;
  // 원격 발사를 받은 쪽이 미리 적용하는 플레이어 대상 피해
  playerDamage: number;
  // energy: 탄창이 쏘지 않는 동안 저절로 차는 에너지. heat: 연사하면 과열되어 잠시 못 쏜다.
  gauge: "none" | "energy" | "heat";
  // 조준 시 시야각. 없으면 기본 조준 시야각을 쓴다.
  aimFov?: number;
  // 끊기지 않는 광선 무기. 초당 수십 번 판정하므로 발사음과 타격 시 화면 흔들림을 내지 않는다.
  beam?: boolean;
}

const SECONDARY_BASE = { id: "PISTOL", slotType: "firearm", dashDistance: 0, gauge: "none" } as const;

// 조준경 무기로 조준하면 보이는 적 약점. 몸 크기 단위이며 서버 DedicatedRoomRuntime.WEAK_POINT_*와 맞춘다.
export const ENEMY_WEAK_POINT = { height: 0.1, radius: 0.3 } as const;

export const SECONDARY_WEAPON_DEFS: Record<SecondaryWeaponId, SecondaryWeaponDefinition> = {
  PISTOL: { ...WEAPON_DEFS.PISTOL, dashDistance: 0, playerDamage: 35, gauge: "none" },
  LASER: {
    ...SECONDARY_BASE, label: "Laser", fireMode: "auto", fireRate: 20, magazineSize: 100, reloadTime: 0, range: 900,
    recoilPitch: 0, recoilYaw: 0, recoilRecovery: 13, hipSpreadDeg: 0, adsSpreadDeg: 0, adsRecoilMultiplier: 1, playerDamage: 6,
    gauge: "energy", beam: true,
  },
  GATLING: {
    ...SECONDARY_BASE, label: "Gatling", fireMode: "auto", fireRate: 18, magazineSize: 150, reloadTime: 3000, range: 900,
    recoilPitch: 0.0036, recoilYaw: 0.0016, recoilRecovery: 13, hipSpreadDeg: 3, adsSpreadDeg: 1.5, adsRecoilMultiplier: 0.7, playerDamage: 7,
    gauge: "heat",
  },
  RPG: {
    ...SECONDARY_BASE, label: "RPG-7", fireMode: "single", fireRate: 0.9, magazineSize: 1, reloadTime: 2000, range: 600,
    recoilPitch: 0.04, recoilYaw: 0.004, recoilRecovery: 9, hipSpreadDeg: 1, adsSpreadDeg: 0, adsRecoilMultiplier: 0.8, playerDamage: 60,
  },
  SNIPER: {
    ...SECONDARY_BASE, label: "Sniper", fireMode: "single", fireRate: 1.1, magazineSize: 5, reloadTime: 2200, range: 1500,
    recoilPitch: 0.056, recoilYaw: 0.004, recoilRecovery: 10, hipSpreadDeg: 4, adsSpreadDeg: 0, adsRecoilMultiplier: 0.6, playerDamage: 80,
    aimFov: 18,
  },
  KATANA: {
    ...SECONDARY_BASE, label: "Katana", fireMode: "single", fireRate: 1, magazineSize: 1, reloadTime: 0, range: 15.4,
    recoilPitch: 0, recoilYaw: 0, recoilRecovery: 13, hipSpreadDeg: 0, adsSpreadDeg: 0, adsRecoilMultiplier: 1,
    dashDistance: 15.4, playerDamage: 70,
  },
};

let secondaryWeaponId: SecondaryWeaponId = "PISTOL";

export function getSecondaryWeaponId(): SecondaryWeaponId {
  return secondaryWeaponId;
}

export function setSecondaryWeaponId(next: SecondaryWeaponId) {
  secondaryWeaponId = SECONDARY_WEAPON_DEFS[next] ? next : "PISTOL";
}

export function getSecondaryWeaponDef(): SecondaryWeaponDefinition {
  return SECONDARY_WEAPON_DEFS[secondaryWeaponId];
}

// 현재 들고 있는 무기의 실제 정의. 보조무기 슬롯은 종결 증강에 따라 달라진다.
export function getWeaponDef(weaponId: WeaponId): WeaponDefinition {
  return weaponId === "PISTOL" ? getSecondaryWeaponDef() : WEAPON_DEFS[weaponId];
}
