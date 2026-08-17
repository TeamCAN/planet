import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import "@/features/ui/styles/weapon-hud.css";

export function Crosshair() {
  const isAiming = useWeaponHudStore(state => state.isAiming);
  return <div className={`crosshair${isAiming ? " crosshair--ads" : ""}`} aria-hidden="true" />;
}
