import { registerCrosshairElement } from "@/features/weapon/crosshairScreenPoint";
import { useScreenAimStore } from "@/features/weapon/stores/useScreenAimStore";
import { useEffect, useState } from "react";
import { usePlayerDeathStore } from "@/features/player/death";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import "@/features/ui/styles/weapon-hud.css";

const HIT_MARKER_MS = 150;

export function Crosshair() {
  const enemyId = useScreenAimStore(state => state.enemyId);
  const [now, setNow] = useState(0);
  const isAiming = useWeaponHudStore(state => state.isAiming);
  const isReloading = useWeaponHudStore(state => state.isReloading);
  const emptyClickUntil = useWeaponHudStore(state => state.emptyClickUntil);
  const deathStatus = usePlayerDeathStore(state => state.status);
  const lastHitMarkerAt = useWeaponFxStore(state => state.lastHitMarkerAt);
  const lastHitKilled = useWeaponFxStore(state => state.lastHitKilled);
  const hitMarkerRemainingMs = HIT_MARKER_MS - (now - lastHitMarkerAt);
  const hitMarkerActive = lastHitMarkerAt > 0 && hitMarkerRemainingMs > 0;
  const shouldHide = deathStatus === "dead"
    || (!hitMarkerActive && (!isAiming || isReloading || now < emptyClickUntil));

  useEffect(() => {
    if (lastHitMarkerAt <= 0 && emptyClickUntil <= 0) return;

    let frameId = 0;
    const update = (time: number) => {
      setNow(time);
      if (time < Math.max(lastHitMarkerAt + HIT_MARKER_MS, emptyClickUntil)) {
        frameId = window.requestAnimationFrame(update);
      }
    };
    frameId = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(frameId);
  }, [emptyClickUntil, lastHitMarkerAt]);

  if (shouldHide) return null;

  return <div ref={registerCrosshairElement} data-target-id={enemyId ?? undefined} className={`crosshair${enemyId && !hitMarkerActive ? " crosshair--target" : ""}${hitMarkerActive ? (lastHitKilled ? " crosshair--hit crosshair--kill" : " crosshair--hit") : ""}`} aria-hidden="true" />;
}
