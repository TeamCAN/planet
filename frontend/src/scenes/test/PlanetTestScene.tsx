import PlayerRenderer from "@/features/player/PlayerRenderer";
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import SnowyPlanetWorldRenderer from '@/features/planet/snow/rendering/SnowyPlanetWorldRenderer';
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { snowGlobePalette } from "@/features/graphic/visualPalette";
import { CameraSound } from "@/features/audio/CameraSound";
import { useLocalPlayerSpawn } from "@/features/spawn/hooks/useLocalPlayerSpawn";
import SnowGameplayTick from "@/features/snowball/lifecycles/SnowGameplayTick";
import { GlobalWindSystem, LowPolyWeather } from "@/features/weather";
import CloudField from '@/features/cloud/CloudField';
import { planetSettings } from '@/features/planet/constants';

// Test scene for the snowy planet world renderer with basic multiplayer (remote players) support.
export default function PlanetTestScene() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.playerId);
  const { position: localSpawnPosition, key: localSpawnKey } = useLocalPlayerSpawn();
  return <>
    <color attach="background" args={[snowGlobePalette.space]} />
    <CameraSound soundName="wind" volume={1} />
    <SphericalGravitySystem gravityStrength={9.81} />
    <GlobalWindSystem />
    <WorldTick />
    <PhysicsTick />
    <SnowGameplayTick />
    <NetworkTick />
    <NetworkEventDrainer />
    {localSpawnPosition && (
      <PlayerRenderer key={localSpawnKey} position={localSpawnPosition}>
        <SnowballRenderer />
      </PlayerRenderer>
    )}
    <SnowyPlanetWorldRenderer physicsAnchor={localSpawnPosition ?? undefined} />
    <LowPolyWeather />
    <CloudField radius={planetSettings.radius + 680} opacity={0.23} />
    {Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId).map(([peerId, transform]) => (
      <RemotePlayerRenderer
        key={peerId}
        peerId={peerId}
        position={transform.position}
        rotation={transform.rotation}
      />
    ))}
  </>
}
