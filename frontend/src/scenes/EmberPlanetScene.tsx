import { PlayerHitParticles } from '@/features/player/damage/PlayerHitParticles';
import { ObjectColliderStreaming } from '@/features/planet/objects/rendering/ObjectColliderStreaming';
import { SlimeFragmentRenderer } from "@/features/enemy/SlimeFragmentRenderer";
import { useLayoutEffect } from 'react';
import PlayerRenderer from "@/features/player/PlayerRenderer";
import RemotePlayersRenderer from "@/features/player/RemotePlayersRenderer";
import EmberPlanetWorldRenderer from "@/features/planet/ember/EmberPlanetWorldRenderer";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import WorldTick from "@/global/lifecycles/WorldTick";
import WeaponGameplayTick from "@/features/weapon/lifecycles/WeaponGameplayTick";
import { SkillEffects } from '@/features/progression/SkillEffects';
import { ShieldBubbles } from '@/features/progression/ShieldBubbles';
import { AutoAttackDrones } from '@/features/progression/AutoAttackDrones';
import WeaponFireFxRenderer from "@/features/weapon/WeaponFireFxRenderer";
import { GrenadeExplosionFxRenderer } from "@/features/effects/explosion/GrenadeExplosionFxRenderer";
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

export function EmberPlanetGameplaySystems({ active = true, renderPlanet = true, renderBackground = true }: {
  active?: boolean; renderPlanet?: boolean; renderBackground?: boolean;
}) {
  const { position: localSpawnPosition, retainedPosition, sequence } = useLocalPlayerSpawn(active, EMBER_SPAWN_PLANNERS);
  // 서버의 스폰 무적은 첫 transform부터 흐르므로 로딩 화면이 걷힌 뒤에 동기화를 시작한다
  const gameplayRevealed = useLoadingStore(state => state.isTransitionComplete);
  useLayoutEffect(() => {
    updatePlanetBounceTexture(getEmberBounceMap());
    return () => updatePlanetBounceTexture(new Geometry().planetBounceMapData);
  }, []);
  return (
    <>
      {renderBackground && <><color attach="background" args={["#29313b"]} /><fog attach="fog" args={["#c0b398", 70, 380]} /></>}
      {active && <EmberWind />}
      <EmberLeafWeather active={active} />
      <SphericalGravitySystem gravityStrength={9.81} active={active} />
      <WorldTick active={active} />
      <PhysicsTick active={active} />
      {active && <WeaponGameplayTick />}
      <EnemyGameplayTick />
      <group visible={active} userData={{ prepareForGameplay: true }}>
        <SkillEffects active={active} terrain={getEmberTerrainChunks()} />
        <ShieldBubbles active={active} />
        <AutoAttackDrones active={active} />
      </group>
      <NetworkTick active={active && gameplayRevealed} />
      <NetworkEventDrainer active={active && gameplayRevealed} />
      <RearViewRenderer enabled={active} />
      {retainedPosition && <PlayerRenderer active={active} position={retainedPosition} spawnSequence={sequence} spawnPending={!localSpawnPosition} />}
      {renderPlanet && <EmberPlanetWorldRenderer />}
      {renderBackground && <CloudField radius={planetSettings.radius + 680} opacity={0.23} />}
      {active && <PlayerBiomeTracker terrain={getEmberTerrainChunks()} />}
      <EnemySpawner active={active} />
      <EnemyProjectileRenderer />
      <EnemyWeakPointMarkers />
      {active && <EnemyDropItemBridge />}
      <SlimeFragmentRenderer />
      <PlayerHitParticles />
      <PlayerHeldWeaponRenderer />
      <WeaponFireFxRenderer />
      <GrenadeTrajectoryPreview />
      <GrenadeRenderer />
      <GrenadeExplosionFxRenderer />
      <RemotePlayersRenderer gameplayScene="EMBER_PLANET" active={active} />
    </>
  );
}

export default function EmberPlanetScene() {
  return <ObjectColliderStreaming gameplayScene="EMBER_PLANET"><EmberPlanetGameplaySystems /></ObjectColliderStreaming>;
}
