import PlayerRenderer from "@/features/player/PlayerRenderer";
import GroundRenderer from "@/global/components/canvas/models/GroundRenderer";
import { RigidBody } from '@react-three/rapier';
import WorldTick from "@/global/lifecycles/WorldTick";
import RemotePlayersRenderer from "@/features/player/RemotePlayersRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import { CameraSound } from "@/features/audio/CameraSound";
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import SnowGameplayTick from "@/features/snowball/lifecycles/SnowGameplayTick";
import { GlobalWindSystem } from "@/features/weather";
import { useLocalPlayerSpawn } from "@/features/spawn/hooks/useLocalPlayerSpawn";

export default function Game() {
  const { position: localSpawnPosition, key: localSpawnKey } = useLocalPlayerSpawn();

  return <>
    <CameraSound soundName="frozen" volume={1} />
    <GlobalWindSystem />
    <WorldTick />
    <PhysicsTick />
    <SnowGameplayTick />
    <NetworkTick />
    <NetworkEventDrainer />
    {localSpawnPosition && <PlayerRenderer key={localSpawnKey} position={localSpawnPosition} />}
    <SnowballRenderer />
    <GroundRenderer />

    <RemotePlayersRenderer />

    <RigidBody type="fixed" position={[0, -1, -2]}>
      <mesh receiveShadow>
        <planeGeometry args={[10, 10, 1]}/>
        <meshStandardMaterial color={"#ddd"} side={2}/>
      </mesh>
    </RigidBody>
  </>
}
