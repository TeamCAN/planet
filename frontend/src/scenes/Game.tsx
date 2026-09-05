import PlayerRenderer from "@/features/player/PlayerRenderer";
import GroundRenderer from "@/global/components/canvas/models/GroundRenderer";
import { RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { CameraSound } from "@/features/audio/CameraSound";
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import SnowGameplayTick from "@/features/snowball/lifecycles/SnowGameplayTick";
import { GlobalWindSystem } from "@/features/weather";
import { useLocalPlayerSpawn } from "@/features/spawn/hooks/useLocalPlayerSpawn";

export default function Game() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.playerId);
  const remotePlayerEntries = Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId);
  const { position: localSpawnPosition, key: localSpawnKey } = useLocalPlayerSpawn();

  return <>
    <CameraSound soundName="wind" volume={1} />
    <GlobalWindSystem />
    <WorldTick />
    <PhysicsTick />
    <SnowGameplayTick />
    <NetworkTick />
    <NetworkEventDrainer />
    {localSpawnPosition && <PlayerRenderer key={localSpawnKey} position={localSpawnPosition} />}
    <SnowballRenderer />
    <GroundRenderer />

    {remotePlayerEntries.map(([peerId, transform]) => (
      <RemotePlayerRenderer
        key={peerId}
        peerId={peerId}
        position={transform.position}
        rotation={transform.rotation}
        isProne={transform.isProne}
      />
    ))}

    <RigidBody type="fixed" position={[0, -1, -2]}>
      <mesh receiveShadow>
        <planeGeometry args={[10, 10, 1]}/>
        <meshStandardMaterial color={"#ddd"} side={2}/>
      </mesh>
    </RigidBody>
  </>
}
