import { useRef } from "react";
import PlayerRenderer from "@/features/player/PlayerRenderer";
import GroundRenderer from "@/global/components/canvas/models/GroundRenderer";
import { RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useNetworkStore } from "@/features/network/usePeerNetwork";
import { getDefaultPlayerSpawnPosition, getRandomPlayerSpawnPosition } from "@/features/player/playerSpawn";

export default function Game() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.peerId);
  const role = useNetworkStore(state => state.role);
  const remotePlayerEntries = Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId);
  const shouldWaitForHostState = role === "client" && remotePlayerEntries.length === 0;
  const localSpawnPositionRef = useRef<ReturnType<typeof getDefaultPlayerSpawnPosition> | null>(null);
  const lastRoleRef = useRef(role);

  if (lastRoleRef.current !== role) {
    lastRoleRef.current = role;
    localSpawnPositionRef.current = role === "client" ? null : getDefaultPlayerSpawnPosition();
  }

  if (!shouldWaitForHostState && !localSpawnPositionRef.current) {
    localSpawnPositionRef.current =
      role === "client" ? getRandomPlayerSpawnPosition(remotePlayers) : getDefaultPlayerSpawnPosition();
  }

  return <>
    <WorldTick />
    <NetworkTick />
    <NetworkEventDrainer />
    {localSpawnPositionRef.current && <PlayerRenderer position={localSpawnPositionRef.current} />}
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
