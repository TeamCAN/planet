import PlayerRenderer from "@/features/player/PlayerRenderer";
import BasicCameraRenderer from "@/features/camera/BasicCameraRenderer";
import GroundRenderer from "@/global/components/canvas/models/GroundRenderer";
import { RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import RemoteSnowballRenderer from "@/features/snowball/RemoteSnowballRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useRemoteSnowballStore } from "@/features/snowball/stores/useRemoteSnowballStore";
import { useNetworkStore } from "@/features/network/usePeerNetwork";

export default function Game() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const remoteSnowballs = useRemoteSnowballStore(state => state.snowballs);
  const myPeerId = useNetworkStore(state => state.peerId);

  return <>
    <WorldTick />
    <NetworkTick />
    <BasicCameraRenderer />
    <PlayerRenderer />
    <GroundRenderer />

    {Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId).map(([peerId, transform]) => (
      <RemotePlayerRenderer
        key={peerId}
        peerId={peerId}
        position={transform.position}
        rotation={transform.rotation}
      />
    ))}

    {Object.entries(remoteSnowballs)
      .filter(([peerId]) => peerId !== myPeerId)
      .map(([, snowball]) => (
        <RemoteSnowballRenderer key={snowball.snowballId} snowball={snowball} />
      ))}

    <RigidBody type="fixed" position={[0, -1, -2]}>
      <mesh receiveShadow>
        <planeGeometry args={[10, 10, 1]}/>
        <meshStandardMaterial color={"#ddd"} side={2}/>
      </mesh>
    </RigidBody>
    <ambientLight color={"white"} intensity={1}/>
  </>
}
