import { Physics } from '@react-three/rapier';
import { createWorld } from 'koota';
import { WorldProvider } from 'koota/react';

const world = createWorld();

export function CanvasProvider({
  children,
}: {
  children?: React.ReactNode;
}) {
  return <WorldProvider world={world}><Physics gravity={[0, 0, 0]}>{children}</Physics></WorldProvider>;
}