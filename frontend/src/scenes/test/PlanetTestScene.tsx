import PlayerRenderer from "@/features/player/PlayerRenderer";
import { useEffect, useState } from 'react';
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
import { LowPolyWeather } from "@/features/weather";

// Test scene for the snowy planet world renderer with basic multiplayer (remote players) support.
export function PlanetGameplaySystems({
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
  const remotePlayers = useRemotePlayerStore(state => state.remotePlayers);
  const myPeerId = useNetworkStore(state => state.playerId);
  const { position: localSpawnPosition, key: localSpawnKey } = useLocalPlayerSpawn();
  const [coreActive, setCoreActive] = useState(active);
  const [networkActive, setNetworkActive] = useState(active);

  useEffect(() => {
    if (!active) {
      setCoreActive(false);
      setNetworkActive(false);
      return;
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
    {active && <CameraSound soundName="wind" volume={1} />}
    <SphericalGravitySystem gravityStrength={9.81} active={coreActive} />
    <WorldTick active={coreActive} />
    <PhysicsTick active={coreActive} />
    <NetworkTick active={networkActive} />
    <NetworkEventDrainer active={networkActive} />
    {localSpawnPosition && (
      <PlayerRenderer key={localSpawnKey} position={localSpawnPosition} active={active}>
        <SnowballRenderer />
      </PlayerRenderer>
    )}
    {renderPlanet && <SnowyPlanetWorldRenderer physicsAnchor={localSpawnPosition ?? undefined} />}
    {renderWeather && active && <DeferredWeather deferred={deferWeather} />}
    <group visible={active}>
      {Object.entries(remotePlayers).filter(([peerId]) => peerId !== myPeerId).map(([peerId, transform]) => (
        <RemotePlayerRenderer
          key={peerId}
          peerId={peerId}
          position={transform.position}
          rotation={transform.rotation}
        />
      ))}
    </group>
  </>
}

function DeferredWeather({ deferred }: { deferred: boolean }) {
  const [ready, setReady] = useState(!deferred);
  useEffect(() => {
    if (!deferred) {
      setReady(true);
      return;
    }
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
  return ready ? <LowPolyWeather /> : null;
}

export default function PlanetTestScene() {
  return <PlanetGameplaySystems />;
}
