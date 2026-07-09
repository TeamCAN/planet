import PlayerRenderer from "@/features/player/PlayerRenderer";
import GroundRenderer from "@/global/components/canvas/models/GroundRenderer";
import { RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { useLocalPlayerSpawn } from "@/features/player/hooks/useLocalPlayerSpawn";

export default function Game() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.peerId);
  const remotePlayerEntries = Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId);
  const { position: localSpawnPosition, key: localSpawnKey } = useLocalPlayerSpawn();

  return <>
    <WorldTick />
    <NetworkTick />
    <NetworkEventDrainer />
    {localSpawnPosition && <PlayerRenderer key={localSpawnKey} position={localSpawnPosition} />}
    <GroundRenderer />

    {remotePlayerEntries.map(([peerId, transform]) => (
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
    <ambientLight color={"white"} intensity={1}/>
  </>
}
