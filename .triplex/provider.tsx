import { Physics } from '@react-three/rapier';
import { createWorld } from 'koota';
import { WorldProvider } from 'koota/react';

const world = createWorld();
const GLOBAL_SCALE = 1;

export function CanvasProvider({
  children,
}: {
  children?: React.ReactNode;
}) {
  return (
    <WorldProvider world={world}>
      <Physics gravity={[0, 0, 0]}>
        <group scale={[GLOBAL_SCALE, GLOBAL_SCALE, GLOBAL_SCALE]}>
          {children}
        </group>
      </Physics>
    </WorldProvider>
  )
}