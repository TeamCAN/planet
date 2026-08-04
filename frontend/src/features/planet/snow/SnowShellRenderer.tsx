import * as THREE from 'three';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import {
    getSnowShellSubchunk,
    getSnowShellSubchunkCacheKey,
    isSnowShellSubchunkCached,
    putSnowShellSubchunkPayload,
    trimSnowShellSubchunkCache,
} from './snowGeometry';
import { getChunkCorners, getIcosphereSubchunkCoords } from './indexedIcosahedron';
import type { SnowSubchunkWorkerRequest, SnowSubchunkWorkerResponse } from './snowSubchunk.worker';
import { snowShellSettings } from './constants';
import { SnowSurfaceMaterial } from '@/features/graphic/materials/SnowSurfaceMaterial';
import { planetSettings } from '@/features/planet/constants';
import { useChunkOcclusionCulling } from '@/features/planet/hooks/useChunkOcclusionCulling';
import { SNOW_IMPACT_HILL_HEIGHT, useSnowImpactHillStore } from './SnowImpactHillStore';
import { snowGlobePalette } from '@/features/graphic/visualPalette';

const PLANET_OCCLUDER_RADIUS = planetSettings.radius + planetSettings.seaLevel;

const MAIN_SUBDIVISIONS = 3;
const NEAR_DETAIL = 512;
const NEAR_DETAIL_DISTANCE = 100; // near 범위
const NEAR_DETAIL_RELEASE_DISTANCE = 140; // near 해제 범위
const NEAR_DETAIL_PRELOAD_DISTANCE = 180; // 캐싱 범위
const MAX_NEAR_DETAIL_CHUNKS = 6; // near 최대 subchunk 수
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

export default function SnowShellRenderer() {
    const [ready, setReady] = useState(false);
    useEffect(() => {
        const id = requestAnimationFrame(() => setReady(true));
        return () => cancelAnimationFrame(id);
    }, []);

    if (!ready) return null;

    return <SnowShellMeshes />;
}

function SnowShellMeshes() {
    const impactHills = useSnowImpactHillStore((s) => s.hills);
    const mainDescriptors = useMemo(
        () => createSubchunkDescriptors(MAIN_SUBDIVISIONS),
        [],
    );

    const lodSets = useMemo(
        () => SNOW_SHELL_LODS.map((lod) => ({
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
        [mainDescriptors],
    );
    const cullingChunks = useMemo(
        () => lodSets[0].geometries,
        [lodSets],
    );

    const material = useMemo(
        () => new SnowSurfaceMaterial({
            snowColor: snowGlobePalette.snow,
            roughness: 0.95,
            metalness: 0.0,
            flatShading: true,
            maxSnowHeight: snowShellSettings.maxSnowHeight,
            // Push carved vertices below the planet surface so z-test hides them
            carveDepth: 1.0,
            // Show the inner wall too when the camera is inside a trail
            side: THREE.DoubleSide,
        }),
        [],
    );
    const mainRefs = useRef<(THREE.Mesh | null)[]>([]);
    const activeChunkRefs = useRef<(THREE.Mesh | null)[]>([]);
    const cameraDirRef = useRef(new THREE.Vector3());
    const activeNearIdsRef = useRef(new Set<string>());
    const nearReadyKeysRef = useRef(new Set<string>());
    const nearPendingKeysRef = useRef(new Set<string>());
    const nearPendingDescriptorsRef = useRef(new Map<string, SnowShellSubchunkDescriptor>());
    const nearInFlightKeysRef = useRef(new Set<string>());
    const nearProtectedCacheKeysRef = useRef(new Set<string>());
    const nearWorkerRef = useRef<Worker | null>(null);
    const nearWorkerBusyRef = useRef(false);
    const nearRequestSeqRef = useRef(0);

    const updateMainOcclusion = useChunkOcclusionCulling({
        chunks: cullingChunks,
        chunkRefs: activeChunkRefs,
        occluderRadius: PLANET_OCCLUDER_RADIUS,
        insideBehavior: 'hide',
    });
    useEffect(() => {
        const worker = new Worker(new URL('./snowSubchunk.worker.ts', import.meta.url), { type: 'module' });
        const inFlightKeys = nearInFlightKeysRef.current;
        nearWorkerRef.current = worker;

        worker.onmessage = (event: MessageEvent<SnowSubchunkWorkerResponse>) => {
            const response = event.data;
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
    }, []);

    const debugLoggedRef = useRef(0);
    useFrame(({ camera }) => {
        const uniforms = material.snowUniforms;
        const count = Math.min(impactHills.length, uniforms.uImpactHillCenterRadius.value.length);
        uniforms.uImpactHillCount.value = count;
        for (let i = 0; i < count; i++) {
            const hill = impactHills[i];
            uniforms.uImpactHillCenterRadius.value[i].set(hill.position.x, hill.position.y, hill.position.z, hill.radius);
            uniforms.uImpactHillParams.value[i].set(SNOW_IMPACT_HILL_HEIGHT, hill.scoreIntensity, 0, 0);
        }

        const cameraRadius = camera.position.length();
        const camDir = cameraDirRef.current.copy(camera.position);
        if (cameraRadius > 1e-6) camDir.multiplyScalar(1 / cameraRadius);

        const cameraDistances = new Array<number>(mainDescriptors.length);
        const nearCandidates: Array<{ descriptorIndex: number; distance: number }> = [];
        for (let descriptorIndex = 0; descriptorIndex < mainDescriptors.length; descriptorIndex++) {
            const descriptor = mainDescriptors[descriptorIndex];
            const cameraDistance = getSubchunkCameraDistance(cameraRadius, camDir, descriptor.bounds);
            cameraDistances[descriptorIndex] = cameraDistance;

            if (cameraDistance <= NEAR_DETAIL_PRELOAD_DISTANCE) {
                nearCandidates.push({ descriptorIndex, distance: cameraDistance });
            }
        }
        nearCandidates.sort((a, b) => a.distance - b.distance);
        const preloadDescriptors = nearCandidates
            .slice(0, MAX_NEAR_DETAIL_PRELOAD_CHUNKS)
            .map(({ descriptorIndex }) => mainDescriptors[descriptorIndex]);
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
            const descriptor = mainDescriptors[descriptorIndex];
            if (distance > NEAR_DETAIL_DISTANCE) continue;
            if (!isNearDetailReady(descriptor, nearReadyKeysRef.current)) continue;
            promotedNearIds.add(descriptor.id);
        }

        for (const { descriptorIndex, distance } of nearCandidates) {
            if (promotedNearIds.size + releasedNearIds.size >= MAX_NEAR_DETAIL_CHUNKS) break;
            const descriptor = mainDescriptors[descriptorIndex];
            if (!previousActiveNearIds.has(descriptor.id)) continue;
            if (promotedNearIds.has(descriptor.id)) continue;
            if (distance > NEAR_DETAIL_RELEASE_DISTANCE) continue;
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

        const lodCounts = new Array(SNOW_SHELL_LODS.length).fill(0);
        let nearDetailCount = 0;
        let hiddenCount = 0;
        for (let descriptorIndex = 0; descriptorIndex < mainDescriptors.length; descriptorIndex++) {
            const descriptor = mainDescriptors[descriptorIndex];
            const mesh = mainRefs.current[descriptorIndex];
            const cameraDistance = cameraDistances[descriptorIndex];
            const lodIndex = SNOW_SHELL_LODS.findIndex((lod) => cameraDistance <= lod.maxCameraDistance);
            const wantsNearDetail = activeNearIds.has(descriptor.id);
            const hasNearDetail = wantsNearDetail && isNearDetailReady(descriptor, nearReadyKeysRef.current);

            if (lodIndex < 0) {
                hiddenCount++;
            }

            if (mesh) {
                mesh.visible = hasNearDetail || lodIndex >= 0;
                if (hasNearDetail) {
                    const nextGeometry = getNearDetailGeometry(descriptor);
                    if (mesh.geometry !== nextGeometry) mesh.geometry = nextGeometry;
                    nearDetailCount++;
                } else if (lodIndex >= 0) {
                    const nextGeometry = lodSets[lodIndex].geometries[descriptorIndex];
                    if (mesh.geometry !== nextGeometry) mesh.geometry = nextGeometry;
                }
            }
            activeChunkRefs.current[descriptorIndex] = (hasNearDetail || lodIndex >= 0) ? (mesh ?? null) : null;
            if (lodIndex >= 0) lodCounts[lodIndex]++;
        }

        updateMainOcclusion(camera);

        if (debugLoggedRef.current < 3) {
            debugLoggedRef.current++;
            const visibles = activeChunkRefs.current.map((m) => m?.visible);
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
                camPos: camera.position.toArray(),
                camMag: cameraRadius,
            });
        }
    });

    return (
        <>
            {mainDescriptors.map((descriptor, descriptorIndex) => (
                <mesh
                    key={`main-${descriptor.id}`}
                    ref={(el) => { mainRefs.current[descriptorIndex] = el; }}
                    geometry={lodSets[SNOW_SHELL_LODS.length - 1].geometries[descriptorIndex]}
                    material={material}
                    userData={{
                        chunkId: descriptor.chunkId,
                        snowShellSubchunk: descriptor.id,
                    }}
                    // 행성 다음에 그려서 z-test가 행성 depth와 비교되도록 한다.
                    renderOrder={1}
                    receiveShadow
                    castShadow={false}
                    visible={false}
                />
            ))}
        </>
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

function getSubchunkCameraDistance(
    cameraRadius: number,
    direction: THREE.Vector3,
    bounds: SubchunkBounds,
): number {
    const centerAngle = angleBetweenUnit(direction, bounds.center);
    const surfaceAngle = Math.max(0, centerAngle - bounds.angularRadius);
    const cosAngle = Math.cos(surfaceAngle);
    return Math.sqrt(
        cameraRadius * cameraRadius
        + PLANET_OCCLUDER_RADIUS * PLANET_OCCLUDER_RADIUS
        - 2 * cameraRadius * PLANET_OCCLUDER_RADIUS * cosAngle,
    );
}

function angleBetweenUnit(a: THREE.Vector3, b: THREE.Vector3): number {
    return Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
}
