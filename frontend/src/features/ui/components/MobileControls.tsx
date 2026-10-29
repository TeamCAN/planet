import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { addCameraMouseDelta } from '@/features/camera/cameraInputBuffer';
import { useTouchInputStore } from '@/features/player/stores/useTouchInputStore';
import { useWeaponInputStore } from '@/features/weapon/stores/useWeaponInputStore';
import { useWeaponHudStore } from '@/features/weapon/stores/useWeaponHudStore';
import { WEAPON_ORDER } from '@/features/weapon/weaponDefs';
import { isInfiniteReserveAmmo } from '@/features/weapon/weaponAmmo';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import { usePlanetReturnStore } from '@/scenes/stores/usePlanetReturnStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import { useCameraUiStore } from '@/features/camera/cameraPointerLockPolicy';
import { GRENADE_ICON, MOBILE_CONTROL_ICONS } from '@/features/ui/components/mobileControlIcons';
import { MobileControlIcon as Icon } from '@/features/ui/components/MobileControlIcon';
import { MOBILE_CONTROL_SIZE, mobileControlStyle, mobileProfileForScene, type MobileControlId } from '@/features/ui/mobileLayout';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import './mobile-controls.css';

const LOOK_SCALE = 1.4;
const STICK_DEADZONE = 0.28;
// Dragging this far above the stick centre (in stick radii) locks sprint, like mobile battle royales.
const SPRINT_LOCK_REACH = 1.3;
// Browsers only synthesize `click` for single-finger taps, so a tap made while another finger holds
// the stick or fire button never arrives. Toggle buttons act on touch-down instead; the follow-up
// click (single-finger case) is ignored so it does not toggle twice. Mouse/keyboard still use click.
const TOUCH_CLICK_WINDOW_MS = 800;
let lastTouchTapAt = -Infinity;
function tap(action: () => void) {
  return {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse') return;
      lastTouchTapAt = performance.now();
      action();
    },
    onClick: () => {
      if (performance.now() - lastTouchTapAt < TOUCH_CLICK_WINDOW_MS) return;
      action();
    },
  };
}
const SLOT_LABELS = { RIFLE: 'Rifle', PISTOL: 'Pistol', GRENADE: 'Grenade' } as const;

export function MobileControls() {
  const mobileBrowser = isMobileBrowser();
  const [stick, setStick] = useState({ x: 0, y: 0 });
  // Tagged with the control session so leaving the scene or hiding the controls drops the lock.
  const [sprint, setSprint] = useState({ session: '', locked: false });
  const movementPointer = useRef<number | null>(null);
  const lookPointer = useRef<number | null>(null);
  const dashReleaseTimer = useRef<number | null>(null);
  const lookPosition = useRef({ x: 0, y: 0 });
  // Both fire buttons also steer the camera while held, so aiming and shooting share one thumb.
  const firePointers = useRef(new Map<number, { x: number; y: number }>());
  const scene = useSceneStore(state => state.currentScene);
  const ready = useLoadingStore(state => state.isTransitionComplete);
  const spawnReady = useLoadingStore(state => state.playerSpawnStatus === 'ready');
  const menuBlocksInput = useCameraUiStore(state => state.menuOpen || state.transitioning);
  const dead = usePlayerDeathStore(state => state.status === 'dead');
  const progression = useProgressionStore();
  const connected = useNetworkStore(state => state.connectionState === 'connected');
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!mobileBrowser) return;
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, [mobileBrowser]);
  const progressionOpen = useProgressionStore(state => state.open);
  const returning = usePlanetReturnStore(state => state.phase !== 'idle');
  const weapon = useWeaponHudStore();
  const aiming = useWeaponInputStore(state => state.aimHeld);
  const layouts = useSettingsStore(state => state.settings.controls.mobileLayout);
  const profile = mobileProfileForScene(scene);
  const visible = mobileBrowser && ready && spawnReady && !menuBlocksInput && !dead && !progressionOpen && !returning && profile !== null;
  const session = `${visible}:${profile}`;
  const sprintLocked = sprint.session === session && sprint.locked;
  const setSprintLocked = (locked: boolean) => setSprint({ session, locked });

  useEffect(() => {
    if (dashReleaseTimer.current !== null) window.clearTimeout(dashReleaseTimer.current);
    useTouchInputStore.getState().reset();
    useWeaponInputStore.getState().release();
    movementPointer.current = null;
    lookPointer.current = null;
    firePointers.current.clear();
  }, [visible, profile]);

  useEffect(() => {
    const release = () => {
      useTouchInputStore.getState().reset();
      useWeaponInputStore.getState().release();
      if (dashReleaseTimer.current !== null) window.clearTimeout(dashReleaseTimer.current);
      movementPointer.current = null;
      lookPointer.current = null;
      firePointers.current.clear();
      setStick({ x: 0, y: 0 });
      setSprint(current => ({ ...current, locked: false }));
    };
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', release);
    return () => {
      release();
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', release);
    };
  }, []);

  if (!visible) return null;
  const armed = profile === 'ember';

  const lockSprint = (locked: boolean) => {
    setSprintLocked(locked);
    useTouchInputStore.getState().setMovement(locked
      ? { forward: true, backward: false, boost: true }
      : { forward: false, boost: false });
  };
  const moveStick = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = (event.clientX - rect.left - radius) / radius;
    const dy = (event.clientY - rect.top - radius) / radius;
    const length = Math.max(1, Math.hypot(dx, dy));
    const x = dx / length;
    const y = dy / length;
    setStick({ x, y });
    let locked = sprintLocked;
    if (armed && !locked && dy < -SPRINT_LOCK_REACH) locked = true;
    // Pulling back cancels the lock.
    if (locked && y > STICK_DEADZONE) locked = false;
    if (locked !== sprintLocked) setSprintLocked(locked);
    useTouchInputStore.getState().setMovement({
      forward: locked || y < -STICK_DEADZONE, backward: !locked && y > STICK_DEADZONE,
      left: x < -STICK_DEADZONE, right: x > STICK_DEADZONE,
      ...(armed ? { boost: locked } : {}),
    });
  };
  const stopStick = (event: PointerEvent<HTMLDivElement>) => {
    if (movementPointer.current !== event.pointerId) return;
    movementPointer.current = null;
    setStick({ x: 0, y: 0 });
    useTouchInputStore.getState().setMovement({ forward: sprintLocked, backward: false, left: false, right: false });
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
  const fire = {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      firePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      useWeaponInputStore.getState().pressTrigger();
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const last = firePointers.current.get(event.pointerId);
      if (!last) return;
      addCameraMouseDelta((event.clientX - last.x) * LOOK_SCALE, (event.clientY - last.y) * LOOK_SCALE);
      firePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => {
      if (!firePointers.current.delete(event.pointerId)) return;
      if (firePointers.current.size === 0) useWeaponInputStore.getState().setTriggerHeld(false);
    },
  };
  const selectWeapon = (id: typeof WEAPON_ORDER[number]) => {
    useWeaponInputStore.getState().setAimHeld(false);
    useWeaponInputStore.getState().requestWeaponSwitch(id);
  };
  const reload = () => {
    useWeaponInputStore.getState().setAimHeld(false);
    useWeaponInputStore.getState().pressReload();
  };
  const ammoText = weapon.ammo.kind === 'firearm'
    ? `${weapon.ammo.magazineAmmo} / ${isInfiniteReserveAmmo(weapon.ammo.reserveAmmo) ? '∞' : weapon.ammo.reserveAmmo}`
    : `${weapon.ammo.carryCount} / ${weapon.ammo.maxCarryCount}`;
  const buttonClass = (id: MobileControlId, extra = '') =>
    `mobile-controls__button mobile-controls__button--${MOBILE_CONTROL_SIZE[id]}${extra}`;

  const settingsButton = <button type="button" className="mobile-controls__settings" aria-label="Touch control settings"
    onClick={() => window.dispatchEvent(new Event('mobile-controls-open-settings'))}>
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  </button>;
  const look = <div className="mobile-controls__look" aria-label="Drag to look around"
    onPointerDown={event => {
      if (lookPointer.current !== null) return;
      lookPointer.current = event.pointerId;
      lookPosition.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      if (lookPointer.current !== event.pointerId) return;
      addCameraMouseDelta((event.clientX - lookPosition.current.x) * LOOK_SCALE, (event.clientY - lookPosition.current.y) * LOOK_SCALE);
      lookPosition.current = { x: event.clientX, y: event.clientY };
    }}
    onPointerUp={event => { if (lookPointer.current === event.pointerId) lookPointer.current = null; }}
    onPointerCancel={event => { if (lookPointer.current === event.pointerId) lookPointer.current = null; }}
  />;
  const stickPad = (position: { x: number; y: number }) => <div className="mobile-controls__stick" style={mobileControlStyle(position)} role="group" aria-label="Move"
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
  </div>;

  if (!armed) {
    const snow = layouts.snow;
    return <div className="mobile-controls" aria-label="Touch game controls">
      {look}
      {settingsButton}
      {stickPad(snow.stick)}
      <div className="mobile-controls__actions">
        <button type="button" className={buttonClass('jump')} style={mobileControlStyle(snow.jump)} {...hold('up')}>Jump</button>
        <button type="button" className={buttonClass('boost')} style={mobileControlStyle(snow.boost)} {...hold('boost')}>Dash</button>
        <button type="button" className={buttonClass('prone')} style={mobileControlStyle(snow.prone)} {...hold('prone')}>Prone</button>
      </div>
    </div>;
  }

  const ember = layouts.ember;
  const skillButtons = <>{(['blink', 'shield'] as const).map(id => {
    const unlocked = id === 'blink' ? progression.snapshot.stats.blinkDistance > 0 : !!progression.snapshot.upgradeRanks.SHIELD;
    if (!unlocked) return null;
    const cooldown = Math.max(0, Math.ceil(((id === 'blink' ? progression.blinkReadyAt : progression.shieldReadyAt) - now) / 1000));
    const active = id === 'shield' && progression.shieldUntil > now;
    const label = id === 'blink' ? '점멸' : '보호막';
    return <button key={id} type="button" className={buttonClass(id, active ? ' is-on' : '')}
      style={mobileControlStyle(ember[id])} aria-label={`${label} ${active ? '활성' : cooldown > 0 ? `${cooldown}s` : '준비됨'}`}
      disabled={!connected || cooldown > 0 || active}
      {...tap(() => {
        if (!connected || cooldown > 0 || active) return;
        if (id === 'blink') useTouchInputStore.getState().requestBlink();
        else useNetworkStore.getState().activateSkill?.();
      })}>
      <Icon shapes={MOBILE_CONTROL_ICONS[id]} />
      <span className="mobile-controls__skill-status">{active ? '활성' : cooldown > 0 ? `${cooldown}s` : label}</span>
    </button>;
  })}</>;
  const fireIcon = weapon.weaponId === 'GRENADE' ? GRENADE_ICON : MOBILE_CONTROL_ICONS.fire;
  return <div className="mobile-controls mobile-controls--ember" aria-label="Touch game controls">
    {look}
    {settingsButton}
    {stickPad(ember.stick)}
    {skillButtons}
    <div className="mobile-controls__actions">
      <button type="button" className={buttonClass('sprint', sprintLocked ? ' is-on' : '')} style={mobileControlStyle(ember.sprint)}
        aria-label={sprintLocked ? '달리기 고정 해제' : '달리기 고정'} aria-pressed={sprintLocked}
        {...tap(() => lockSprint(!sprintLocked))}>
        <Icon shapes={MOBILE_CONTROL_ICONS.sprint} />
        {sprintLocked && <span className="mobile-controls__caption">달리기 고정</span>}
      </button>
      <button type="button" className={buttonClass('fireLeft', ' mobile-controls__button--fire')} style={mobileControlStyle(ember.fireLeft)}
        aria-label="보조 사격" {...fire}><Icon shapes={fireIcon} /></button>
      <button type="button" className={buttonClass('fire', ' mobile-controls__button--fire')} style={mobileControlStyle(ember.fire)}
        aria-label="사격" {...fire}><Icon shapes={fireIcon} /></button>
      <button type="button" className={buttonClass('aim', aiming ? ' is-on' : '')} style={mobileControlStyle(ember.aim)}
        aria-label="조준" aria-pressed={aiming}
        {...tap(() => useWeaponInputStore.getState().setAimHeld(!useWeaponInputStore.getState().aimHeld))}><Icon shapes={MOBILE_CONTROL_ICONS.aim} /></button>
      <button type="button" className={buttonClass('jump')} style={mobileControlStyle(ember.jump)} aria-label="점프" {...hold('up')}>
        <Icon shapes={MOBILE_CONTROL_ICONS.jump} /></button>
      <button type="button" className={buttonClass('prone')} style={mobileControlStyle(ember.prone)} aria-label="엎드리기" {...hold('prone')}>
        <Icon shapes={MOBILE_CONTROL_ICONS.prone} /></button>
      <button type="button" className={buttonClass('reload', weapon.isReloading ? ' is-on' : '')} style={mobileControlStyle(ember.reload)}
        aria-label="재장전" {...tap(reload)}><Icon shapes={MOBILE_CONTROL_ICONS.reload} /></button>
      <div className="mobile-controls__weapons" style={mobileControlStyle(ember.weapons)} role="group" aria-label="무기 선택">
        {WEAPON_ORDER.map(id => {
          const active = weapon.weaponId === id;
          return <button key={id} type="button" className={`mobile-controls__slot${active ? ' is-on' : ''}`}
            aria-pressed={active} {...tap(() => selectWeapon(id))}>
            <strong>{SLOT_LABELS[id]}</strong>
            <small>{active ? ammoText : ' '}</small>
          </button>;
        })}
      </div>
    </div>
  </div>;
}
