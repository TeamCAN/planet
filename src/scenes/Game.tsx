import PlayerRenderer from "@/features/player/PlayerRenderer";
import CameraRenderer from "@/features/camera/CameraRenderer";
import GroundRenderer from "@/global/components/GroundRenderer";
import { Physics, RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import { renderSettings } from "@/global/constants";

export default function Game() {
  return <>
    <Physics 
      gravity={[0, -9.81, 0]}
      interpolate={true}
    >
      <WorldTick />
      <CameraRenderer />
      <PlayerRenderer />
      <GroundRenderer />
      <RigidBody type="fixed" position={[0, -1, -2]}>
        <mesh receiveShadow>
          <planeGeometry args={[10, 10, 1]}/>
          <meshStandardMaterial color={"#ddd"} side={2}/>
        </mesh>
      </RigidBody>
    </Physics>
    <directionalLight
      castShadow 
      shadow-mapSize={ renderSettings.shadowMapSize }
      shadow-radius={ renderSettings.shadowRadius }
      shadow-blurSamples={ renderSettings.shadowBlurSamples }
      color={"white"} 
      intensity={3}
      position={[0, 5, 10]} />
    <ambientLight color={"white"} intensity={1}/>
  </>
}