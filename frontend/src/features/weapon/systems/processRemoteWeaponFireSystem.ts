import { pendingWeaponFires } from "@/features/network/networkEventQueue";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { SECONDARY_WEAPON_DEFS } from "@/features/weapon/weaponDefs";
import { playWeaponFireSound } from "@/features/weapon/weaponFireSound";

export function processRemoteWeaponFireSystem() {
  if (pendingWeaponFires.length === 0) return;

  const payloads = pendingWeaponFires.splice(0);
  const { addFire } = useWeaponFxStore.getState();

  payloads.forEach((payload) => {
    // 보조무기 슬롯은 종결 무기일 수 있다. 모르는 값이면 권총으로 본다.
    const secondary = SECONDARY_WEAPON_DEFS[payload.secondary ?? "PISTOL"] ?? SECONDARY_WEAPON_DEFS.PISTOL;
    const usesSecondary = payload.weaponId === "PISTOL";
    void playWeaponFireSound(payload.weaponId, payload.secondary, payload.muzzleOrigin ?? payload.origin);
    // 근접 돌진은 총알이 없다. 궤적도 피해도 만들지 않는다.
    if (usesSecondary && secondary.dashDistance > 0) return;

    addFire(payload, true);
    // Remote fire supplies audiovisual feedback. Server playerDamage events own health and death.
  });
}
