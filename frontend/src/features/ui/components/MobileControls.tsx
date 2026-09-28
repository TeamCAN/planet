import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { addCameraMouseDelta } from '@/features/camera/cameraInputBuffer';
import { useTouchInputStore } from '@/features/player/stores/useTouchInputStore';
import { useWeaponInputStore } from '@/features/weapon/stores/useWeaponInputStore';
import { useWeaponHudStore } from '@/features/weapon/stores/useWeaponHudStore';
import { WEAPON_ORDER } from '@/features/weapon/weaponDefs';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import { mobileControlStyle, mobileProfileForScene } from '@/features/ui/mobileLayout';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import './mobile-controls.css';

export function MobileControls() {
  const mobileBrowser = isMobileBrowser();
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const movementPointer = useRef<number | null>(null);
  const lookPointer = useRef<number | null>(null);
  const dashReleaseTimer = useRef<number | null>(null);
  const lookPosition = useRef({ x: 0, y: 0 });
  const scene = useSceneStore(state => state.currentScene);
  const ready = useLoadingStore(state => state.isTransitionComplete);
  const dead = usePlayerDeathStore(state => state.status === 'dead');
  const progressionOpen = useProgressionStore(state => state.open);
  const returning = usePlanetReturnStore(state => state.phase !== 'idle');
  const weaponId = useWeaponHudStore(state => state.weaponId);
  const layouts = useSettingsStore(state => state.settings.controls.mobileLayout);
  const profile = mobileProfileForScene(scene);
  const visible = mobileBrowser && ready && !dead && !progressionOpen && !returning && profile !== null;
  const armed = profile === 'ember';

  useEffect(() => {
    if (dashReleaseTimer.current !== null) window.clearTimeout(dashReleaseTimer.current);
    useTouchInputStore.getState().reset();
    useWeaponInputStore.getState().release();
    movementPointer.current = null;
    lookPointer.current = null;
  }, [visible, profile]);

  useEffect(() => {
    const release = () => {
      useTouchInputStore.getState().reset();
      useWeaponInputStore.getState().release();
      if (dashReleaseTimer.current !== null) window.clearTimeout(dashReleaseTimer.current);
      movementPointer.current = null;
      lookPointer.current = null;
      setStick({ x: 0, y: 0 });
    };
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', release);
    return () => {
      release();
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', release);
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    // iOS Safari ignores user-scalable=no and still pinch-zooms through touch-action,
    // so block its proprietary gesture events only while gameplay controls are shown.
    const preventGesture = (event: Event) => event.preventDefault();
    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    return () => {
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
    };
  }, [visible]);

  if (!visible) return null;
  const layout = layouts[profile!];

  const moveStick = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = (event.clientX - rect.left - radius) / radius;
    const dy = (event.clientY - rect.top - radius) / radius;
    const length = Math.max(1, Math.hypot(dx, dy));
    const x = dx / length;
    const y = dy / length;
    setStick({ x, y });
    useTouchInputStore.getState().setMovement({
      forward: y < -0.28, backward: y > 0.28,
      left: x < -0.28, right: x > 0.28,
    });
  };
  const stopStick = (event: PointerEvent<HTMLDivElement>) => {
    if (movementPointer.current !== event.pointerId) return;
    movementPointer.current = null;
    setStick({ x: 0, y: 0 });
    useTouchInputStore.getState().setMovement({ forward: false, backward: false, left: false, right: false });
  };
  const hold = (key: 'up' | 'boost' | 'prone' | 'down') => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      if (key === 'boost' && dashReleaseTimer.current !== null) window.clearTimeout(dashReleaseTimer.current);
      useTouchInputStore.getState().setMovement({ [key]: true });
    },
    onPointerUp: () => {
      if (key === 'boost' && profile === 'snow') {
        // Keep a quick tap visible to at least one gameplay frame for dash edge detection.
        dashReleaseTimer.current = window.setTimeout(() => useTouchInputStore.getState().setMovement({ boost: false }), 80);
      } else useTouchInputStore.getState().setMovement({ [key]: false });
    },
    onPointerCancel: () => useTouchInputStore.getState().setMovement({ [key]: false }),
    onLostPointerCapture: () => useTouchInputStore.getState().setMovement({ [key]: false }),
  });
  const switchWeapon = () => {
    const next = (WEAPON_ORDER.indexOf(weaponId) + 1) % WEAPON_ORDER.length;
    useWeaponInputStore.getState().requestWeaponSwitch(WEAPON_ORDER[next]);
  };

  return <div className="mobile-controls" aria-label="Touch game controls">
    <div className="mobile-controls__look" aria-label="Drag to look around"
      onPointerDown={event => {
        if (lookPointer.current !== null) return;
        lookPointer.current = event.pointerId;
        lookPosition.current = { x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (lookPointer.current !== event.pointerId) return;
        addCameraMouseDelta((event.clientX - lookPosition.current.x) * 1.4, (event.clientY - lookPosition.current.y) * 1.4);
        lookPosition.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={event => { if (lookPointer.current === event.pointerId) lookPointer.current = null; }}
      onPointerCancel={event => { if (lookPointer.current === event.pointerId) lookPointer.current = null; }}
    />
    <button type="button" className="mobile-controls__settings" aria-label="Touch control settings"
      onClick={() => window.dispatchEvent(new Event('mobile-controls-open-settings'))}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </svg>
    </button>
    <div className="mobile-controls__stick" style={mobileControlStyle(layout.stick)} role="group" aria-label="Move"
      onPointerDown={event => {
        if (movementPointer.current !== null) return;
        movementPointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        moveStick(event);
      }}
      onPointerMove={event => { if (movementPointer.current === event.pointerId) moveStick(event); }}
      onPointerUp={stopStick} onPointerCancel={stopStick}
      onLostPointerCapture={stopStick}>
      <span className="mobile-controls__stick-knob" style={{ transform: `translate(${stick.x * 38}%, ${stick.y * 38}%)` }} />
    </div>
    <div className="mobile-controls__actions">
      <button type="button" className="mobile-controls__button" style={mobileControlStyle(layout.jump)} {...hold('up')}>Jump</button>
      <button type="button" className="mobile-controls__button" style={mobileControlStyle(layout.boost)} {...hold('boost')}>{armed ? 'Run' : 'Dash'}</button>
      <button type="button" className="mobile-controls__button" style={mobileControlStyle(layout.prone)} {...hold('prone')}>Prone</button>
      {armed && <>
        <button type="button" className="mobile-controls__button" style={mobileControlStyle(layouts.ember.switch)} onClick={switchWeapon}>Switch</button>
        <button type="button" className="mobile-controls__button" style={mobileControlStyle(layouts.ember.reload)} onClick={() => useWeaponInputStore.getState().pressReload()}>Reload</button>
        <button type="button" className="mobile-controls__button" style={mobileControlStyle(layouts.ember.aim)} onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          useWeaponInputStore.getState().setAimHeld(true);
        }} onPointerUp={() => useWeaponInputStore.getState().setAimHeld(false)}
          onPointerCancel={() => useWeaponInputStore.getState().setAimHeld(false)}
          onLostPointerCapture={() => useWeaponInputStore.getState().setAimHeld(false)}>Aim</button>
        <button type="button" className="mobile-controls__button mobile-controls__button--fire" style={mobileControlStyle(layouts.ember.fire)} onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          useWeaponInputStore.getState().pressTrigger();
        }} onPointerUp={() => useWeaponInputStore.getState().setTriggerHeld(false)}
          onPointerCancel={() => useWeaponInputStore.getState().setTriggerHeld(false)}
          onLostPointerCapture={() => useWeaponInputStore.getState().setTriggerHeld(false)}>Fire</button>
      </>}
    </div>
  </div>;
}
