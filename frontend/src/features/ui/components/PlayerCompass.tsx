import { useEffect, useState, type CSSProperties } from 'react';
import * as THREE from 'three';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useNameTagStore } from '@/features/nameTag/stores/useNameTagStore';
import { getPlayerColor } from '@/features/player/playerColor';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { remoteInterpolatedPositions } from '@/features/player/remotePlayerRegistry';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useRemotePlayerStore } from '@/features/player/stores/useRemotePlayerStore';
import '@/features/ui/styles/player-compass.css';

const HALF_VIEW_DEGREES = 90;
const MAX_PLAYER_DISTANCE = 500;
const UPDATE_INTERVAL_MS = 16;
const CARDINALS: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

type CompassMarker = {
  id: string;
  name: string;
  color: string;
  distance: number;
  offset: number;
  edge: -1 | 0 | 1;
};

type CompassState = { heading: number; markers: CompassMarker[] };

const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const north = new THREE.Vector3();
const east = new THREE.Vector3();
const targetDirection = new THREE.Vector3();
const localPosition = new THREE.Vector3();
const remotePosition = new THREE.Vector3();

const normalizeDegrees = (degrees: number) => ((degrees + 180) % 360 + 360) % 360 - 180;
const compassDegrees = (degrees: number) => ((degrees % 360) + 360) % 360;

function bearingOf(direction: THREE.Vector3) {
  return THREE.MathUtils.radToDeg(Math.atan2(direction.dot(east), direction.dot(north)));
}

export default function PlayerCompass() {
  const [state, setState] = useState<CompassState>({ heading: 0, markers: [] });

  useEffect(() => {
    let frameId = 0;
    let lastUpdatedAt = 0;
    let continuousHeading = 0;
    let hasHeading = false;

    const update = (now: number) => {
      frameId = requestAnimationFrame(update);
      if (now - lastUpdatedAt < UPDATE_INTERVAL_MS) return;
      lastUpdatedAt = now;

      const cameraState = useCameraStore.getState();
      const camera = cameraState.isDebugCamera
        ? cameraState.debugCameraRef ?? cameraState.basicCameraRef
        : cameraState.basicCameraRef;
      if (!camera) return;

      localPosition.fromArray(usePlayerStatsStore.getState().position);
      if (localPosition.lengthSq() < 0.000001) return;

      up.copy(localPosition).normalize();
      north.set(0, 0, 1).projectOnPlane(up);
      if (north.lengthSq() < 0.000001) north.set(1, 0, 0).projectOnPlane(up);
      north.normalize();
      east.crossVectors(north, up).normalize();

      camera.getWorldDirection(forward).projectOnPlane(up);
      if (forward.lengthSq() < 0.000001) return;
      forward.normalize();
      const measuredHeading = bearingOf(forward);
      if (!hasHeading) {
        continuousHeading = measuredHeading;
        hasHeading = true;
      } else {
        continuousHeading += normalizeDegrees(measuredHeading - compassDegrees(continuousHeading));
      }
      const heading = continuousHeading;
      const transforms = useRemotePlayerStore.getState().remotePlayers;
      const names = useNameTagStore.getState().nameTags;

      const markers = Object.entries(transforms).reduce<CompassMarker[]>((visibleMarkers, [id, transform]) => {
        const interpolated = remoteInterpolatedPositions.get(id);
        if (interpolated) remotePosition.copy(interpolated);
        else remotePosition.set(transform.position.x, transform.position.y, transform.position.z);

        const distance = localPosition.distanceTo(remotePosition);
        if (distance > MAX_PLAYER_DISTANCE) return visibleMarkers;

        targetDirection.copy(remotePosition).normalize().projectOnPlane(up);
        const relativeBearing = targetDirection.lengthSq() < 0.000001
          ? 0
          : normalizeDegrees(bearingOf(targetDirection.normalize()) - heading);
        const edge: -1 | 0 | 1 = relativeBearing < -HALF_VIEW_DEGREES
          ? -1
          : relativeBearing > HALF_VIEW_DEGREES ? 1 : 0;

        visibleMarkers.push({
          id,
          name: names[id]?.displayName ?? id.slice(0, 8),
          color: getPlayerColor(id, useNetworkStore.getState().playerColors),
          distance,
          offset: THREE.MathUtils.clamp(relativeBearing / HALF_VIEW_DEGREES, -1, 1),
          edge,
        });
        return visibleMarkers;
      }, []);

      setState({ heading, markers });
    };

    frameId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frameId);
  }, []);

  const firstTick = Math.floor((state.heading - HALF_VIEW_DEGREES) / 15) * 15;
  const ticks = Array.from({ length: 13 }, (_, index) => {
    const rawDegrees = firstTick + index * 15;
    const degrees = Math.round(compassDegrees(rawDegrees));
    const offset = normalizeDegrees(rawDegrees - state.heading) / HALF_VIEW_DEGREES;
    return { rawDegrees, degrees, offset, label: CARDINALS[degrees] ?? (degrees % 30 === 0 ? degrees : '') };
  });

  return (
    <section className="player-compass" aria-label={`방향 ${Math.round(compassDegrees(state.heading))}도`}>
      <div className="player-compass__markers" aria-label="다른 플레이어 방향">
        {state.markers.map((marker) => (
          <div
            className={`player-compass__marker${marker.edge ? ' is-edge' : ''}`}
            key={marker.id}
            style={{ '--marker-position': `${50 + marker.offset * 48}%`, '--player-color': marker.color } as CSSProperties}
            title={`${marker.name} · ${Math.round(marker.distance)}m`}
          >
            <span>{marker.edge < 0 ? '‹' : marker.edge > 0 ? '›' : ''}</span>
            <i />
            {!marker.edge && <small>{marker.name}<em>{Math.round(marker.distance)}m</em></small>}
          </div>
        ))}
      </div>
      <div className="player-compass__scale" aria-hidden="true">
        {ticks.map((tick) => (
          <span
            className={`player-compass__tick${CARDINALS[tick.degrees] ? ' is-cardinal' : ''}`}
            key={tick.rawDegrees}
            style={{ left: `${50 + tick.offset * 50}%` }}
          >
            <i />
            <b>{tick.label}</b>
          </span>
        ))}
      </div>
      <div className="player-compass__center" aria-hidden="true"><i /><strong>{Math.round(compassDegrees(state.heading)).toString().padStart(3, '0')}</strong></div>
    </section>
  );
}
