import { SlimeFragmentRenderer } from "@/features/enemy/SlimeFragmentRenderer";
import { useLayoutEffect } from 'react';
import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayersRenderer from "@/features/player/RemotePlayersRenderer";
import { CameraSound } from "@/features/audio/CameraSound";
import EmberPlanetWorldRenderer from "@/features/planet/ember/EmberPlanetWorldRenderer";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import WorldTick from "@/global/lifecycles/WorldTick";
import WeaponGameplayTick from "@/features/weapon/lifecycles/WeaponGameplayTick";
import { SkillEffects } from '@/features/progression/SkillEffects';
import WeaponFireFxRenderer from "@/features/weapon/WeaponFireFxRenderer";
import { GrenadeExplosionFxRenderer } from "@/features/weapon/GrenadeExplosionFxRenderer";
import { GrenadeRenderer } from "@/features/weapon/GrenadeRenderer";
import { GrenadeTrajectoryPreview } from "@/features/weapon/components/GrenadeTrajectoryPreview";
import PlayerHeldWeaponRenderer from "@/features/weapon/PlayerHeldWeaponRenderer";
import { EnemySpawner } from "@/features/enemy/EnemySpawner";
import { EnemyGameplayTick } from "@/features/enemy/lifecycles/EnemyGameplayTick";
import { EnemyDropItemBridge } from "@/features/enemy/lifecycles/EnemyDropItemBridge";
import { sampleEmberElevation } from '@/features/planet/ember/emberTerrain';
import EmberWind from '@/features/planet/ember/EmberWind';
import EmberLeafWeather from '@/features/planet/ember/EmberLeafWeather';
import { planetSettings } from '@/features/planet/constants';
import PlayerBiomeTracker from '@/features/biome/PlayerBiomeTracker';
import { getEmberTerrainChunks } from '@/features/planet/ember/emberTerrain';
import { getEmberBounceMap } from '@/features/planet/ember/emberTerrain';
import { updatePlanetBounceTexture } from '@/features/graphic/planetBounceTexture';
import Geometry from '@/features/planet/Geometry';
import CloudField from '@/features/cloud/CloudField';

const EMBER_PLAYER_SPAWN = (() => {
  for (let index = 0; index < 256; index++) {
    const y = 1 - 2 * (index + 0.5) / 256;
    const horizontal = Math.sqrt(1 - y * y);
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    const direction: [number, number, number] = [Math.cos(angle) * horizontal, y, Math.sin(angle) * horizontal];
    const elevation = sampleEmberElevation(...direction);
    if (elevation <= planetSettings.seaLevel + 6) continue;
    const surfaceRadius = planetSettings.radius + elevation + 2;
    return direction.map((coordinate) => coordinate * surfaceRadius) as [number, number, number];
  }
  throw new Error('Ember planet has no valid land spawn');
})();

export default function EmberPlanetScene() {
  useLayoutEffect(() => {
    updatePlanetBounceTexture(getEmberBounceMap());
    return () => updatePlanetBounceTexture(new Geometry().planetBounceMapData);
  }, []);
  return (
    <>
      <color attach="background" args={["#29313b"]} />
      <fog attach="fog" args={["#c0b398", 70, 380]} />
      <CameraSound soundName="frozen" volume={0.8} />
      <EmberWind />
      <EmberLeafWeather />
      <SphericalGravitySystem gravityStrength={9.81} />
      <WorldTick />
      <PhysicsTick />
      <WeaponGameplayTick />
      <SkillEffects />
      <EnemyGameplayTick />
      <NetworkTick />
      <NetworkEventDrainer />
      <PlayerRenderer position={EMBER_PLAYER_SPAWN} />
      <EmberPlanetWorldRenderer />
      <CloudField radius={planetSettings.radius + 680} opacity={0.23} />
      <PlayerBiomeTracker terrain={getEmberTerrainChunks()} />
      <EnemySpawner />
      <EnemyDropItemBridge />
      <SlimeFragmentRenderer />
      <PlayerHeldWeaponRenderer />
      <WeaponFireFxRenderer />
      <GrenadeTrajectoryPreview />
      <GrenadeRenderer />
      <GrenadeExplosionFxRenderer />
      <RemotePlayersRenderer />
    </>
  );
}
