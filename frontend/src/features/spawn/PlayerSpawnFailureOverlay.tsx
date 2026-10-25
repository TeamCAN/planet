import { useLayoutEffect, useRef, useState } from 'react';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useSpawnStore } from './stores/useSpawnStore';
import { activateModalFocus } from '@/features/ui/modalFocus';
import '@/features/ui/styles/escape-menu.css';

export function PlayerSpawnFailureOverlay({ onExit }: { onExit: () => Promise<void> }) {
  const failed = useLoadingStore(state => state.playerSpawnStatus === 'failed');
  return failed ? <FailureDialog onExit={onExit} /> : null;
}

function FailureDialog({ onExit }: { onExit: () => Promise<void> }) {
  const message = useLoadingStore(state => state.playerSpawnError);
  const dialog = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [exitError, setExitError] = useState('');
  useLayoutEffect(() => {
    if (document.pointerLockElement) document.exitPointerLock();
    return activateModalFocus(dialog.current!, { restoreFocus: () => null });
  }, []);
  const exit = async () => {
    if (leaving) return;
    setLeaving(true); setExitError('');
    try { await onExit(); }
    catch { setExitError('이동하지 못했습니다. 다시 눌러 주세요.'); setLeaving(false); }
  };
  return <div ref={dialog} tabIndex={-1} className="escape-menu escape-menu--resume" style={{ zIndex: 4100 }}
    role="dialog" aria-modal="true" aria-label="스폰 준비 실패"
    onKeyDown={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}
    onMouseDown={event => event.stopPropagation()} onMouseUp={event => event.stopPropagation()}>
    <div className="settings-page">
      <h2>게임을 준비하지 못했습니다</h2>
      <p role="alert">{message}</p>
      {exitError && <p role="alert">{exitError}</p>}
      <button type="button" disabled={leaving} onClick={() => {
        useLoadingStore.getState().beginPlayerSpawn();
        useSpawnStore.getState().requestRespawn();
      }}>다시 시도</button>
      <button type="button" disabled={leaving} onClick={() => void exit()}>{leaving ? '이동 중…' : '행성 선택으로'}</button>
    </div>
  </div>;
}
