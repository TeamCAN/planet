import { folder, useControls } from 'leva';
import { playerSettings } from '@/features/player/constants';

export function usePlayerLeva() {
  useControls(() => ({
    Player: folder({
      movementSpeed: {
        value: playerSettings.movementSpeed,
        min: 1,
        max: 30,
        step: 0.5,
        label: 'Movement Speed',
        onChange: (value: number) => {
          playerSettings.movementSpeed = value;
        },
      },
    }, { collapsed: true }),
  }));
}
