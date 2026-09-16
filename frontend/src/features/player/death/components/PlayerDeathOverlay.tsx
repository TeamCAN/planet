import { useEffect, useRef, useState } from 'react';
import { usePlayerDeathStore } from '../stores/usePlayerDeathStore';
import './player-death-overlay.css';

interface PlayerDeathOverlayProps {
  onMoveToLobby?: () => Promise<void> | void;
}

export function PlayerDeathOverlay(props: PlayerDeathOverlayProps) {
  const status = usePlayerDeathStore((state) => state.status);
  return status === 'dead' ? <DeathScreen {...props} /> : null;
}

function DeathScreen({ onMoveToLobby }: PlayerDeathOverlayProps) {
  const [ready, setReady] = useState(false);
  const [isMovingToLobby, setIsMovingToLobby] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const message = usePlayerDeathStore((state) => state.message);
  const respawnPending = usePlayerDeathStore(state => state.respawnPending);
  const canRespawn = usePlayerDeathStore((state) => state.canRespawn);
  const respawnPlayer = usePlayerDeathStore((state) => state.respawnPlayer);

  useEffect(() => {
    const previousFocus = document.activeElement;
    if (document.pointerLockElement) document.exitPointerLock();
    dialogRef.current?.focus();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Start the text fade during the dimming, after the character has dissolved.
    const timer = window.setTimeout(() => setReady(true), reducedMotion ? 150 : 1900);
    return () => {
      window.clearTimeout(timer);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  const handleMoveToLobby = async () => {
    if (!ready || !onMoveToLobby || isMovingToLobby) return;
    setIsMovingToLobby(true);
    setError('');
    try {
      await onMoveToLobby();
    } catch {
      setError('이동하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setIsMovingToLobby(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      className={`player-death-overlay${ready ? ' player-death-overlay--ready' : ''}${isMovingToLobby ? ' player-death-overlay--leaving' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-death-title"
      tabIndex={-1}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== 'Tab') return;
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (!first || !last) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }}
    >
      <div className="player-death-overlay__atmosphere" aria-hidden="true" />
      <div className="player-death-overlay__content">
        <h2 id="player-death-title" className="player-death-overlay__title">별빛이 잠시<br /><span>희미해졌습니다.</span></h2>
        <p className="player-death-overlay__message">{message}</p>
        <div className="player-death-overlay__divider" aria-hidden="true" />
        <p className="player-death-overlay__reassurance">당신의 여정은 아직 끝나지 않았습니다.</p>
        <div className="player-death-overlay__actions">
          <button type="button" className="player-death-overlay__respawn" onClick={respawnPlayer} disabled={!ready || !canRespawn || respawnPending || isMovingToLobby}>
            {respawnPending ? '리스폰 중...' : '다시 태어나기'} <span aria-hidden="true">↗</span>
          </button>
          <button type="button" className="player-death-overlay__leave" onClick={() => void handleMoveToLobby()} disabled={!ready || !onMoveToLobby || isMovingToLobby}>
            {isMovingToLobby ? '행성으로 이동 중…' : '행성 선택으로 돌아가기'}
          </button>
        </div>
        {error && <p className="player-death-overlay__error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
