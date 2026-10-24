import { useEffect, useState } from 'react';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import '@/features/ui/styles/position-display.css';

function toIntegerPosition(position: [number, number, number]): [number, number, number] {
  return position.map(Math.round) as [number, number, number];
}

export function PositionDisplay() {
  const [position, setPosition] = useState(() =>
    toIntegerPosition(usePlayerStatsStore.getState().position)
  );

  useEffect(() => {
    const update = () => {
      const next = toIntegerPosition(usePlayerStatsStore.getState().position);
      setPosition(previous => next.every((value, index) => value === previous[index]) ? previous : next);
    };
    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, []);

  const [x, y, z] = position;

  return (
    <div className="position-display" aria-label="플레이어 좌표">
      <span>X {x}</span>
      <span>Y {y}</span>
      <span>Z {z}</span>
    </div>
  );
}
