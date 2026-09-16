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

  useEffect(() => usePlayerStatsStore.subscribe((state, previousState) => {
    const nextPosition = toIntegerPosition(state.position);
    const previousPosition = toIntegerPosition(previousState.position);

    if (
      nextPosition[0] !== previousPosition[0]
      || nextPosition[1] !== previousPosition[1]
      || nextPosition[2] !== previousPosition[2]
    ) {
      setPosition(nextPosition);
    }
  }), []);

  const [x, y, z] = position;

  return (
    <div className="position-display" aria-label="플레이어 좌표">
      <span>X {x}</span>
      <span>Y {y}</span>
      <span>Z {z}</span>
    </div>
  );
}
