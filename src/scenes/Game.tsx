import PlayerRenderer from "@/features/player/PlayerRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import GroundRenderer from "@/global/components/canvas/models/GroundRenderer";
import { RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { Physics } from '@react-three/rapier';

export default function Game() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);

  return <>
    <Physics gravity={[0, -9.81, 0]} interpolate={true}>
      <WorldTick />
      <NetworkTick />
      <BasicCameraRenderer />
      <PlayerRenderer />
      <GroundRenderer />

      {Object.entries(remotePlayers).map(([peerId, transform]) => (
        <RemotePlayerRenderer
          key={peerId}
          peerId={peerId}
          position={transform.position}
          rotation={transform.rotation}
        />
      ))}

      <RigidBody type="fixed" position={[0, -1, -2]}>
        <mesh receiveShadow>
          <planeGeometry args={[10, 10, 1]}/>
          <meshStandardMaterial color={"#ddd"} side={2}/>
        </mesh>
      </RigidBody>
    </Physics>
    <ambientLight color={"white"} intensity={1}/>
  </>
}
