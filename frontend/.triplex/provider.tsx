import { Physics } from '@react-three/rapier';
import { createWorld } from 'koota';
import { WorldProvider } from 'koota/react';
import GlobalSettingManager from '../src/global/components/canvas/GlobalSettingManager';
import TriplexProvider from '../src/TriplexProvider';


const world = createWorld();
const GLOBAL_SCALE = 1;

export function CanvasProvider({
  children,
  isTriplex = true,
}: {
  children?: React.ReactNode;
  isTriplex?: boolean;
}) {
  return (
    <TriplexProvider isTriplex={isTriplex}>
      <WorldProvider world={world}>
        <Physics gravity={[0, 0, 0]}>
          <group scale={[GLOBAL_SCALE, GLOBAL_SCALE, GLOBAL_SCALE]}>
            {children}
          </group>
        </Physics>
      </WorldProvider>
    </TriplexProvider>
  )
}