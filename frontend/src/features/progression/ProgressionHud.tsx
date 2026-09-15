import { useCallback, useEffect, useRef, useState } from 'react';
import { useProgressionStore } from './useProgressionStore';
import { closeProgression, releaseProgressionInput } from './progressionInput';
import { upgrades } from './catalog';
import type { UpgradeId } from './types';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { usePlayerDeathStore } from '@/features/player/death/stores/usePlayerDeathStore';
import { requestCameraPointerLock } from '@/features/camera/requestCameraPointerLock';
import './progression.css';

const resultMessages: Record<string, string> = {
  STALE_STATE: '경험치가 갱신되었습니다. 현재 카드에서 다시 선택하세요.',
  STALE_OFFER: '이미 처리된 선택입니다. 현재 카드를 확인하세요.',
  INVALID_CHOICE: '현재 제시된 카드에서 선택하세요.',
  NOT_ALIVE: '전투 행성에서 생존 중일 때 사용할 수 있습니다.',
  NOT_READY: '보호막을 아직 사용할 수 없습니다.',
  RATE_LIMITED: '잠시 후 다시 시도하세요.',
};

export function ProgressionHud() {
  const { snapshot: s, open, awaiting, result, shieldReadyAt, shieldUntil } = useProgressionStore();
  const alive = usePlayerDeathStore(state => state.status === 'alive');
  const connected = useNetworkStore(state => state.connectionState === 'connected');
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const [delayed, setDelayed] = useState(false);

  const close = useCallback((resume = true) => {
    closeProgression();
    if (resume && canvas.current?.isConnected) void requestCameraPointerLock(canvas.current);
  }, []);
  const show = useCallback(() => {
    const current = useProgressionStore.getState();
    if (current.snapshot.pendingChoices === 0 || usePlayerDeathStore.getState().status !== 'alive'
      || useNetworkStore.getState().connectionState !== 'connected') return;
    canvas.current = document.pointerLockElement instanceof HTMLCanvasElement
      ? document.pointerLockElement : document.querySelector('canvas');
    useProgressionStore.setState({ open: true, result: 'OK' });
    releaseProgressionInput();
    if (document.pointerLockElement) document.exitPointerLock();
  }, []);
  const activate = useCallback(() => {
    if (usePlayerDeathStore.getState().status !== 'alive' || useProgressionStore.getState().open
      || useNetworkStore.getState().connectionState !== 'connected') return;
    useNetworkStore.getState().activateSkill?.();
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!awaiting) return;
    const timer = window.setTimeout(() => setDelayed(true), 3000);
    return () => window.clearTimeout(timer);
  }, [awaiting]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target.tagName))) return;
      if (event.code === 'KeyU') { event.preventDefault(); if (useProgressionStore.getState().open) close(); else show(); }
      if (event.code === 'KeyQ' && document.pointerLockElement && (useProgressionStore.getState().snapshot.upgradeRanks.SHIELD ?? 0) > 0) {
        event.preventDefault(); activate();
      }
      if (event.code === 'Escape' && useProgressionStore.getState().open) {
        event.preventDefault(); event.stopImmediatePropagation(); close();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    const unsubscribe = usePlayerDeathStore.subscribe(state => { if (state.status === 'dead') close(false); });
    return () => { window.removeEventListener('keydown', onKeyDown, true); unsubscribe(); closeProgression(); };
  }, [activate, close, show]);
  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);

  const select = (upgradeId: UpgradeId) => {
    if (!s.offer || awaiting || !alive || !connected) return;
    setDelayed(false);
    useProgressionStore.setState({ awaiting: true, result: 'OK' });
    useNetworkStore.getState().selectProgression?.({ offerId: s.offer.offerId, upgradeId, expectedRevision: s.revision });
  };
  const cooldown = Math.max(0, Math.ceil((shieldReadyAt - now) / 1000));
  return <>
    <section className="progression-hud" aria-label="레벨과 경험치">
      <div className="progression-hud__line"><strong>Lv. {s.level}</strong>
        <span>{s.experienceToNext === 0 ? 'MAX' : `${s.experience} / ${s.experienceToNext} EXP`}</span></div>
      <progress max={s.experienceToNext || 1} value={s.experienceToNext === 0 ? 1 : s.experience} aria-label="다음 레벨까지 경험치" />
      {s.pendingChoices > 0 && <button className="progression-notice" onClick={show} disabled={!alive || !connected}>
        성장 선택 ×{s.pendingChoices} <kbd>U</kbd>
      </button>}
      <div className="progression-build" aria-label="보유 강화">
        {(Object.entries(s.upgradeRanks) as [UpgradeId, number][]).map(([id, rank]) =>
          <span key={id} title={upgrades[id].describe(rank)}>{upgrades[id].name} {rank === 5 ? 'MAX' : `${rank}/5`}</span>)}
      </div>
      {!!s.upgradeRanks.SHIELD && <button onClick={activate} disabled={!alive || !connected || cooldown > 0 || open}>
        <kbd>Q</kbd> 보호막 {shieldUntil > now ? '활성' : cooldown > 0 ? `${cooldown}초` : '준비됨'}
      </button>}
    </section>
    {open && <div className="progression-overlay" onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <div className="progression-panel" role="dialog" aria-modal="true" aria-labelledby="progression-title" tabIndex={-1} ref={panel}
        onKeyDown={event => {
          if (event.key !== 'Tab') return;
          const buttons = panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
          if (!buttons?.length) return;
          const first = buttons[0], last = buttons[buttons.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus(); }
        }}>
        <header><div><small>LEVEL {s.level}</small><h2 id="progression-title">{s.pendingChoices > 0 ? '성장을 선택하세요' : '강화 완료'}</h2></div>
          <button onClick={() => close()} aria-label="성장 선택 닫기">닫기 · ESC</button></header>
        <p>선택 중에도 전투는 계속되며 피해를 받을 수 있습니다. 나중에 선택해도 선택권은 유지됩니다.</p>
        <div className="progression-cards">
          {s.offer?.options.map(id => {
            const rank = s.upgradeRanks[id] ?? 0;
            const item = upgrades[id];
            return <button className="progression-card" key={id} onClick={() => select(id)} disabled={awaiting || !alive || !connected}>
              <small>{item.category}</small><h3>{item.name}</h3>
              <strong>{id === 'HEAL' ? '반복 보상' : rank === 0 ? '신규 · Lv. 1' : `Lv. ${rank} → ${rank + 1}`}</strong>
              <p>{item.describe(rank + 1)}</p>
            </button>;
          })}
        </div>
        <footer><span role="status">{awaiting ? '선택 적용 중…' : resultMessages[result] ?? `남은 선택권 ${s.pendingChoices}개`}</span>
          {awaiting && delayed && <button onClick={() => useNetworkStore.getState().syncProgression?.()}>현재 상태 다시 확인</button>}
          {s.pendingChoices === 0 && <button onClick={() => close()}>전투로 돌아가기</button>}
        </footer>
      </div>
    </div>}
  </>;
}
