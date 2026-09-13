import { useState } from 'react';
import HtmlButton from '@/features/ui/components/HtmlButton';
import { usePlayerDeathStore } from '../stores/usePlayerDeathStore';
import './player-death-overlay.css';

interface PlayerDeathOverlayProps {
  onMoveToLobby?: () => Promise<void> | void;
}

export function PlayerDeathOverlay({ onMoveToLobby }: PlayerDeathOverlayProps) {
  const [isMovingToLobby, setIsMovingToLobby] = useState(false);
  const status = usePlayerDeathStore((state) => state.status);
  const message = usePlayerDeathStore((state) => state.message);
  const respawnPending = usePlayerDeathStore(state => state.respawnPending);
  const canRespawn = usePlayerDeathStore((state) => state.canRespawn);
  const respawnPlayer = usePlayerDeathStore((state) => state.respawnPlayer);

  if (status !== 'dead') return null;

  const handleMoveToLobby = async () => {
    if (!onMoveToLobby || isMovingToLobby) return;

    setIsMovingToLobby(true);
    try {
      await onMoveToLobby();
    } finally {
      setIsMovingToLobby(false);
    }
  };

  return (
    <div className="player-death-overlay" role="dialog" aria-modal="true" aria-labelledby="player-death-title">
      <div className="player-death-overlay__content">
        <h2 id="player-death-title" className="player-death-overlay__title">
          사망했습니다
        </h2>
        <p className="player-death-overlay__message">{message}</p>
        <div className="player-death-overlay__actions">
          <HtmlButton variant="primary" onClick={respawnPlayer} disabled={!canRespawn || respawnPending || isMovingToLobby}>
            {respawnPending ? "리스폰 중..." : "리스폰"}
          </HtmlButton>
          <HtmlButton variant="ghost" onClick={handleMoveToLobby} disabled={!onMoveToLobby || isMovingToLobby}>
            {isMovingToLobby ? '이동 중...' : '로비로 이동'}
          </HtmlButton>
        </div>
      </div>
    </div>
  );
}
