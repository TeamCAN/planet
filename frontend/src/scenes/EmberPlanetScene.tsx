import { PlayerHitParticles } from '@/features/player/damage/PlayerHitParticles';
import { ObjectColliderStreaming } from '@/features/planet/objects/rendering/ObjectColliderStreaming';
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
import { AutoAttackDrones } from '@/features/progression/AutoAttackDrones';
import WeaponFireFxRenderer from "@/features/weapon/WeaponFireFxRenderer";
import { GrenadeExplosionFxRenderer } from "@/features/weapon/GrenadeExplosionFxRenderer";
import { GrenadeRenderer } from "@/features/weapon/GrenadeRenderer";
import { GrenadeTrajectoryPreview } from "@/features/weapon/components/GrenadeTrajectoryPreview";
import PlayerHeldWeaponRenderer from "@/features/weapon/PlayerHeldWeaponRenderer";
import { EnemySpawner } from "@/features/enemy/EnemySpawner";
import { EnemyProjectileRenderer } from "@/features/enemy/EnemyProjectileRenderer";
import { EnemyWeakPointMarkers } from "@/features/enemy/EnemyWeakPointMarkers";
import { EnemyGameplayTick } from "@/features/enemy/lifecycles/EnemyGameplayTick";
import { EnemyDropItemBridge } from "@/features/enemy/lifecycles/EnemyDropItemBridge";
import { useLocalPlayerSpawn, type LocalPlayerSpawnPlanners } from '@/features/spawn/hooks/useLocalPlayerSpawn';
import { planEmberSpawn } from '@/features/spawn/playerSpawn';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import EmberWind from '@/features/planet/ember/EmberWind';
import EmberLeafWeather from '@/features/planet/ember/EmberLeafWeather';
import { planetSettings } from '@/features/planet/constants';
import PlayerBiomeTracker from '@/features/biome/PlayerBiomeTracker';
import { getEmberTerrainChunks } from '@/features/planet/ember/emberTerrain';
import { getEmberBounceMap } from '@/features/planet/ember/emberTerrain';
import { updatePlanetBounceTexture } from '@/features/graphic/planetBounceTexture';
import Geometry from '@/features/planet/Geometry';
import CloudField from '@/features/cloud/CloudField';
import RearViewRenderer from '@/features/camera/rearView/RearViewRenderer';

const EMBER_SPAWN_PLANNERS: LocalPlayerSpawnPlanners = { spawn: planEmberSpawn, respawn: planEmberSpawn };

export default function EmberPlanetScene() {
  const { position: localSpawnPosition, retainedPosition, sequence } = useLocalPlayerSpawn(true, EMBER_SPAWN_PLANNERS);
  // 서버의 스폰 무적은 첫 transform부터 흐르므로 로딩 화면이 걷힌 뒤에 동기화를 시작한다
  const gameplayRevealed = useLoadingStore(state => state.isTransitionComplete);
  useLayoutEffect(() => {
    updatePlanetBounceTexture(getEmberBounceMap());
    return () => updatePlanetBounceTexture(new Geometry().planetBounceMapData);
  }, []);
  return (
    <ObjectColliderStreaming gameplayScene="EMBER_PLANET">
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
      <AutoAttackDrones />
      <EnemyGameplayTick />
      <NetworkTick active={gameplayRevealed} />
      <NetworkEventDrainer />
      <RearViewRenderer />
      {retainedPosition && <PlayerRenderer position={retainedPosition} spawnSequence={sequence} spawnPending={!localSpawnPosition} />}
      <EmberPlanetWorldRenderer />
      <CloudField radius={planetSettings.radius + 680} opacity={0.23} />
      <PlayerBiomeTracker terrain={getEmberTerrainChunks()} />
      <EnemySpawner />
      <EnemyProjectileRenderer />
      <EnemyWeakPointMarkers />
      <EnemyDropItemBridge />
      <SlimeFragmentRenderer />
      <PlayerHitParticles />
      <PlayerHeldWeaponRenderer />
      <WeaponFireFxRenderer />
      <GrenadeTrajectoryPreview />
      <GrenadeRenderer />
      <GrenadeExplosionFxRenderer />
      <RemotePlayersRenderer />
    </ObjectColliderStreaming>
  );
}
