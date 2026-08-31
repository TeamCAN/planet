import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import "@/features/ui/styles/weapon-hud.css";

export function WeaponHud() {
  const snapshot = useWeaponHudStore();
  const isEmptyWarning = performance.now() < snapshot.emptyClickUntil;
  const ammoText = snapshot.ammo.kind === "firearm"
    ? `${snapshot.ammo.magazineAmmo} / ${Number.isFinite(snapshot.ammo.reserveAmmo) ? String(snapshot.ammo.reserveAmmo) : "INF"}`
    : `${snapshot.ammo.carryCount} / ${snapshot.ammo.maxCarryCount}`;

  return (
    <section className={`weapon-hud${isEmptyWarning ? " weapon-hud--empty" : ""}`} aria-label="Weapon status">
      <div className="weapon-hud__row">
        <span className="weapon-hud__name">{snapshot.label}</span>
        <span className="weapon-hud__mode">{snapshot.isAiming ? "ADS" : snapshot.triggerHeld ? "READY" : snapshot.weaponId}</span>
      </div>
      <div className="weapon-hud__ammo">
        {ammoText}
      </div>
      <div className="weapon-hud__bar" aria-hidden="true">
        <span style={{ transform: `scaleX(${snapshot.isReloading ? snapshot.reloadProgress : 1})` }} />
      </div>
      {snapshot.isReloading && <div className="weapon-hud__status">Reloading</div>}
      {isEmptyWarning && <div className="weapon-hud__status">Empty</div>}
    </section>
  );
}
