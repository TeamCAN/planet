import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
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
const UPDATE_INTERVAL_MS = 100;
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
  const scale = useRef<HTMLDivElement>(null);
  const headingText = useRef<HTMLElement>(null);
  const root = useRef<HTMLElement>(null);
  const latestHeading = useRef(0);

  useLayoutEffect(() => {
    if (scale.current) scale.current.style.transform = `translateX(${(state.heading - latestHeading.current) / 180 * 100}%)`;
  }, [state.heading]);

  useEffect(() => {
    let frameId = 0;
    let lastUpdatedAt = 0;
    let continuousHeading = 0;
    let hasHeading = false;
    let scaleHeading = 0;
    let shownDegree = -1;

    const update = (now: number) => {
      frameId = requestAnimationFrame(update);
      if (document.visibilityState === 'hidden') return;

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
      latestHeading.current = heading;
      const nextScaleHeading = Math.floor(heading / 15) * 15;
      if (nextScaleHeading !== scaleHeading) {
        scaleHeading = nextScaleHeading;
        setState(current => ({ ...current, heading: scaleHeading }));
      }
      if (scale.current) scale.current.style.transform = `translateX(${(scaleHeading - heading) / 180 * 100}%)`;
      const degree = Math.round(compassDegrees(heading));
      if (degree !== shownDegree) {
        shownDegree = degree;
        if (headingText.current) headingText.current.textContent = degree.toString().padStart(3, '0');
        root.current?.setAttribute('aria-label', `방향 ${degree}도`);
      }
      if (now - lastUpdatedAt < UPDATE_INTERVAL_MS) return;
      lastUpdatedAt = now;
      const transforms = useRemotePlayerStore.getState().remotePlayers;
      const names = useNameTagStore.getState().nameTags;
      const colors = useNetworkStore.getState().playerColors;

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
          color: getPlayerColor(id, colors),
          distance: Math.round(distance),
          offset: Math.round(THREE.MathUtils.clamp(relativeBearing / HALF_VIEW_DEGREES, -1, 1) * 1000) / 1000,
          edge,
        });
        return visibleMarkers;
      }, []);

      setState(current => current.markers.length === markers.length && markers.every((marker, index) => {
        const previous = current.markers[index];
        return marker.id === previous.id && marker.name === previous.name && marker.color === previous.color
          && marker.distance === previous.distance && marker.offset === previous.offset && marker.edge === previous.edge;
      }) ? current : { ...current, markers });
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
    <section ref={root} className="player-compass" aria-label="방향 0도">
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
      <div ref={scale} className="player-compass__scale" aria-hidden="true">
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
      <div className="player-compass__center" aria-hidden="true"><i /><strong ref={headingText}>000</strong></div>
    </section>
  );
}
