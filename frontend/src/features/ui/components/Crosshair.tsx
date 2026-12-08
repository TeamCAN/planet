import { registerCrosshairElement } from "@/features/weapon/crosshairScreenPoint";
import { useScreenAimStore } from "@/features/weapon/stores/useScreenAimStore";
import { useEffect, useState } from "react";
import { usePlayerDeathStore } from "@/features/player/death";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import "@/features/ui/styles/weapon-hud.css";

const HIT_MARKER_MS = 200;
const KILL_MARKER_MS = 400;

export function Crosshair() {
  const enemyId = useScreenAimStore(state => state.enemyId);
  const [now, setNow] = useState(0);
  const isAiming = useWeaponHudStore(state => state.isAiming);
  const isReloading = useWeaponHudStore(state => state.isReloading);
  const emptyClickUntil = useWeaponHudStore(state => state.emptyClickUntil);
  const deathStatus = usePlayerDeathStore(state => state.status);
  const lastHitMarkerAt = useWeaponFxStore(state => state.lastHitMarkerAt);
  const lastHitKilled = useWeaponFxStore(state => state.lastHitKilled);
  const hitMarkerMs = lastHitKilled ? KILL_MARKER_MS : HIT_MARKER_MS;
  const hitMarkerRemainingMs = hitMarkerMs - (now - lastHitMarkerAt);
  const hitMarkerActive = lastHitMarkerAt > 0 && hitMarkerRemainingMs > 0;
  const reticleHidden = !isAiming || isReloading || now < emptyClickUntil;

  useEffect(() => {
    if (lastHitMarkerAt <= 0 && emptyClickUntil <= 0) return;

    let frameId = 0;
    let timer = 0;
    const update = () => {
      const time = performance.now();
      setNow(time);
      const hitExpires = lastHitMarkerAt + hitMarkerMs;
      const nextExpiry = Math.min(hitExpires > time ? hitExpires : Infinity, emptyClickUntil > time ? emptyClickUntil : Infinity);
      if (Number.isFinite(nextExpiry)) timer = window.setTimeout(update, Math.max(1, nextExpiry - time));
    };
    frameId = window.requestAnimationFrame(update);
    return () => { window.cancelAnimationFrame(frameId); window.clearTimeout(timer); };
  }, [emptyClickUntil, hitMarkerMs, lastHitMarkerAt]);

  if (deathStatus === "dead" || (reticleHidden && !hitMarkerActive)) return null;

  return (
    <div
      ref={registerCrosshairElement}
      data-target-id={enemyId ?? undefined}
      className={`crosshair${reticleHidden ? " crosshair--marker-only" : ""}${enemyId ? " crosshair--target" : ""}`}
      aria-hidden="true"
    >
      {!reticleHidden && <span className="crosshair__dot" />}
      {hitMarkerActive && (
        // Keyed by hit time so every confirmed hit replays the pop.
        <span
          key={lastHitMarkerAt}
          className={`crosshair__hit${lastHitKilled ? " crosshair__hit--kill" : ""}`}
          style={{ animationDuration: `${hitMarkerMs}ms` }}
        />
      )}
    </div>
  );
}
