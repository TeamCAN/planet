import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import SphereRenderer from "@/global/components/SphereRenderer";
import { Physics } from "@react-three/rapier";
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import { planetSettings } from "@/global/constants";

export default function AuthTestScene() {
  return (
    <Physics gravity={[0, 0, 0]} interpolate={true}>
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <CameraRenderer />
      <PlayerRenderer position={[0, planetSettings.radius + 10, 0]} />
      <SphereRenderer radius={planetSettings.radius} />
      <ambientLight color={"white"} intensity={3} />
    </Physics>
  );
}
