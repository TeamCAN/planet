import { useEffect, useState } from "react";
import { usePlayerDeathStore } from "@/features/player/death";
import { useWeaponFxStore } from "@/features/weapon/stores/useWeaponFxStore";
import { useWeaponHudStore } from "@/features/weapon/stores/useWeaponHudStore";
import "@/features/ui/styles/weapon-hud.css";

const HIT_MARKER_MS = 150;

export function Crosshair() {
  const [, setHitMarkerTick] = useState(0);
  const isAiming = useWeaponHudStore(state => state.isAiming);
  const isReloading = useWeaponHudStore(state => state.isReloading);
  const emptyClickUntil = useWeaponHudStore(state => state.emptyClickUntil);
  const deathStatus = usePlayerDeathStore(state => state.status);
  const lastHitMarkerAt = useWeaponFxStore(state => state.lastHitMarkerAt);
  const now = performance.now();
  const shouldHide = !isAiming || isReloading || now < emptyClickUntil || deathStatus === "dead";
  const hitMarkerRemainingMs = HIT_MARKER_MS - (now - lastHitMarkerAt);
  const hitMarkerActive = hitMarkerRemainingMs > 0;

  useEffect(() => {
    if (!hitMarkerActive) return;
    const timeoutId = window.setTimeout(() => setHitMarkerTick((value) => value + 1), hitMarkerRemainingMs);
    return () => window.clearTimeout(timeoutId);
  }, [hitMarkerActive, hitMarkerRemainingMs, lastHitMarkerAt]);

  if (shouldHide) return null;

  return <div className={`crosshair${hitMarkerActive ? " crosshair--hit" : ""}`} aria-hidden="true" />;
}
