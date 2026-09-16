import PlayerRenderer from "@/features/player/PlayerRenderer";
import SphereRenderer from "@/global/components/canvas/models/SphereRenderer";
import { Physics } from "@react-three/rapier";
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";

// Minimal scene used to manually exercise the auth flow without full game systems loaded.
export default function AuthTestScene() {
  return (
    <Physics gravity={[0, 0, 0]} interpolate={true}>
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />
      <SphereRenderer radius={planetSettings.radius} />
      <ambientLight color={"white"} intensity={3} />
    </Physics>
  );
}
