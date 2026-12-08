import { useEffect, useRef } from "react";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import { isInfiniteReserveAmmo } from "@/features/weapon/weaponAmmo";
import "@/features/ui/styles/weapon-hud.css";

export function WeaponHud() {
  const snapshot = useWeaponHudStore();
  const root = useRef<HTMLElement>(null);
  const emptyWarning = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const expiresIn = snapshot.emptyClickUntil - performance.now();
    const update = (visible: boolean) => {
      root.current?.classList.toggle('weapon-hud--empty', visible);
      if (emptyWarning.current) emptyWarning.current.hidden = !visible;
    };
    update(expiresIn > 0);
    if (expiresIn <= 0) return;
    const timer = window.setTimeout(() => update(false), expiresIn);
    return () => window.clearTimeout(timer);
  }, [snapshot.emptyClickUntil]);
  const { gauge } = snapshot;
  // 에너지 무기는 탄 수 대신 남은 에너지를 보여준다.
  const ammoText = gauge?.kind === "energy"
    ? `${Math.floor(gauge.value * 100)}%`
    : gauge?.kind === "cooldown"
      ? (gauge.remainingMs ? `${(gauge.remainingMs / 1000).toFixed(1)}s` : "READY")
    : snapshot.ammo.kind === "firearm"
      ? `${snapshot.ammo.magazineAmmo} / ${isInfiniteReserveAmmo(snapshot.ammo.reserveAmmo) ? "INF" : String(snapshot.ammo.reserveAmmo)}`
      : `${snapshot.ammo.carryCount} / ${snapshot.ammo.maxCarryCount}`;
  // 재장전 중에는 재장전 진행도를, 아니면 보조무기 게이지(에너지 잔량·과열도)를 막대에 그린다.
  const showGauge = gauge !== null && !snapshot.isReloading;
  const barValue = snapshot.isReloading ? snapshot.reloadProgress : gauge ? gauge.value : 1;
  const barClass = showGauge ? ` weapon-hud__bar--${gauge.locked && gauge.kind === "heat" ? "locked" : gauge.kind}` : "";

  return (
    <section ref={root} className="weapon-hud" aria-label="Weapon status">
      <div className="weapon-hud__row">
        <span className="weapon-hud__name">{snapshot.label}</span>
        <span className="weapon-hud__mode">{snapshot.isAiming ? "ADS" : snapshot.triggerHeld ? "READY" : snapshot.weaponId}</span>
      </div>
      <div className="weapon-hud__ammo">
        {ammoText}
      </div>
      <div className={`weapon-hud__bar${barClass}`} aria-hidden="true">
        <span style={{ transform: `scaleX(${barValue})` }} />
      </div>
      {snapshot.isReloading && <div className="weapon-hud__status">Reloading</div>}
      {showGauge && gauge.kind === "heat" && <div className="weapon-hud__status">{gauge.locked ? "Overheated" : "Heat"}</div>}
      {showGauge && gauge.kind === "energy" && <div className="weapon-hud__status">Energy</div>}
      {showGauge && gauge.kind === "cooldown" && <div className="weapon-hud__status">{gauge.locked ? "Cooldown" : "Ready"}</div>}
      <div ref={emptyWarning} className="weapon-hud__status" hidden>Empty</div>
    </section>
  );
}
