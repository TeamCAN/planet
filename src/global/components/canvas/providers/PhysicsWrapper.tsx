import { Physics } from "@react-three/rapier";
import { useControls } from 'leva'

export function PhysicsWrapper({ children }: { children: React.ReactNode }) {
  const { collider } = useControls({ collider: false });
  
  return (
    <>
      <Physics gravity={[0, 0, 0]} interpolate={true} debug={collider}>
        {children}
      </Physics>
    </>
  );
}