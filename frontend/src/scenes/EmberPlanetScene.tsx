import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayerRenderer from "@/features/player/RemotePlayerRenderer";
import { CameraSound } from "@/features/audio/CameraSound";
import EmberPlanetWorldRenderer from "@/features/planet/ember/EmberPlanetWorldRenderer";
import { useRemotePlayerStore } from "@/features/player/stores/useRemotePlayerStore";
import { useNetworkStore } from "@/features/network/stores/useNetworkStore";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import WorldTick from "@/global/lifecycles/WorldTick";
import WeaponGameplayTick from "@/features/weapon/lifecycles/WeaponGameplayTick";
import WeaponFireFxRenderer from "@/features/weapon/WeaponFireFxRenderer";
import { GrenadeExplosionFxRenderer } from "@/features/weapon/GrenadeExplosionFxRenderer";
import { GrenadeRenderer } from "@/features/weapon/GrenadeRenderer";
import { GrenadeTrajectoryPreview } from "@/features/weapon/components/GrenadeTrajectoryPreview";
import PlayerHeldWeaponRenderer from "@/features/weapon/PlayerHeldWeaponRenderer";
import { getDefaultPlayerSpawnPosition } from "@/features/spawn/playerSpawn";

const EMBER_PLAYER_SPAWN = getDefaultPlayerSpawnPosition();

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
      <directionalLight
        position={[700, 900, 500]}
        intensity={2.5}
        color="#ffb36b"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.00008}
        shadow-normalBias={0.04}
      />
      <pointLight position={[-280, 180, -320]} intensity={2} color="#ff5d2c" />
      <PlayerRenderer position={EMBER_PLAYER_SPAWN} />
      <EmberPlanetWorldRenderer />
      <PlayerHeldWeaponRenderer />
      <WeaponFireFxRenderer />
      <GrenadeTrajectoryPreview />
      <GrenadeRenderer />
      <GrenadeExplosionFxRenderer />
      {Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId).map(([peerId, transform]) => (
        <RemotePlayerRenderer
          key={peerId}
          peerId={peerId}
          position={transform.position}
          rotation={transform.rotation}
          isProne={transform.isProne}
        />
      ))}
    </>
  );
}
