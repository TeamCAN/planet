import HtmlButton from '@/features/ui/components/HtmlButton';
import { usePlayerDeathStore } from '../stores/usePlayerDeathStore';
import './player-death-overlay.css';

interface PlayerDeathOverlayProps {
  onRespawn?: () => void;
  onMoveToLobby?: () => void;
}

export function PlayerDeathOverlay({ onRespawn, onMoveToLobby }: PlayerDeathOverlayProps) {
  const status = usePlayerDeathStore((state) => state.status);
  const message = usePlayerDeathStore((state) => state.message);

  if (status !== 'dead') return null;

  return (
    <div className="player-death-overlay" role="dialog" aria-modal="true" aria-labelledby="player-death-title">
      <div className="player-death-overlay__content">
        <h2 id="player-death-title" className="player-death-overlay__title">
          사망했습니다
        </h2>
        <p className="player-death-overlay__message">{message}</p>
        <div className="player-death-overlay__actions">
          <HtmlButton variant="primary" onClick={onRespawn} disabled={!onRespawn}>
            리스폰
          </HtmlButton>
          <HtmlButton variant="ghost" onClick={onMoveToLobby} disabled={!onMoveToLobby}>
            로비로 이동
          </HtmlButton>
        </div>
      </div>
    </div>
  );
}
