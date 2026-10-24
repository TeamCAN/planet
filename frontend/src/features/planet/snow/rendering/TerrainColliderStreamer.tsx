import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, TrimeshCollider, type RapierCollider } from '@react-three/rapier';
import { planetSettings } from '@/features/planet/constants';
import type { PlanetColliderTile } from '@/features/planet/planetColliderGeometry';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { COLLISION_GROUPS } from '@/global/constants';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';
import { markLoading } from '@/global/utils/loadingMetrics';
import { isCpuFrameProfilerActive, recordCpuSection } from '@/global/utils/cpuFrameProfiler';

const INITIAL_ACTIVE_DISTANCE = 190;
const RUNTIME_ACTIVE_DISTANCE = 220;
const RUNTIME_RELEASE_DISTANCE = 290;
const STREAM_UPDATE_INTERVAL = 0.2;
const DEFAULT_ANCHOR: [number, number, number] = [0, 1, 0];
const thresholdCache = new WeakMap<readonly PlanetColliderTile[], Map<number, number[]>>();

interface TerrainColliderStreamerProps {
  tiles: readonly PlanetColliderTile[];
  initialAnchor?: readonly [number, number, number];
}

interface UnitDirection {
  x: number;
  y: number;
  z: number;
}

function toUnitDirection(position: readonly number[]): UnitDirection | null {
  const length = Math.hypot(position[0], position[1], position[2]);
  if (!Number.isFinite(length) || length < 1) return null;
  return {
    x: position[0] / length,
    y: position[1] / length,
    z: position[2] / length,
  };
}

function getTileScore(tile: PlanetColliderTile, anchors: readonly UnitDirection[]): number {
  let score = -1;
  for (const anchor of anchors) {
    score = Math.max(
      score,
      tile.centerDirection[0] * anchor.x
        + tile.centerDirection[1] * anchor.y
        + tile.centerDirection[2] * anchor.z,
    );
  }
  return score;
}

function selectTileIds(
  tiles: readonly PlanetColliderTile[],
  anchors: readonly UnitDirection[],
  activeDistance: number,
  sorted = true,
): number[] {
  if (anchors.length === 0 || tiles.length === 0) return [];
  const activeAngle = activeDistance / planetSettings.radius;
  let thresholds = thresholdCache.get(tiles);
  if (!thresholds) { thresholds = new Map(); thresholdCache.set(tiles, thresholds); }
  let values = thresholds.get(activeDistance);
  if (!values) { values = tiles.map(tile => Math.cos(activeAngle + tile.angularRadius)); thresholds.set(activeDistance, values); }
  const selected: { id: number; score: number }[] = [];
  let nearestId = tiles[0].id;
  let nearestScore = -Infinity;
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const score = getTileScore(tile, anchors);
    if (score > nearestScore) { nearestScore = score; nearestId = tile.id; }
    if (score >= values[i]) selected.push({ id: tile.id, score });
  }
  if (sorted) selected.sort((left, right) => right.score - left.score);
  return selected.length > 0 ? selected.map(tile => tile.id) : [nearestId];
}

function PhysicsTerrainTile({
  tile,
  onReady,
}: {
  tile: PlanetColliderTile;
  onReady: (id: number) => void;
}) {
  const queuedRef = useRef(false);
  const handleRef = useCallback((collider: RapierCollider | null) => {
    if (!collider || queuedRef.current) return;
    queuedRef.current = true;
    queueMicrotask(() => onReady(tile.id));
  }, [onReady, tile.id]);

  return (
    <RigidBody type="fixed" colliders={false} collisionGroups={COLLISION_GROUPS.GROUND}>
      <TrimeshCollider
        ref={handleRef}
        args={[tile.vertices, tile.indices]}
        collisionGroups={COLLISION_GROUPS.GROUND}
      />
    </RigidBody>
  );
}

// 플레이어 주변의 정확한 지형 충돌 타일만 Rapier 월드에 유지
export default function TerrainColliderStreamer({
  tiles,
  initialAnchor,
}: TerrainColliderStreamerProps) {
  const tileById = useMemo(() => new Map(tiles.map((tile) => [tile.id, tile])), [tiles]);
  const initialAnchorRef = useRef<readonly [number, number, number] | undefined>(initialAnchor);
  const [mountedIds, setMountedIds] = useState<number[]>([]);
  const mountedSetRef = useRef(new Set<number>());
  const readyIdsRef = useRef(new Set<number>());
  const initialTargetRef = useRef(new Set<number>());
  const initialReadyRef = useRef(new Set<number>());
  const initialCompleteRef = useRef(false);
  const queueRef = useRef<number[]>([]);
  const queuedIdsRef = useRef(new Set<number>());
  const cancelMountRef = useRef<(() => void) | null>(null);
  const cancelBootstrapRef = useRef<(() => void) | null>(null);
  const updateElapsedRef = useRef(0);
  const runtimeAnchorAcquired = useRef(false);
  const lastSelection = useRef<{ tiles: readonly PlanetColliderTile[]; anchors: UnitDirection[]; mounted: number[]; readyCount: number } | null>(null);

  useEffect(() => {
    initialAnchorRef.current = initialAnchor;
  }, [initialAnchor]);

  const mountNext = useCallback(() => {
    if (cancelMountRef.current || queueRef.current.length === 0) return;
    cancelMountRef.current = scheduleLoadingTask(() => {
      cancelMountRef.current = null;
      let id = queueRef.current.shift();
      while (id !== undefined && mountedSetRef.current.has(id)) {
        queuedIdsRef.current.delete(id);
        id = queueRef.current.shift();
      }
      if (id === undefined) return;
      queuedIdsRef.current.delete(id);
      mountedSetRef.current.add(id);
      setMountedIds((current) => [...current, id]);
    });
  }, []);

  const enqueueTiles = useCallback((ids: readonly number[]) => {
    for (const id of ids) {
      if (mountedSetRef.current.has(id) || queuedIdsRef.current.has(id)) continue;
      queuedIdsRef.current.add(id);
      queueRef.current.push(id);
    }
    mountNext();
  }, [mountNext]);

  const handleTileReady = useCallback((id: number) => {
    readyIdsRef.current.add(id);
    if (initialTargetRef.current.has(id)) {
      initialReadyRef.current.add(id);
      const targetCount = initialTargetRef.current.size;
      useLoadingStore.getState().setSceneProgress(initialReadyRef.current.size / targetCount * 100);
      if (initialReadyRef.current.size >= targetCount) {
        initialCompleteRef.current = true;
        markLoading('terrain-colliders-ready');
        useLoadingStore.getState().completeScenePreparation();
      }
    }
    mountNext();
  }, [mountNext]);

  useEffect(() => {
    const queuedIds = queuedIdsRef.current;
    runtimeAnchorAcquired.current = false;
    lastSelection.current = null;
    useLoadingStore.getState().beginScenePreparation();
    cancelBootstrapRef.current = scheduleLoadingTask(() => {
      cancelBootstrapRef.current = null;
      const requestedAnchor = initialAnchorRef.current
        ?? useSpawnStore.getState().physicsAnchor
        ?? DEFAULT_ANCHOR;
      const anchor = toUnitDirection(requestedAnchor) ?? toUnitDirection(DEFAULT_ANCHOR)!;
      const initialIds = selectTileIds(tiles, [anchor], INITIAL_ACTIVE_DISTANCE);
      initialTargetRef.current = new Set(initialIds);
      if (initialIds.length === 0) {
        initialCompleteRef.current = true;
        useLoadingStore.getState().completeScenePreparation();
      } else {
        enqueueTiles(initialIds);
      }
    });

    return () => {
      cancelBootstrapRef.current?.();
      cancelMountRef.current?.();
      cancelBootstrapRef.current = null;
      cancelMountRef.current = null;
      queueRef.current = [];
      queuedIds.clear();
    };
  }, [enqueueTiles, tiles]);

  useFrame((_, delta) => {
    if (!initialCompleteRef.current) return;
    updateElapsedRef.current += delta;
    if (updateElapsedRef.current < STREAM_UPDATE_INTERVAL) return;
    updateElapsedRef.current = 0;
    const profiling = isCpuFrameProfilerActive();
    const startedAt = profiling ? performance.now() : 0;

    const anchors: UnitDirection[] = [];
    const playerPosition = usePlayerStatsStore.getState().position;
    const playerAnchor = toUnitDirection(playerPosition);
    const requestedAnchor = toUnitDirection(
      initialAnchorRef.current ?? useSpawnStore.getState().physicsAnchor,
    );
    if (playerAnchor && useLoadingStore.getState().playerSpawnStatus === 'ready' && (!requestedAnchor || (
      playerAnchor.x * requestedAnchor.x + playerAnchor.y * requestedAnchor.y + playerAnchor.z * requestedAnchor.z
    ) >= Math.cos(INITIAL_ACTIVE_DISTANCE / planetSettings.radius))) runtimeAnchorAcquired.current = true;
    if (playerAnchor) anchors.push(playerAnchor);
    if (!playerAnchor || (!runtimeAnchorAcquired.current && requestedAnchor && (
      playerAnchor.x * requestedAnchor.x
        + playerAnchor.y * requestedAnchor.y
        + playerAnchor.z * requestedAnchor.z
    ) < Math.cos(RUNTIME_RELEASE_DISTANCE / planetSettings.radius))) {
      if (requestedAnchor) anchors.push(requestedAnchor);
    }
    if (anchors.length === 0) anchors.push(toUnitDirection(DEFAULT_ANCHOR)!);
    const previous = lastSelection.current;
    if (previous?.tiles === tiles && previous.mounted === mountedIds && previous.readyCount === readyIdsRef.current.size && anchors.length === previous.anchors.length && anchors.every((anchor, i) => (
      anchor.x === previous.anchors[i].x && anchor.y === previous.anchors[i].y && anchor.z === previous.anchors[i].z
    ))) return;
    lastSelection.current = { tiles, anchors, mounted: mountedIds, readyCount: readyIdsRef.current.size };

    const desiredIds = selectTileIds(tiles, anchors, RUNTIME_ACTIVE_DISTANCE);
    const retainedIds = new Set(selectTileIds(tiles, anchors, RUNTIME_RELEASE_DISTANCE, false));

    // A moving anchor can make queued tiles obsolete before they are mounted. Drop those
    // entries so the one-tile-per-frame queue cannot grow without bounds during fast travel.
    queueRef.current = queueRef.current.filter((id) => retainedIds.has(id));
    queuedIdsRef.current = new Set(queueRef.current);

    const removableIds = mountedIds.filter((id) => (
      readyIdsRef.current.has(id) && !retainedIds.has(id)
    ));
    if (removableIds.length > 0) {
      const removable = new Set(removableIds);
      for (const id of removable) {
        mountedSetRef.current.delete(id);
        readyIdsRef.current.delete(id);
      }
      setMountedIds((current) => current.filter((id) => !removable.has(id)));
    }
    enqueueTiles(desiredIds);
    if (profiling) recordCpuSection('Terrain collider tiles', performance.now() - startedAt);
  });

  return (
    <group name="streaming-terrain-colliders">
      {mountedIds.map((id) => {
        const tile = tileById.get(id);
        return tile
          ? <PhysicsTerrainTile key={id} tile={tile} onReady={handleTileReady} />
          : null;
      })}
    </group>
  );
}
