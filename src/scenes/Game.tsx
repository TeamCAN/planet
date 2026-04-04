import PlayerRenderer from "@/features/player/PlayerRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import GroundRenderer from "@/global/components/canvas/models/GroundRenderer";
import { RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";

export default function Game() {
  return <>
    <WorldTick />
    <BasicCameraRenderer />
    <PlayerRenderer />
    <GroundRenderer />
    <RigidBody type="fixed" position={[0, -1, -2]}>
      <mesh receiveShadow>
        <planeGeometry args={[10, 10, 1]}/>
        <meshStandardMaterial color={"#ddd"} side={2}/>
      </mesh>
    </RigidBody>
  <ambientLight color={"white"} intensity={1}/>
  </>
}
