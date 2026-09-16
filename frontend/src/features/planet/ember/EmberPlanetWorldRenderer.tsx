import { CuboidCollider, RigidBody, TrimeshCollider, type RapierCollider } from "@react-three/rapier";
import { Environment } from "@react-three/drei";
import * as THREE from "three";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useWorld } from "koota/react";
import Geometry from "@/features/planet/Geometry";
import { PlanetCullingRoot } from "@/features/planet/culling/PlanetCullingRoot";
import { useCullableGeometry } from "@/features/planet/hooks/useCullableObject";
import { planetSettings } from "@/features/planet/constants";
import { TargetDummyRef } from "@/core/traits/TargetDummyRef";
import { COLLISION_GROUPS } from "@/global/constants";
import { useLoadingStore } from "@/features/ui/stores/useLoadingStore";
import { StandardNodeMaterial } from "@/features/graphic/materials/StandardNodeMaterial";
import { TerrainBiomeMaterial } from "@/features/graphic/materials/TerrainBiomeMaterial";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';

interface SurfaceBoxProps {
  x: number;
  z: number;
  size: [number, number, number];
  color: string;
}

const surfaceYAt = (x: number, z: number, heightOffset = 0) => {
  const radius = planetSettings.radius;
  const horizontalDistanceSq = x * x + z * z;
  const surfaceY = Math.sqrt(Math.max(radius * radius - horizontalDistanceSq, 0));
  return surfaceY + heightOffset;
};

function EmberTerrainChunkMesh({
  geometry,
  index,
  material,
  setChunkRef,
}: {
  geometry: THREE.BufferGeometry;
  index: number;
  material: THREE.Material;
  setChunkRef: (index: number, element: THREE.Mesh | null) => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  useCullableGeometry(meshRef, geometry, { insideBehavior: "show" });

  return (
    <mesh
      ref={(element) => {
        meshRef.current = element;
        setChunkRef(index, element);
      }}
      geometry={geometry}
      material={material}
      receiveShadow
      castShadow={false}
    />
  );
}

function EmberTerrainChunk({
  geometry,
  index,
  material,
  setChunkRef,
  onReady,
}: {
  geometry: THREE.BufferGeometry;
  index: number;
  material: THREE.Material;
  setChunkRef: (index: number, element: THREE.Mesh | null) => void;
  onReady: (index: number) => void;
}) {
  const position = geometry.getAttribute("position");
  const colliderIndices = useMemo(() => {
    const geometryIndex = geometry.getIndex();
    if (geometryIndex) return geometryIndex.array;

    const indices = new Uint32Array(position.count);
    for (let i = 0; i < indices.length; i += 1) indices[i] = i;
    return indices;
  }, [geometry, position.count]);
  const isReadyQueued = useRef(false);
  const handleColliderRef = useCallback((collider: RapierCollider | null) => {
    if (!collider || isReadyQueued.current) return;
    isReadyQueued.current = true;
    queueMicrotask(() => onReady(index));
  }, [index, onReady]);

  return (
    <RigidBody type="fixed" colliders={false} collisionGroups={COLLISION_GROUPS.GROUND}>
      <TrimeshCollider ref={handleColliderRef} args={[position.array, colliderIndices]} />
      <EmberTerrainChunkMesh
        geometry={geometry}
        index={index}
        material={material}
        setChunkRef={setChunkRef}
      />
    </RigidBody>
  );
}

function EmberTerrainRenderer() {
  const geo = useMemo(() => new Geometry(), []);
  const chunks = geo.snowyPlanetGeometry;
  const terrainMaterial = useMemo(
    () => new TerrainBiomeMaterial({
      roughness: 1,
      metalness: 0.05,
      flatShading: true,
    }),
    [],
  );
  const [visibleChunkCount, setVisibleChunkCount] = useState(1);
  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const confirmedChunkCount = useRef(0);
  const cancelNextChunk = useRef<() => void>(() => undefined);
  const setChunkRef = useCallback((index: number, element: THREE.Mesh | null) => {
    chunkRefs.current[index] = element;
  }, []);

  useEffect(() => () => terrainMaterial.dispose(), [terrainMaterial]);

  useEffect(() => {
    confirmedChunkCount.current = 0;
    useLoadingStore.getState().beginScenePreparation();
    if (chunks.length === 0) {
      useLoadingStore.getState().completeScenePreparation();
      return;
    }
    return () => cancelNextChunk.current();
  }, [chunks]);

  const handleChunkReady = useCallback((index: number) => {
    if (index !== confirmedChunkCount.current) return;

    const completedCount = index + 1;
    confirmedChunkCount.current = completedCount;
    useLoadingStore.getState().setSceneProgress(completedCount / chunks.length * 100);

    if (completedCount >= chunks.length) {
      useLoadingStore.getState().completeScenePreparation();
      return;
    }

    cancelNextChunk.current = scheduleLoadingTask(() => {
      setVisibleChunkCount(completedCount + 1);
    });
  }, [chunks.length]);

  return (
    <group>
      {chunks.slice(0, visibleChunkCount).map((chunkGeo, index) => (
        <EmberTerrainChunk
          key={index}
          geometry={chunkGeo}
          index={index}
          material={terrainMaterial}
          setChunkRef={setChunkRef}
          onReady={handleChunkReady}
        />
      ))}
    </group>
  );
}

function SurfaceBox({ x, z, size, color }: SurfaceBoxProps) {
  const position: [number, number, number] = [x, surfaceYAt(x, z, size[1] / 2), z];

  return (
    <RigidBody type="fixed" position={position} colliders={false} collisionGroups={COLLISION_GROUPS.OBSTACLE}>
      <CuboidCollider args={[size[0] / 2, size[1] / 2, size[2] / 2]} />
      <mesh castShadow receiveShadow>
        <boxGeometry args={size} />
        <StandardNodeMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.16}
          roughness={0.82}
          metalness={0.08}
        />
      </mesh>
    </RigidBody>
  );
}

function TargetDummy({ id, x, z }: { id: string; x: number; z: number }) {
  const world = useWorld();
  const colliderRef = useRef<RapierCollider | null>(null);
  const materialRef = useRef<MeshStandardNodeMaterial>(null);
  const position: [number, number, number] = [x, surfaceYAt(x, z, 1.2), z];

  useEffect(() => {
    const entity = world.spawn(TargetDummyRef({
      id,
      colliderHandle: colliderRef.current?.handle ?? null,
      flashUntil: 0,
      lastHitAt: 0,
    }));
    return () => entity.destroy();
  }, [id, world]);

  useFrame(() => {
    let flashUntil = 0;
    world.query(TargetDummyRef).updateEach(([target]) => {
      if (target.id !== id) return;
      flashUntil = target.flashUntil;
    });

    if (!materialRef.current) return;
    const isFlashing = performance.now() < flashUntil;
    materialRef.current.color.set(isFlashing ? "#fff4b0" : "#f7d36b");
    materialRef.current.emissive.set(isFlashing ? "#ff7a2b" : "#4a1508");
    materialRef.current.emissiveIntensity = isFlashing ? 1.2 : 0.25;
  });

  return (
    <RigidBody type="fixed" position={position} colliders={false} collisionGroups={COLLISION_GROUPS.TARGET_DUMMY}>
      <CuboidCollider
        args={[0.7, 1.2, 0.25]}
        ref={(collider) => {
          colliderRef.current = collider;
        }}
      />
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.4, 2.4, 0.5]} />
        <StandardNodeMaterial ref={materialRef} color="#f7d36b" emissive="#4a1508" emissiveIntensity={0.25} roughness={0.68} />
      </mesh>
    </RigidBody>
  );
}

export default function EmberPlanetWorldRenderer() {
  return (
    <>
      <PlanetCullingRoot occluderRadius={planetSettings.radius + planetSettings.seaLevel}>
        <EmberTerrainRenderer />
      </PlanetCullingRoot>

      <SurfaceBox x={0} z={-10} size={[8, 1.6, 2.4]} color="#7a2f20" />
      <SurfaceBox x={8} z={-18} size={[3.5, 2.5, 3.5]} color="#8f3923" />
      <SurfaceBox x={-9} z={-21} size={[7, 1.1, 3]} color="#67301f" />
      <TargetDummy id="ember-dummy-center" x={0} z={-24} />
      <TargetDummy id="ember-dummy-right" x={10} z={-31} />
      <TargetDummy id="ember-dummy-left" x={-12} z={-34} />

      <Environment
        files={[
          "/assets/textures/skybox/px.png",
          "/assets/textures/skybox/nx.png",
          "/assets/textures/skybox/py.png",
          "/assets/textures/skybox/ny.png",
          "/assets/textures/skybox/pz.png",
          "/assets/textures/skybox/nz.png",
        ]}
      />
    </>
  );
}
