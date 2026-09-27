import { useItemEffectStore } from '@/features/items/stores/useItemEffectStore';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { ITEM_COLORS, ITEM_DURATION, ITEM_EFFECTS } from '@/features/items/constants';
import { playerSettings } from '@/features/player/constants';
import { PLAYER_CONTROL_BINDINGS } from '@/global/constants';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import type { CSSProperties } from 'react';
import '@/features/ui/styles/snow-hud.css';
import '@/features/ui/styles/planet-controls.css';

const MAX_COOLDOWN = playerSettings.dash.cooldown;

// HUD widget showing dash cooldown/readiness and any currently active item effects (speed boost,
// snowball growth flash, free turn) with their remaining durations.
export function SnowHud() {
  const speedBoost      = useItemEffectStore(s => s.speedBoostMultiplier);
  const speedBonusTimer = useItemEffectStore(s => s.speedBonusTimer);
  const snowballGrowFlash = useItemEffectStore(s => s.snowballGrowFlashTimer);
  const handlingActive  = useItemEffectStore(s => s.handlingActive);
  const handlingTimer   = useItemEffectStore(s => s.handlingTimer);

  const isDashing      = usePlayerStatsStore(s => s.isDashing);
  const cooldownLeft   = usePlayerStatsStore(s => s.dashCooldownRemaining);

  // Compute derived dash bar fill/color/label based on whether the dash is active, ready, or cooling down.
  const dashReady    = !isDashing && cooldownLeft <= 0;
  const fillPct      = isDashing ? 100
    : dashReady      ? 100
    : ((MAX_COOLDOWN - cooldownLeft) / MAX_COOLDOWN) * 100;
  const fillColor    = isDashing ? 'rgba(255, 238, 199, 0.9)' : dashReady ? 'rgba(231, 249, 244, 0.92)' : 'rgba(207, 229, 235, 0.72)';
  const dashStateClass = isDashing ? 'active' : dashReady ? 'ready' : 'cooldown';
  const dashStateText  = isDashing ? '사용 중!'
    : dashReady ? '준비됨'
    : `${cooldownLeft.toFixed(1)}s`;

  const hasEffect = speedBoost > 1 || snowballGrowFlash > 0 || handlingActive;

  return (
    <section className="snow-hud" aria-label="플레이어 상태">
      <div className="snow-hud__dash">
        <div
          className={`snow-hud__dash-ring snow-hud__dash-ring--${dashStateClass}`}
          style={{ '--dash-progress': `${fillPct * 3.6}deg`, '--dash-color': fillColor } as CSSProperties}
          aria-hidden="true"
        >
          <span>⇧</span>
        </div>
        <div className="snow-hud__dash-copy">
          <span className="snow-hud__dash-name">대시</span>
          <span className={`snow-hud__dash-state snow-hud__dash-state--${dashStateClass}`}>{dashStateText}</span>
        </div>
        {!isMobileBrowser() && <kbd
          className={`planet-keycap planet-keycap--dash${isDashing ? ' planet-keycap--active' : ''}`}
          aria-label={`대시: ${PLAYER_CONTROL_BINDINGS.boost.label}`}
        >
          <span aria-hidden="true">⇧</span>
          {PLAYER_CONTROL_BINDINGS.boost.label}
        </kbd>}
      </div>

      {/* 활성 아이템 효과 */}
      {hasEffect && (
        <div className="snow-hud__effects">
          {speedBoost > 1 && (
            <div className="snow-hud__effect-row">
              <span className="snow-hud__effect-icon" style={{ color: ITEM_COLORS.SPEED_BOOST }}>⚡</span>
              <span className="snow-hud__effect-name">속도 +{Math.round((speedBoost - 1) * 100)}%</span>
              <span className="snow-hud__effect-timer">{Math.ceil(speedBonusTimer)}s</span>
              <div className="snow-hud__mini-bar-bg">
                <div
                  className="snow-hud__mini-bar-fill"
                  style={{
                    width: `${(speedBonusTimer / ITEM_DURATION.SPEED_BOOST) * 100}%`,
                    background: ITEM_COLORS.SPEED_BOOST,
                  }}
                />
              </div>
            </div>
          )}

          {snowballGrowFlash > 0 && (
            <div className="snow-hud__effect-row">
              <span className="snow-hud__effect-icon" style={{ color: ITEM_COLORS.SNOWBALL_GROW }}>❄</span>
              <span className="snow-hud__effect-name">눈덩이 점수 +{ITEM_EFFECTS.SNOWBALL_GROW}</span>
              <span className="snow-hud__effect-timer">영구</span>
            </div>
          )}

          {handlingActive && (
            <div className="snow-hud__effect-row">
              <span className="snow-hud__effect-icon" style={{ color: ITEM_COLORS.HANDLING }}>🔄</span>
              <span className="snow-hud__effect-name">핸들링</span>
              <span className="snow-hud__effect-timer">{Math.ceil(handlingTimer)}s</span>
              <div className="snow-hud__mini-bar-bg">
                <div
                  className="snow-hud__mini-bar-fill"
                  style={{
                    width: `${(handlingTimer / ITEM_DURATION.HANDLING) * 100}%`,
                    background: ITEM_COLORS.HANDLING,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

    </section>
  );
}
