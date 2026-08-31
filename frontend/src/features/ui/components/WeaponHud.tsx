import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import { useThrowableHudStore } from "@/features/weapon/stores/useThrowableHudStore";
import "@/features/ui/styles/weapon-hud.css";

export function WeaponHud() {
  const snapshot = useWeaponHudStore();
  const throwable = useThrowableHudStore();
  const reserveText = Number.isFinite(snapshot.reserveAmmo) ? String(snapshot.reserveAmmo) : "INF";
  const isEmptyWarning = performance.now() < snapshot.emptyClickUntil;
  const cookedMs = throwable.isCooking ? performance.now() - throwable.cookStartedAt : 0;
  const cookProgress = Math.min(cookedMs / throwable.cookMaxMs, 1);

  return (
    <section className={`weapon-hud${isEmptyWarning ? " weapon-hud--empty" : ""}`} aria-label="Weapon status">
      <div className="weapon-hud__row">
        <span className="weapon-hud__name">{snapshot.label}</span>
        <span className="weapon-hud__mode">{snapshot.isAiming ? "ADS" : snapshot.triggerHeld ? "READY" : snapshot.weaponId}</span>
      </div>
      <div className="weapon-hud__ammo">
        {snapshot.magazineAmmo} / {reserveText}
      </div>
      <div className="weapon-hud__bar" aria-hidden="true">
        <span style={{ transform: `scaleX(${snapshot.isReloading ? snapshot.reloadProgress : 1})` }} />
      </div>
      {snapshot.isReloading && <div className="weapon-hud__status">Reloading</div>}
      {isEmptyWarning && <div className="weapon-hud__status">Empty</div>}
      <div className="weapon-hud__throwable">
        <div className="weapon-hud__row">
          <span className="weapon-hud__name">G {throwable.label}</span>
          <span className="weapon-hud__mode">{throwable.carryCount} / {throwable.maxCarryCount}</span>
        </div>
        <div className="weapon-hud__bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${throwable.isCooking ? cookProgress : 1})` }} />
        </div>
        {throwable.isCooking && <div className="weapon-hud__status">Cooking</div>}
      </div>
    </section>
  );
}
