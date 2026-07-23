import '@/features/ui/styles/position-display.css';

export interface PositionDisplayProps {
  position: [number, number, number];
}

// Displays the player's X/Y/Z world coordinates rounded to 2 decimals, typically shown in a HUD corner.
export function PositionDisplay({ position }: PositionDisplayProps) {
  const [x, y, z] = position;

  return (
    <div className="position-display">
      <div className="position-display-title">Position</div>
      <div className="position-display-coords">
        <div className="position-display-axis">
          <span className="position-display-label">X:</span>
          <span className="position-display-value">{x.toFixed(2)}</span>
        </div>
        <div className="position-display-axis">
          <span className="position-display-label">Y:</span>
          <span className="position-display-value">{y.toFixed(2)}</span>
        </div>
        <div className="position-display-axis">
          <span className="position-display-label">Z:</span>
          <span className="position-display-value">{z.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
}
