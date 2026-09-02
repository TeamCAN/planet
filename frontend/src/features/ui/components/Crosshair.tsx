import { usePlayerDeathStore } from "@/features/player/death";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import "@/features/ui/styles/weapon-hud.css";

export function Crosshair() {
  const isAiming = useWeaponHudStore(state => state.isAiming);
  const isReloading = useWeaponHudStore(state => state.isReloading);
  const emptyClickUntil = useWeaponHudStore(state => state.emptyClickUntil);
  const deathStatus = usePlayerDeathStore(state => state.status);
  const shouldHide = !isAiming || isReloading || performance.now() < emptyClickUntil || deathStatus === "dead";

  if (shouldHide) return null;

  return <div className="crosshair" aria-hidden="true" />;
}
