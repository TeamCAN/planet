import { projectedLodScale, selectSnowLod } from './screenSpaceLod';
import { isObjectHierarchyVisible } from '@/global/utils/objectHierarchyVisible';
import * as THREE from 'three';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { useFrame } from '@react-three/fiber';
import {
    getSnowShellSubchunk,
    getSnowShellSubchunkCacheKey,
    isSnowShellSubchunkCached,
    putSnowShellSubchunkPayload,
    trimSnowShellSubchunkCache,
} from '../geometry/SnowGeometry';
import { ICOSAHEDRON_FACE_COUNT, getChunkCorners, getIcosphereSubchunkCoords } from '../geometry/IndexedIcosahedron';
import type { SnowSubchunkWorkerRequest, SnowSubchunkWorkerResponse } from '../geometry/snowSubchunk.worker';
import { snowShellSettings } from '../config/constants';
import { SnowSurfaceMaterial } from '@/features/graphic/materials/SnowSurfaceMaterial';
import { planetSettings } from '@/features/planet/constants';
import { snowGlobePalette } from '@/features/graphic/visualPalette';
import { useCullableGeometry } from '@/features/planet/hooks/useCullableObject';
import {
    CULLING_PREPARE_FRAME_PRIORITY,
    PLANET_VISIBILITY_MAX_STALE_MS,
    PLANET_VISIBILITY_MOVE_DISTANCE_SQ,
} from '@/features/planet/culling/PlanetCullingRoot';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useSpawnStore } from '@/features/spawn/stores/useSpawnStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { usePlayerStatsStore } from '@/features/player/stores/usePlayerStatsStore';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';
import { readPreparedSnowLods } from '../geometry/snowLodPreparation';
import { useProgressiveMeshCount } from '@/features/planet/hooks/useProgressiveMeshCount';
import { isCpuFrameProfilerActive, recordCpuCounter, recordCpuSection, setCpuGauge } from '@/global/utils/cpuFrameProfiler';
import { useTexture } from '@react-three/drei';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';
import { markLoading } from '@/global/utils/loadingMetrics';
import {
    getSnowImpactHillExtent,
    useSnowImpactHillStore,
} from '../impact/SnowImpactHillStore';

const PLANET_OCCLUDER_RADIUS = planetSettings.radius + planetSettings.seaLevel;

const MAIN_SUBDIVISIONS = 3;
const SUBCHUNKS_PER_FACE = getIcosphereSubchunkCoords(MAIN_SUBDIVISIONS).length;
const BATCH_SNOW_FACES = typeof window === 'undefined'
    || new URLSearchParams(window.location.search).get('snowShellBatch') !== 'off';
const countSnowShellDraw = () => recordCpuCounter('Snow shell draws', 1);
const NEAR_DETAIL = 512;
const NEAR_DETAIL_DISTANCE = 100; // near 범위
const NEAR_DETAIL_RELEASE_DISTANCE = 220; // near 해제 범위
const NEAR_DETAIL_PRELOAD_DISTANCE = 180; // 캐싱 범위
const MAX_NEAR_DETAIL_CHUNKS = 6; // near 최대 subchunk 수
const MAX_RETAINED_NEAR_DETAIL_CHUNKS = 4;
const MAX_NEAR_DETAIL_PRELOAD_CHUNKS = 8; // near 캐싱 최대 subchunk 수
const MAX_NEAR_DETAIL_CACHE_BYTES = 64 * 1024 * 1024;

interface SnowShellLod {
    detail: number;
    maxCameraDistance: number;
}

const SNOW_SHELL_LODS: SnowShellLod[] = [
    { detail: 64, maxCameraDistance: 360 },
    { detail: 32, maxCameraDistance: 720 },
    { detail: 16, maxCameraDistance: 900 },
];

interface SubchunkBounds {
    center: THREE.Vector3;
    angularRadius: number;
}

interface SnowShellSubchunkDescriptor {
    id: string;
    chunkId: number;
    subJ: number;
    subK: number;
    subdivisions: number;
    bounds: SubchunkBounds;
}

interface SnowShellSubchunkMeshProps {
    readonly descriptor: SnowShellSubchunkDescriptor;
    readonly descriptorIndex: number;
    readonly geometry: THREE.BufferGeometry;
    readonly cullingGeometry: THREE.BufferGeometry;
    readonly material: THREE.Material;
    readonly setMeshRef: (index: number, mesh: THREE.Mesh | null) => void;
    readonly enabledRefs: MutableRefObject<boolean[]>;
}

function SnowShellSubchunkMesh({
    descriptor,
    descriptorIndex,
    geometry,
    cullingGeometry,
    material,
    setMeshRef,
    enabledRefs,
}: SnowShellSubchunkMeshProps) {
    const meshRef = useRef<THREE.Mesh>(null);
    const isEnabled = useCallback(
        () => enabledRefs.current[descriptorIndex] ?? false,
        [descriptorIndex, enabledRefs],
    );
    useCullableGeometry(meshRef, cullingGeometry, {
        insideBehavior: 'hide',
        isEnabled,
        frustumCulling: true,
    });

    return (
        <mesh
            matrixAutoUpdate={false}
            ref={(mesh) => {
                meshRef.current = mesh;
                mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                setMeshRef(descriptorIndex, mesh);
            }}
            geometry={geometry}
            material={material}
            userData={{
                chunkId: descriptor.chunkId,
                snowShellSubchunk: descriptor.id,
            }}
            renderOrder={1}
            receiveShadow
            castShadow={false}
            onBeforeRender={countSnowShellDraw}
            visible={false}
        />
    );
}

function SnowShellFaceMesh({
    faceIndex,
    geometry,
    cullingGeometry,
    material,
    setMeshRef,
    enabledRefs,
}: {
    readonly faceIndex: number;
    readonly geometry: THREE.BufferGeometry;
    readonly cullingGeometry: THREE.BufferGeometry;
    readonly material: THREE.Material;
    readonly setMeshRef: (index: number, mesh: THREE.Mesh | null) => void;
    readonly enabledRefs: MutableRefObject<boolean[]>;
}) {
    const meshRef = useRef<THREE.Mesh>(null);
    const isEnabled = useCallback(
        () => enabledRefs.current[faceIndex] ?? false,
        [enabledRefs, faceIndex],
    );
    useCullableGeometry(meshRef, cullingGeometry, {
        insideBehavior: 'hide',
        isEnabled,
        frustumCulling: true,
    });

    return (
        <mesh
            matrixAutoUpdate={false}
            ref={(mesh) => {
                meshRef.current = mesh;
                mesh?.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
                setMeshRef(faceIndex, mesh);
            }}
            geometry={geometry}
            material={material}
            renderOrder={1}
            receiveShadow
            castShadow={false}
            onBeforeRender={countSnowShellDraw}
            visible={false}
        />
    );
}

export default function SnowShellRenderer() {
    const [ready, setReady] = useState(false);
    useEffect(() => {
        useTexture.preload('/assets/textures/snow/snow-surface.png');
        return scheduleLoadingTask(() => setReady(true));
    }, []);

    if (!ready) return null;

    return <Suspense fallback={null}><PreparedSnowShell /></Suspense>;
}

function PreparedSnowShell() {
    const isGameplay = useSceneStore((state) => state.currentScene === 'PLANET');
    const landingPlanned = useSpawnStore((state) => state.landingPosition !== null);
    const landingReady = useEntryUiStore((state) => state.resourcesReady);
    const prepareCloseLods = isGameplay || landingPlanned || landingReady;
    const [closeLodsReady, setCloseLodsReady] = useState(false);
    useEffect(() => {
        if (!prepareCloseLods) return;
        let cancelled = false;
        const prepare = async () => {
            try { readPreparedSnowLods([64, 32, 16], MAIN_SUBDIVISIONS); }
            catch (pending: unknown) {
                if (!(pending instanceof Promise)) throw pending;
                await pending;
            }
            if (cancelled) return;
            markLoading('close-lods-ready');
            setCloseLodsReady(true);
        };
        void prepare().catch((error: unknown) => console.error('근거리 눈 준비 실패', error));
        return () => { cancelled = true; };
    }, [prepareCloseLods]);
    const prepared = prepareCloseLods && closeLodsReady;
    // 근거리 LOD 대기 중에도 기존 프리뷰 눈 메시 유지
    readPreparedSnowLods(prepared ? [64, 32, 16] : [16], MAIN_SUBDIVISIONS);
    return <SnowShellMeshes prepareCloseLods={prepared} />;
}

function SnowShellMeshes({ prepareCloseLods }: { prepareCloseLods: boolean }) {
    const rootRef = useRef<THREE.Group>(null);
    const impactHills = useSnowImpactHillStore((state) => state.hills);
    const loadedSnowTexture = useTexture('/assets/textures/snow/snow-surface.png');
    const snowTexture = useMemo(() => {
        const texture = loadedSnowTexture.clone();
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.MirroredRepeatWrapping;
        texture.wrapT = THREE.MirroredRepeatWrapping;
        texture.needsUpdate = true;
        return texture;
    }, [loadedSnowTexture]);
    const mainDescriptors = useMemo(
        () => createSubchunkDescriptors(MAIN_SUBDIVISIONS),
        [],
    );

    const meshCount = useProgressiveMeshCount(mainDescriptors.length);
    const lodSets = useMemo(
        // 원거리 프리뷰에 필요한 LOD만 먼저 생성하고 근거리 LOD는 착륙 준비로 지연
        () => (prepareCloseLods ? SNOW_SHELL_LODS : SNOW_SHELL_LODS.slice(-1)).map((lod) => ({
            ...lod,
            geometries: mainDescriptors.map((descriptor) => (
                getSnowShellSubchunk(
                    { detail: lod.detail, ...snowShellSettings },
                    descriptor.chunkId,
                    descriptor.subdivisions,
                    descriptor.subJ,
                    descriptor.subK,
                )
            )),
        })),
        [mainDescriptors, prepareCloseLods],
    );
    const faceLodGeometries = useMemo(() => BATCH_SNOW_FACES ? lodSets.slice(1).map((lod) =>
        Array.from({ length: ICOSAHEDRON_FACE_COUNT }, (_, faceIndex) => {
            const start = faceIndex * SUBCHUNKS_PER_FACE;
            const merged = mergeGeometries(lod.geometries.slice(start, start + SUBCHUNKS_PER_FACE), false);
            if (!merged) throw new Error(`눈 셸 면 병합 실패: ${faceIndex}`);
            merged.computeBoundingSphere();
            return merged;
        }),
    ) : [], [lodSets]);
    useEffect(() => () => {
        for (const geometries of faceLodGeometries) {
            for (const geometry of geometries) geometry.dispose();
        }
    }, [faceLodGeometries]);
    const cullingChunks = useMemo(
        () => lodSets[0].geometries,
        [lodSets],
    );
    const actualSubchunkBounds = useMemo(
        () => cullingChunks.map(getGeometryAngularBounds),
        [cullingChunks],
    );

    const material = useMemo(
        () => new SnowSurfaceMaterial({
            snowColor: snowGlobePalette.snow,
            roughness: 0.95,
            metalness: 0.0,
            flatShading: false,
            snowTexture,
            snowTextureScale: 0.035,
            maxSnowHeight: snowShellSettings.maxSnowHeight,
            // Carve the shell below the terrain to expose bare ground along the trail.
            carveDepth: snowShellSettings.carveDepth,
            // Show the inner wall too when the camera is inside a trail
            side: THREE.FrontSide,
        }),
        [snowTexture],
    );
    useEffect(() => () => {
        material.dispose();
        snowTexture.dispose();
    }, [material, snowTexture]);
    useEffect(() => {
        material.setImpactHills(impactHills);
    }, [impactHills, material]);
    const impactedDescriptorIndices = useMemo(() => {
        const indices = new Set<number>();
        for (const hill of impactHills) {
            const hillRadius = hill.position.length();
            if (hillRadius <= 1e-6) continue;
            const direction = hill.position.clone().multiplyScalar(1 / hillRadius);
            const angularExtent = Math.asin(Math.min(1, getSnowImpactHillExtent(hill) / hillRadius));
            for (let index = 0; index < mainDescriptors.length; index++) {
                const bounds = actualSubchunkBounds[index];
                if (angleBetweenUnit(direction, bounds.center) <= bounds.angularRadius + angularExtent) {
                    indices.add(index);
                }
            }
        }
        return indices;
    }, [actualSubchunkBounds, impactHills, mainDescriptors.length]);
    const mainRefs = useRef<(THREE.Mesh | null)[]>([]);
    const cullingEnabledRefs = useRef<boolean[]>([]);
    const faceRefs = useRef<(THREE.Mesh | null)[]>([]);
    const faceEnabledRefs = useRef<boolean[]>([]);
    const lodDirtyRef = useRef(true);
    const setMainRef = useCallback((index: number, mesh: THREE.Mesh | null) => {
        mainRefs.current[index] = mesh;
        lodDirtyRef.current = true;
    }, []);
    const setFaceRef = useCallback((index: number, mesh: THREE.Mesh | null) => {
        faceRefs.current[index] = mesh;
        lodDirtyRef.current = true;
    }, []);
    const lodPositionRef = useRef(new THREE.Vector3());
    const lastLodPositionRef = useRef(new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0));
    const lastLodUsedPlayerRef = useRef(false);
    const lastLodUpdateRef = useRef(0);
    const lastViewWorldMatrixRef = useRef(new THREE.Matrix4().makeScale(0, 0, 0));
    const lastViewProjectionRef = useRef(new THREE.Matrix4().makeScale(0, 0, 0));
    const viewFrustumRef = useRef(new THREE.Frustum());
    const viewProjectionRef = useRef(new THREE.Matrix4());
    const viewSphereRef = useRef(new THREE.Sphere());
    const lodDistancesRef = useRef<number[]>([]);
    const lodIndicesRef = useRef<number[]>([]);
    const lastViewportHeight = useRef(0);
    const activeNearIdsRef = useRef(new Set<string>());
    const nearReadyKeysRef = useRef(new Set<string>());
    const nearPendingKeysRef = useRef(new Set<string>());
    const nearPendingDescriptorsRef = useRef(new Map<string, SnowShellSubchunkDescriptor>());
    const nearInFlightKeysRef = useRef(new Set<string>());
    const nearProtectedCacheKeysRef = useRef(new Set<string>());
    const nearWorkerRef = useRef<Worker | null>(null);
    const nearWorkerBusyRef = useRef(false);
    const nearRequestSeqRef = useRef(0);

    useEffect(() => {
        lodDirtyRef.current = true;
    }, [lodSets, actualSubchunkBounds, impactedDescriptorIndices, meshCount]);

    useEffect(() => {
        if (!prepareCloseLods) return;
        const worker = new Worker(new URL('../geometry/snowSubchunk.worker.ts', import.meta.url), { type: 'module' });
        const inFlightKeys = nearInFlightKeysRef.current;
        nearWorkerRef.current = worker;

        worker.onmessage = (event: MessageEvent<SnowSubchunkWorkerResponse>) => {
            const response = event.data;
            lodDirtyRef.current = true;
            nearWorkerBusyRef.current = false;
            inFlightKeys.delete(response.descriptorId);

            if (response.payload) {
                putSnowShellSubchunkPayload(response.key, response.payload);
                nearReadyKeysRef.current.add(response.descriptorId);
                trimSnowShellSubchunkCache(
                    MAX_NEAR_DETAIL_CACHE_BYTES,
                    NEAR_DETAIL,
                    nearProtectedCacheKeysRef.current,
                );
            } else {
                console.warn('[SnowShell] worker failed to build near detail', response);
            }

            scheduleNearDetailBuild(
                nearPendingKeysRef.current,
                nearPendingDescriptorsRef.current,
                nearInFlightKeysRef.current,
                nearWorkerRef,
                nearWorkerBusyRef,
                nearRequestSeqRef,
            );
        };
        worker.onerror = (event) => {
            console.warn('[SnowShell] worker error', event.message);
            nearWorkerBusyRef.current = false;
            inFlightKeys.clear();
        };

        return () => {
            worker.terminate();
            nearWorkerRef.current = null;
            nearWorkerBusyRef.current = false;
            inFlightKeys.clear();
        };
    }, [prepareCloseLods]);

    const debugLoggedRef = useRef(0);
    useFrame(({ camera, size }) => {
        if (!rootRef.current || !isObjectHierarchyVisible(rootRef.current)) {
            lodDirtyRef.current = true;
            return;
        }
        const { debugCamera, showCulling } = useLevaRuntimeStore.getState();
        const basicCamera = useCameraStore.getState().basicCameraRef;
        const viewCamera = debugCamera && showCulling && basicCamera ? basicCamera : camera;
        viewCamera.updateWorldMatrix(true, false);
        const lodPosition = lodPositionRef.current;
        const playerPosition = usePlayerStatsStore.getState().position;
        const isGameplay = useSceneStore.getState().currentScene === 'PLANET';
        const usePlayerPosition = isGameplay
            && playerPosition.every(Number.isFinite)
            && playerPosition[0] ** 2 + playerPosition[1] ** 2 + playerPosition[2] ** 2 > 1;
        if (usePlayerPosition) lodPosition.set(...playerPosition);
        else camera.getWorldPosition(lodPosition);
        const coordinateRoot = mainRefs.current[0]?.parent;
        if (coordinateRoot) {
            coordinateRoot.updateWorldMatrix(true, false);
            coordinateRoot.worldToLocal(lodPosition);
        }
        const now = performance.now();
        if (!lodDirtyRef.current
            && lastLodUsedPlayerRef.current === usePlayerPosition
            && lastViewWorldMatrixRef.current.equals(viewCamera.matrixWorld)
            && lastViewProjectionRef.current.equals(viewCamera.projectionMatrix)
            && lastViewportHeight.current === size.height
            && now - lastLodUpdateRef.current < PLANET_VISIBILITY_MAX_STALE_MS
            && lastLodPositionRef.current.distanceToSquared(lodPosition) < PLANET_VISIBILITY_MOVE_DISTANCE_SQ) return;
        const profiling = isCpuFrameProfilerActive();
        const lodStartedAt = profiling ? performance.now() : 0;
        lastLodPositionRef.current.copy(lodPosition);
        lastViewWorldMatrixRef.current.copy(viewCamera.matrixWorld);
        lastViewProjectionRef.current.copy(viewCamera.projectionMatrix);
        lastViewportHeight.current = size.height;
        lastLodUsedPlayerRef.current = usePlayerPosition;
        lastLodUpdateRef.current = now;
        lodDirtyRef.current = false;
        viewFrustumRef.current.setFromProjectionMatrix(
            viewProjectionRef.current.multiplyMatrices(viewCamera.projectionMatrix, viewCamera.matrixWorldInverse),
            viewCamera.coordinateSystem,
            viewCamera.reversedDepth,
        );
        const referenceRadius = lodPosition.length();
        if (referenceRadius > 1e-6) lodPosition.multiplyScalar(1 / referenceRadius);

        const lodDistances = lodDistancesRef.current;
        const nearCandidates: Array<{ descriptorIndex: number; distance: number }> = [];
        for (let descriptorIndex = 0; descriptorIndex < mainDescriptors.length; descriptorIndex++) {
            const lodDistance = getSubchunkLodDistance(
                referenceRadius,
                lodPosition,
                actualSubchunkBounds[descriptorIndex],
            );
            lodDistances[descriptorIndex] = lodDistance;

            if (lodDistance <= NEAR_DETAIL_RELEASE_DISTANCE) {
                nearCandidates.push({ descriptorIndex, distance: lodDistance });
            }
        }
        nearCandidates.sort((a, b) => a.distance - b.distance);
        const impactedCandidates = [...impactedDescriptorIndices]
            .map((descriptorIndex) => ({ descriptorIndex, distance: lodDistances[descriptorIndex] }))
            .sort((a, b) => a.distance - b.distance);
        const preloadDescriptorIndices = new Set<number>();
        for (const { descriptorIndex, distance } of [...nearCandidates, ...impactedCandidates]) {
            if (preloadDescriptorIndices.size >= MAX_NEAR_DETAIL_PRELOAD_CHUNKS) break;
            if (distance > NEAR_DETAIL_PRELOAD_DISTANCE) continue;
            preloadDescriptorIndices.add(descriptorIndex);
        }
        const preloadDescriptors = [...preloadDescriptorIndices]
            .map((descriptorIndex) => mainDescriptors[descriptorIndex]);
        syncNearDetailBuildQueue(
            preloadDescriptors,
            nearPendingKeysRef.current,
            nearPendingDescriptorsRef.current,
            nearReadyKeysRef.current,
            nearInFlightKeysRef.current,
            nearWorkerRef,
            nearWorkerBusyRef,
            nearRequestSeqRef,
        );

        const previousActiveNearIds = activeNearIdsRef.current;
        const promotedNearIds = new Set<string>();
        const releasedNearIds = new Set<string>();

        for (const { descriptorIndex, distance } of nearCandidates) {
            if (promotedNearIds.size >= MAX_NEAR_DETAIL_CHUNKS) break;
            if (distance > NEAR_DETAIL_DISTANCE) continue;
            const descriptor = mainDescriptors[descriptorIndex];
            if (!isNearDetailReady(descriptor, nearReadyKeysRef.current)) continue;
            promotedNearIds.add(descriptor.id);
        }

        for (const { descriptorIndex, distance } of impactedCandidates) {
            if (promotedNearIds.size >= MAX_NEAR_DETAIL_CHUNKS) break;
            if (distance > NEAR_DETAIL_PRELOAD_DISTANCE) continue;
            const descriptor = mainDescriptors[descriptorIndex];
            if (!isNearDetailReady(descriptor, nearReadyKeysRef.current)) continue;
            promotedNearIds.add(descriptor.id);
        }

        for (const { descriptorIndex, distance } of nearCandidates) {
            if (releasedNearIds.size >= MAX_RETAINED_NEAR_DETAIL_CHUNKS) break;
            const descriptor = mainDescriptors[descriptorIndex];
            if (!previousActiveNearIds.has(descriptor.id)) continue;
            if (promotedNearIds.has(descriptor.id)) continue;
            if (distance > NEAR_DETAIL_RELEASE_DISTANCE) continue;
            if (mainRefs.current[descriptorIndex]?.visible !== true) continue;
            if (!isNearDetailReady(descriptor, nearReadyKeysRef.current)) continue;
            releasedNearIds.add(descriptor.id);
        }

        const activeNearIds = new Set([
            ...promotedNearIds,
            ...releasedNearIds,
        ]);
        activeNearIdsRef.current = activeNearIds;
        const protectedNearKeys = new Set(preloadDescriptors.map(getNearDetailCacheKey));
        for (const descriptor of mainDescriptors) {
            if (activeNearIds.has(descriptor.id)) {
                protectedNearKeys.add(getNearDetailCacheKey(descriptor));
            }
        }
        nearProtectedCacheKeysRef.current = protectedNearKeys;

        const preloadedNearCount = preloadDescriptors.filter(
            (descriptor) => nearReadyKeysRef.current.has(descriptor.id),
        ).length;
        const queuedNearCount = nearPendingKeysRef.current.size + nearInFlightKeysRef.current.size;
        const nearCandidateCount = nearCandidates.length;
        const nearPromotedCount = promotedNearIds.size;
        const nearRetainedCount = releasedNearIds.size;

        const perspective = viewCamera as THREE.PerspectiveCamera;
        const lodScale = perspective.isPerspectiveCamera ? projectedLodScale(size.height, perspective.fov, perspective.zoom) : 1;
        const thresholds = lodSets.map(lod => lod.maxCameraDistance);
        const lodCounts = new Array(lodSets.length).fill(0);
        const faceNearDetail = new Array<boolean>(ICOSAHEDRON_FACE_COUNT).fill(false);
        const faceLodIndices = new Array<number>(ICOSAHEDRON_FACE_COUNT).fill(Infinity);
        let nearDetailCount = 0;
        let hiddenCount = 0;
        for (let descriptorIndex = 0; descriptorIndex < mainDescriptors.length; descriptorIndex++) {
            const descriptor = mainDescriptors[descriptorIndex];
            const mesh = mainRefs.current[descriptorIndex];
            const lodDistance = lodDistances[descriptorIndex];
            const matchedLod = selectSnowLod(lodDistance, lodScale, thresholds, lodIndicesRef.current[descriptorIndex] ?? -1);
            const lodIndex = matchedLod < 0 && !isGameplay
                ? lodSets.length - 1 : matchedLod;
            lodIndicesRef.current[descriptorIndex] = lodIndex;
            const wantsNearDetail = activeNearIds.has(descriptor.id);
            const hasNearDetail = wantsNearDetail && isNearDetailReady(descriptor, nearReadyKeysRef.current);
            if (hasNearDetail) faceNearDetail[descriptor.chunkId] = true;
            if (lodIndex >= 0) {
                faceLodIndices[descriptor.chunkId] = Math.min(faceLodIndices[descriptor.chunkId], lodIndex);
            }

            if (lodIndex < 0) {
                hiddenCount++;
            }

            if (mesh) {
                if (hasNearDetail) {
                    const nextGeometry = getNearDetailGeometry(descriptor);
                    if (mesh.geometry !== nextGeometry) mesh.geometry = nextGeometry;
                    nearDetailCount++;
                } else if (lodIndex >= 0) {
                    const nextGeometry = lodSets[lodIndex].geometries[descriptorIndex];
                    if (mesh.geometry !== nextGeometry) mesh.geometry = nextGeometry;
                }
            }
            cullingEnabledRefs.current[descriptorIndex] = hasNearDetail || lodIndex >= 0;
            if (lodIndex >= 0) lodCounts[lodIndex]++;
        }

        let batchedFaces = 0;
        let splitFaces = 0;
        for (let faceIndex = 0; faceIndex < ICOSAHEDRON_FACE_COUNT; faceIndex++) {
            const start = faceIndex * SUBCHUNKS_PER_FACE;
            const faceGeometry = faceLodGeometries[faceLodGeometries.length - 1]?.[faceIndex];
            const faceMesh = faceRefs.current[faceIndex];
            const faceSphere = faceGeometry?.boundingSphere;
            let splitAtViewBoundary = false;
            if (faceMesh && faceSphere) {
                faceMesh.updateWorldMatrix(true, false);
                const sphere = viewSphereRef.current.copy(faceSphere).applyMatrix4(faceMesh.matrixWorld);
                const boundary = viewFrustumRef.current.planes.some(
                    (plane) => Math.abs(plane.distanceToPoint(sphere.center)) < sphere.radius,
                );
                if (boundary) {
                    let visibleSubchunks = 0;
                    for (let offset = 0; offset < SUBCHUNKS_PER_FACE; offset++) {
                        const geometry = cullingChunks[start + offset];
                        if (!geometry?.boundingSphere) geometry?.computeBoundingSphere();
                        const childSphere = geometry?.boundingSphere;
                        const mesh = mainRefs.current[start + offset];
                        if (!childSphere || !mesh) continue;
                        mesh.updateWorldMatrix(true, false);
                        sphere.copy(childSphere).applyMatrix4(mesh.matrixWorld);
                        if (viewFrustumRef.current.intersectsSphere(sphere)) visibleSubchunks++;
                    }
                    splitAtViewBoundary = visibleSubchunks <= (faceEnabledRefs.current[faceIndex] ? 2 : 4);
                }
            }
            const useFaceMesh = BATCH_SNOW_FACES
                && !splitAtViewBoundary
                && !faceNearDetail[faceIndex]
                && faceLodIndices[faceIndex] >= 1
                && faceLodIndices[faceIndex] < lodSets.length
                && (faceIndex + 1) * SUBCHUNKS_PER_FACE <= meshCount;
            if (splitAtViewBoundary && faceLodIndices[faceIndex] >= 1) splitFaces++;
            if (useFaceMesh) batchedFaces++;
            const wasFaceMesh = faceEnabledRefs.current[faceIndex] ?? false;
            faceEnabledRefs.current[faceIndex] = useFaceMesh;
            if (faceMesh && useFaceMesh) {
                const nextGeometry = faceLodGeometries[faceLodIndices[faceIndex] - 1][faceIndex];
                if (faceMesh.geometry !== nextGeometry) faceMesh.geometry = nextGeometry;
            }
            if (wasFaceMesh !== useFaceMesh) {
                const start = faceIndex * SUBCHUNKS_PER_FACE;
                if (useFaceMesh) {
                    const wasVisible = mainRefs.current.slice(start, start + SUBCHUNKS_PER_FACE)
                        .some((mesh) => mesh?.visible);
                    if (faceMesh) faceMesh.visible = wasVisible;
                    for (let offset = 0; offset < SUBCHUNKS_PER_FACE; offset++) {
                        const mesh = mainRefs.current[start + offset];
                        if (mesh) mesh.visible = false;
                    }
                } else {
                    const wasVisible = faceMesh?.visible ?? false;
                    if (faceMesh) faceMesh.visible = false;
                    for (let offset = 0; offset < SUBCHUNKS_PER_FACE; offset++) {
                        const mesh = mainRefs.current[start + offset];
                        if (mesh) mesh.visible = wasVisible && cullingEnabledRefs.current[start + offset];
                    }
                }
            }
            if (useFaceMesh) {
                const start = faceIndex * SUBCHUNKS_PER_FACE;
                for (let offset = 0; offset < SUBCHUNKS_PER_FACE; offset++) {
                    cullingEnabledRefs.current[start + offset] = false;
                }
            }
        }
        if (profiling) setCpuGauge('snowBatchedFaces', batchedFaces);
        if (profiling) setCpuGauge('snowSplitBoundaryFaces', splitFaces);

        if (debugLoggedRef.current < 3) {
            debugLoggedRef.current++;
            const visibles = mainRefs.current.map((mesh) => mesh?.visible);
            console.log('[SnowShell debug]', {
                frame: debugLoggedRef.current,
                subchunkCount: mainDescriptors.length,
                lodCounts,
                hiddenCount,
                nearDetailCount,
                nearCandidateCount,
                preloadedNearCount,
                queuedNearCount,
                nearPromotedCount,
                nearRetainedCount,
                visibleCount: visibles.filter(Boolean).length,
                reference: usePlayerPosition ? 'player' : 'camera',
                referencePos: lastLodPositionRef.current.toArray(),
                referenceRadius,
            });
        }
        if (profiling) recordCpuSection('Snow shell LOD', performance.now() - lodStartedAt);
    }, CULLING_PREPARE_FRAME_PRIORITY);

    return (
        <group ref={rootRef} name="snow-shell-meshes" userData={{ closeLodsPrepared: prepareCloseLods, prepared: meshCount === mainDescriptors.length }}>
            {faceLodGeometries[faceLodGeometries.length - 1]?.map((geometry, faceIndex) => (
                <SnowShellFaceMesh
                    key={`face-${faceIndex}`}
                    faceIndex={faceIndex}
                    geometry={geometry}
                    cullingGeometry={faceLodGeometries[faceLodGeometries.length - 1][faceIndex]}
                    material={material}
                    setMeshRef={setFaceRef}
                    enabledRefs={faceEnabledRefs}
                />
            ))}
            {mainDescriptors.slice(0, meshCount).map((descriptor, descriptorIndex) => (
                <SnowShellSubchunkMesh
                    key={`main-${descriptor.id}`}
                    descriptor={descriptor}
                    descriptorIndex={descriptorIndex}
                    geometry={lodSets[lodSets.length - 1].geometries[descriptorIndex]}
                    cullingGeometry={cullingChunks[descriptorIndex]}
                    material={material}
                    setMeshRef={setMainRef}
                    enabledRefs={cullingEnabledRefs}
                />
            ))}
        </group>
    );
}

function createSubchunkDescriptors(subdivisions: number): SnowShellSubchunkDescriptor[] {
    const descriptors: SnowShellSubchunkDescriptor[] = [];
    const coords = getIcosphereSubchunkCoords(subdivisions);

    for (let chunkId = 0; chunkId < 20; chunkId++) {
        const corners = getChunkCorners(chunkId).map(
            ([x, y, z]) => new THREE.Vector3(x, y, z),
        ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];

        for (const { subJ, subK } of coords) {
            descriptors.push({
                id: `${chunkId}:${subdivisions}:${subJ}:${subK}`,
                chunkId,
                subJ,
                subK,
                subdivisions,
                bounds: getSubchunkBounds(corners, subdivisions, subJ, subK),
            });
        }
    }

    return descriptors;
}

function getNearDetailGeometry(descriptor: SnowShellSubchunkDescriptor): THREE.BufferGeometry {
    return getSnowShellSubchunk(
        { detail: NEAR_DETAIL, ...snowShellSettings },
        descriptor.chunkId,
        descriptor.subdivisions,
        descriptor.subJ,
        descriptor.subK,
    );
}

function isNearDetailReady(
    descriptor: SnowShellSubchunkDescriptor,
    readyKeys: Set<string>,
): boolean {
    const cached = isSnowShellSubchunkCached(
        { detail: NEAR_DETAIL, ...snowShellSettings },
        descriptor.chunkId,
        descriptor.subdivisions,
        descriptor.subJ,
        descriptor.subK,
    );
    if (cached) readyKeys.add(descriptor.id);
    else readyKeys.delete(descriptor.id);
    return cached;
}

function getNearDetailCacheKey(descriptor: SnowShellSubchunkDescriptor): string {
    return getSnowShellSubchunkCacheKey(
        { detail: NEAR_DETAIL, ...snowShellSettings },
        descriptor.chunkId,
        descriptor.subdivisions,
        descriptor.subJ,
        descriptor.subK,
    );
}

function syncNearDetailBuildQueue(
    descriptors: SnowShellSubchunkDescriptor[],
    pendingKeys: Set<string>,
    pendingDescriptors: Map<string, SnowShellSubchunkDescriptor>,
    readyKeys: Set<string>,
    inFlightKeys: Set<string>,
    workerRef: MutableRefObject<Worker | null>,
    workerBusyRef: MutableRefObject<boolean>,
    requestSeqRef: MutableRefObject<number>,
): void {
    pendingKeys.clear();
    pendingDescriptors.clear();

    for (const descriptor of descriptors) {
        if (isNearDetailReady(descriptor, readyKeys)) continue;
        if (inFlightKeys.has(descriptor.id)) continue;
        pendingKeys.add(descriptor.id);
        pendingDescriptors.set(descriptor.id, descriptor);
    }

    scheduleNearDetailBuild(
        pendingKeys,
        pendingDescriptors,
        inFlightKeys,
        workerRef,
        workerBusyRef,
        requestSeqRef,
    );
}

function scheduleNearDetailBuild(
    pendingKeys: Set<string>,
    pendingDescriptors: Map<string, SnowShellSubchunkDescriptor>,
    inFlightKeys: Set<string>,
    workerRef: MutableRefObject<Worker | null>,
    workerBusyRef: MutableRefObject<boolean>,
    requestSeqRef: MutableRefObject<number>,
): void {
    const worker = workerRef.current;
    if (!worker || workerBusyRef.current || pendingKeys.size === 0) return;

    const [descriptorId] = pendingKeys;
    if (!descriptorId) return;

    const descriptor = pendingDescriptors.get(descriptorId);
    pendingKeys.delete(descriptorId);
    pendingDescriptors.delete(descriptorId);
    if (!descriptor) return;

    const config = { detail: NEAR_DETAIL, ...snowShellSettings };
    const request: SnowSubchunkWorkerRequest = {
        id: ++requestSeqRef.current,
        key: getSnowShellSubchunkCacheKey(
            config,
            descriptor.chunkId,
            descriptor.subdivisions,
            descriptor.subJ,
            descriptor.subK,
        ),
        descriptorId: descriptor.id,
        config,
        chunkId: descriptor.chunkId,
        subdivisions: descriptor.subdivisions,
        subJ: descriptor.subJ,
        subK: descriptor.subK,
    };

    workerBusyRef.current = true;
    inFlightKeys.add(descriptor.id);
    worker.postMessage(request);
}

function getSubchunkBounds(
    corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
    subdivisions: number,
    subJ: number,
    subK: number,
): SubchunkBounds {
    const j0 = subJ / subdivisions;
    const j1 = (subJ + 1) / subdivisions;
    const k0 = subK / subdivisions;
    const k1 = (subK + 1) / subdivisions;
    const points = [
        baryToDirection(corners, j0, k0),
        baryToDirection(corners, j1, k0),
        baryToDirection(corners, j0, k1),
    ];

    if (j1 + k1 <= 1) {
        points.push(baryToDirection(corners, j1, k1));
    }

    const center = new THREE.Vector3();
    points.forEach((point) => center.add(point));
    center.normalize();

    let angularRadius = 0;
    points.forEach((point) => {
        angularRadius = Math.max(angularRadius, angleBetweenUnit(center, point));
    });

    return { center, angularRadius };
}

function getGeometryAngularBounds(geometry: THREE.BufferGeometry): SubchunkBounds {
    const positions = geometry.getAttribute('position');
    const center = new THREE.Vector3();
    const direction = new THREE.Vector3();
    for (let index = 0; index < positions.count; index++) {
        direction.fromBufferAttribute(positions, index).normalize();
        center.add(direction);
    }
    center.normalize();

    let angularRadius = 0;
    for (let index = 0; index < positions.count; index++) {
        direction.fromBufferAttribute(positions, index).normalize();
        angularRadius = Math.max(angularRadius, angleBetweenUnit(center, direction));
    }
    return { center, angularRadius };
}

function baryToDirection(
    corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
    baryJ: number,
    baryK: number,
): THREE.Vector3 {
    const baryI = 1 - baryJ - baryK;
    return new THREE.Vector3()
        .addScaledVector(corners[0], baryI)
        .addScaledVector(corners[1], baryJ)
        .addScaledVector(corners[2], baryK)
        .normalize();
}

function getSubchunkLodDistance(
    referenceRadius: number,
    direction: THREE.Vector3,
    bounds: SubchunkBounds,
): number {
    const centerAngle = angleBetweenUnit(direction, bounds.center);
    const surfaceAngle = Math.max(0, centerAngle - bounds.angularRadius);
    const cosAngle = Math.cos(surfaceAngle);
    return Math.sqrt(
        referenceRadius * referenceRadius
        + PLANET_OCCLUDER_RADIUS * PLANET_OCCLUDER_RADIUS
        - 2 * referenceRadius * PLANET_OCCLUDER_RADIUS * cosAngle,
    );
}

function angleBetweenUnit(a: THREE.Vector3, b: THREE.Vector3): number {
    return Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
}
