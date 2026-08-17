import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import { CameraSound } from "@/features/audio/CameraSound";
import EmberPlanetWorldRenderer from "@/features/planet/ember/EmberPlanetWorldRenderer";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import { planetSettings } from "@/features/planet/constants";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import WorldTick from "@/global/lifecycles/WorldTick";
import WeaponGameplayTick from "@/features/weapon/lifecycles/WeaponGameplayTick";
import RemoteWeaponFireRenderer from "@/features/weapon/RemoteWeaponFireRenderer";

const EMBER_PLAYER_SPAWN: [number, number, number] = [0, planetSettings.radius + 1.1, 0];

export default function EmberPlanetScene() {
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.playerId);

  return (
    <>
      <color attach="background" args={["#120906"]} />
      <CameraSound soundName="wind" volume={0.8} />
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <PhysicsTick />
      <WeaponGameplayTick />
      <NetworkTick />
      <NetworkEventDrainer />
      <ambientLight intensity={0.7} color="#ffd1a1" />
      <directionalLight position={[700, 900, 500]} intensity={2.5} color="#ffb36b" />
      <pointLight position={[-280, 180, -320]} intensity={2} color="#ff5d2c" />
      <PlayerRenderer position={EMBER_PLAYER_SPAWN} />
      <EmberPlanetWorldRenderer />
      <RemoteWeaponFireRenderer />
      {Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId).map(([peerId, transform]) => (
        <RemotePlayerRenderer
          key={peerId}
          peerId={peerId}
          position={transform.position}
          rotation={transform.rotation}
        />
      ))}
    </>
  );
}
