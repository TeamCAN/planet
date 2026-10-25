import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { planetSettings } from '@/features/planet/constants';
import { TerrainTileIndex, type UnitDirection } from './terrainTileIndex';
import { takeQueuedColliderIds } from './terrainColliderQueue';
import type { PlanetColliderTile } from '@/features/planet/planetColliderGeometry';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { COLLISION_GROUPS } from '@/global/constants';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';
import { markLoading } from '@/global/utils/loadingMetrics';
import { isCpuFrameProfilerActive, recordCpuSection, recordCpuCounter } from '@/global/utils/cpuFrameProfiler';

const INITIAL_ACTIVE_DISTANCE = 190;
const RUNTIME_ACTIVE_DISTANCE = 220;
const RUNTIME_RELEASE_DISTANCE = 290;
const STREAM_UPDATE_INTERVAL = 0.2;
const DEFAULT_ANCHOR: [number, number, number] = [0, 1, 0];


interface TerrainColliderStreamerProps {
  tiles: readonly PlanetColliderTile[];
  initialAnchor?: readonly [number, number, number];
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

function PhysicsTerrainTile({
  tile,
  onReady,
}: {
  tile: PlanetColliderTile;
  onReady: (id: number) => void;
}) {
  const { world, rapier } = useRapier();
  useEffect(() => {
    const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());
    try {
      world.createCollider(rapier.ColliderDesc.trimesh(tile.vertices, tile.indices).setCollisionGroups(COLLISION_GROUPS.GROUND), body);
    } catch (error) { world.removeRigidBody(body); throw error; }
    let mounted = true;
    queueMicrotask(() => { if (mounted) onReady(tile.id); });
    return () => { mounted = false; if (body.isValid()) world.removeRigidBody(body); };
  }, [world, rapier, tile, onReady]);
  return null;
}

// 플레이어 주변의 정확한 지형 충돌 타일만 Rapier 월드에 유지
export default function TerrainColliderStreamer({
  tiles,
  initialAnchor,
}: TerrainColliderStreamerProps) {
  const tileIndex = useMemo(() => new TerrainTileIndex(tiles, planetSettings.radius), [tiles]);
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
      // 최초 준비만 묶어서 처리하고 플레이 중 스트리밍은 한 타일씩 유지
      const limit = initialCompleteRef.current ? 1 : 4;
      const nextIds = takeQueuedColliderIds(queueRef.current, queuedIdsRef.current, mountedSetRef.current, limit);
      if (nextIds.length) setMountedIds((current) => [...current, ...nextIds]);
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
        markLoading('terrain-colliders-ready', { terrainColliderTiles: targetCount });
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
      const initialIds = tileIndex.select([anchor], INITIAL_ACTIVE_DISTANCE);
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
  }, [enqueueTiles, tiles, tileIndex]);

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

    const desiredIds = tileIndex.select(anchors, RUNTIME_ACTIVE_DISTANCE);
    const retainedIds = new Set(tileIndex.select(anchors, RUNTIME_RELEASE_DISTANCE, false));

    recordCpuCounter('Terrain tile candidates', tileIndex.lastCandidates);
    // 고속 이동 시 보존 범위를 벗어난 대기 타일 제거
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
