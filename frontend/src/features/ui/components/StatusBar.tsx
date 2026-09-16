import '@/features/ui/styles/status-bar.css';

export interface StatusBarProps {
  current: number;
  max: number;
  color?: string;
  backgroundColor?: string;
  height?: number;
  width?: number;
  label?: string;
  showValue?: boolean;
}

// A generic labeled progress bar (used for HP/MP/Stamina) that fills proportionally to current/max.
export function StatusBar({
  current,
  max,
  color = '#4caf50',
  backgroundColor = '#2a2a2a',
  height = 24,
  width = 200,
  label,
  showValue = true,
}: StatusBarProps) {
  // Clamp the fill percentage to [0, 100] to guard against out-of-range current values.
  const percentage = Math.min(100, Math.max(0, (current / max) * 100));

  return (
    <div className="status-bar-container" style={{ width: `${width}px` }}>
      {label && <div className="status-bar-label">{label}</div>}
      <div
        className="status-bar"
        style={{
          height: `${height}px`,
          backgroundColor,
        }}
      >
        <div
          className="status-bar-fill"
          style={{
            width: `${percentage}%`,
            backgroundColor: color,
          }}
        />
        {showValue && (
          <div className="status-bar-text">
            {Math.floor(current)} / {max}
          </div>
        )}
      </div>
    </div>
  );
}
