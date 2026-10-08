import PlayerRenderer from "@/features/player/PlayerRenderer";
import { useEffect, useState } from 'react';
import WorldTick from "@/global/lifecycles/WorldTick";
import SphericalGravitySystem from "@/features/gravity/SphericalGravitySystem";
import SnowyPlanetWorldRenderer from '@/features/planet/snow/rendering/SnowyPlanetWorldRenderer';
import SnowballRenderer from "@/features/snowball/SnowballRenderer";
import NetworkTick from "@/global/lifecycles/NetworkTick";
import NetworkEventDrainer from "@/global/lifecycles/NetworkEventDrainer";
import RemotePlayersRenderer from "@/features/player/RemotePlayersRenderer";
import SnowballDummy from '@/features/snowball/debug/SnowballDummy';
import PhysicsTick from "@/global/lifecycles/PhysicsTick";
import { snowGlobePalette } from "@/features/graphic/visualPalette";
import { CameraSound } from "@/features/audio/CameraSound";
import { useLocalPlayerSpawn, type LocalPlayerSpawnPlanners } from "@/features/spawn/hooks/useLocalPlayerSpawn";
import { planSnowRespawn } from "@/features/spawn/playerSpawn";
import SnowGameplayTick from "@/features/snowball/lifecycles/SnowGameplayTick";
import { GlobalWindSystem, LowPolyWeather } from "@/features/weather";
import CloudField from '@/features/cloud/CloudField';
import { ItemField } from '@/features/items/components/ItemField';
import { planetSettings } from '@/features/planet/constants';

const SNOW_SPAWN_PLANNERS: LocalPlayerSpawnPlanners = { respawn: planSnowRespawn };

// 눈 행성 플레이 시스템과 멀티플레이어 렌더링 구성
export function SnowPlanetGameplaySystems({
  renderPlanet = true,
  renderBackground = true,
  renderWeather = true,
  deferWeather = false,
  active = true,
}: {
  renderPlanet?: boolean;
  renderBackground?: boolean;
  renderWeather?: boolean;
  deferWeather?: boolean;
  active?: boolean;
}) {
  const { position: localSpawnPosition, key: localSpawnKey } = useLocalPlayerSpawn(active, SNOW_SPAWN_PLANNERS);
  const [coreActive, setCoreActive] = useState(active);
  const [networkActive, setNetworkActive] = useState(active);

  useEffect(() => {
    if (!active) {
      const resetFrame = requestAnimationFrame(() => {
        setCoreActive(false);
        setNetworkActive(false);
      });
      return () => cancelAnimationFrame(resetFrame);
    }
    let coreFrame = 0;
    let networkFrame = 0;
    coreFrame = requestAnimationFrame(() => {
      setCoreActive(true);
      networkFrame = requestAnimationFrame(() => setNetworkActive(true));
    });
    return () => {
      cancelAnimationFrame(coreFrame);
      cancelAnimationFrame(networkFrame);
    };
  }, [active]);

  return <>
    {renderBackground && <color attach="background" args={[snowGlobePalette.space]} />}
    {active && <CameraSound soundName="frozen" volume={1} />}
    <SphericalGravitySystem gravityStrength={9.81} active={coreActive} />
    {coreActive && <GlobalWindSystem />}
    <WorldTick active={coreActive} />
    <PhysicsTick active={coreActive} />
    {coreActive && <SnowGameplayTick />}
    <NetworkTick active={networkActive} />
    <NetworkEventDrainer active={networkActive} />
    {localSpawnPosition && (
      <PlayerRenderer key={localSpawnKey} position={localSpawnPosition} active={active}>
        <SnowballRenderer />
      </PlayerRenderer>
    )}
    {renderPlanet && <SnowyPlanetWorldRenderer physicsAnchor={localSpawnPosition ?? undefined} />}
    <ItemField active={active} />
    {renderWeather && active && <DeferredWeather deferred={deferWeather} />}
    {renderWeather && <CloudField radius={planetSettings.radius + 680} opacity={0.23} />}
    {networkActive && <RemotePlayersRenderer />}
    {active && <SnowballDummy />}
  </>
}

function DeferredWeather({ deferred }: { deferred: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!deferred) return;
    let timeout = 0;
    let idle = 0;
    timeout = window.setTimeout(() => {
      if ('requestIdleCallback' in window) {
        idle = window.requestIdleCallback(() => setReady(true), { timeout: 1800 });
      } else {
        setReady(true);
      }
    }, 900);
    return () => {
      window.clearTimeout(timeout);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [deferred]);
  return !deferred || ready ? <LowPolyWeather /> : null;
}

export default function SnowPlanetScene() {
  return <SnowPlanetGameplaySystems />;
}
