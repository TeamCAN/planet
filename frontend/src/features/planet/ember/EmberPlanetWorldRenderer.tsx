import structureJson from "../../../../../backend/src/main/resources/combat-structures.json?raw";
import { CuboidCollider, RigidBody, TrimeshCollider, type RapierCollider } from "@react-three/rapier";
import { Environment } from "@react-three/drei";
import * as THREE from "three";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { useWorld } from "koota/react";
import { emberTerrainPalette, getEmberTerrainChunks, sampleEmberElevation } from "./emberTerrain";
import EmberVegetation from './EmberVegetation';
import EmberGrass from './EmberGrass';
import { PlanetCullingRoot } from "@/features/planet/culling/PlanetCullingRoot";
import { useCullableGeometry } from "@/features/planet/hooks/useCullableObject";
import { planetSettings } from "@/features/planet/constants";
import { TargetDummyRef } from "@/core/traits/TargetDummyRef";
import { COLLISION_GROUPS } from "@/global/constants";
import { useLoadingStore } from "@/features/ui/stores/useLoadingStore";
import { StandardNodeMaterial } from "@/features/graphic/materials/StandardNodeMaterial";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { attribute, color, normalLocal, positionLocal } from 'three/tsl';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';
import WaterRenderer from '@/features/planet/WaterRenderer';
import { valueNoise3D } from '@/features/graphic/shader/tsl/proceduralNoise';

const EMBER_WATER_PALETTE = { water: '#508b86', deepWater: '#254f61', foam: '#c3bea3' };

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
  const length = Math.hypot(x, surfaceY, z);
  const elevation = sampleEmberElevation(x / length, surfaceY / length, z / length);
  return surfaceY * (radius + elevation) / radius + heightOffset;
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
  useCullableGeometry(meshRef, geometry, { insideBehavior: "show", frustumCulling: true });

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
  const scene = useThree(state => state.scene);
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
    <>
      {createPortal(<RigidBody type="fixed" colliders={false} collisionGroups={COLLISION_GROUPS.GROUND}>
        <TrimeshCollider ref={handleColliderRef} args={[position.array, colliderIndices]} />
      </RigidBody>, scene)}
      <EmberTerrainChunkMesh
        geometry={geometry}
        index={index}
        material={material}
        setChunkRef={setChunkRef}
      />
    </>
  );
}

function createEmberTerrainMaterial() {
    const material = new MeshStandardNodeMaterial({
      roughness: 1,
      metalness: 0,
    });
    const broadGrain = valueNoise3D(positionLocal.mul(0.11));
    const fineGrain = valueNoise3D(positionLocal.mul(0.31));
    const edgeBreakup = broadGrain.sub(0.5).mul(0.22).add(fineGrain.sub(0.5).mul(0.075));
    const elevation = positionLocal.length().sub(planetSettings.radius);
    const slope = normalLocal.dot(positionLocal.normalize()).clamp(0, 1).oneMinus();
    const forest = attribute('emberForestSignal', 'float').add(edgeBreakup).greaterThan(0);
    const flecks = fineGrain.add(broadGrain.sub(0.5).mul(0.18)).greaterThan(0.67);
    const forestColor = flecks.select(color('#a46b45'), color(emberTerrainPalette.forest));
    const meadowColor = flecks.select(color('#c1a661'), color(emberTerrainPalette.meadow));
    const rockColor = flecks.select(color('#8b8172'), color(emberTerrainPalette.rock));
    const shoreColor = flecks.select(color('#826e4c'), color(emberTerrainPalette.shore));
    const landColor = forest.select(forestColor, meadowColor);
    const rocky = slope.add(edgeBreakup.mul(0.12)).greaterThan(0.19)
      .or(elevation.add(edgeBreakup.mul(2)).greaterThan(planetSettings.seaLevel + 13));
    const shore = elevation.add(edgeBreakup.mul(1.3)).lessThan(planetSettings.seaLevel + 2.4);
    material.colorNode = elevation.lessThan(planetSettings.seaLevel).select(
      color(emberTerrainPalette.underwater),
      shore.select(shoreColor, rocky.select(rockColor, landColor)),
    );
    return material;
}

export function EmberTerrainPreviewRenderer() {
  const chunks = useMemo(() => getEmberTerrainChunks(), []);
  const material = useMemo(() => createEmberTerrainMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <group name="preview-ember-terrain-meshes" userData={{ prepared: true }}>
      {chunks.map((geometry, index) => (
        <mesh key={index} geometry={geometry} material={material} receiveShadow />
      ))}
    </group>
  );
}

function EmberTerrainRenderer() {
  const chunks = useMemo(() => getEmberTerrainChunks(), []);
  const terrainMaterial = useMemo(() => createEmberTerrainMaterial(), []);
  const [visibleChunkCount, setVisibleChunkCount] = useState(1);
  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const confirmedChunkCount = useRef(0);
  const cancelNextChunk = useRef<() => void>(() => undefined);
  const setChunkRef = useCallback((index: number, element: THREE.Mesh | null) => {
    chunkRefs.current[index] = element;
  }, []);

  useEffect(() => () => {
    terrainMaterial.dispose();
  }, [terrainMaterial, chunks]);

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
  const groupRef = useRef<THREE.Group>(null);
  const materialRef = useRef<MeshStandardNodeMaterial>(null);
  const position: [number, number, number] = [x, surfaceYAt(x, z, 1.2), z];

  useEffect(() => {
    const entity = world.spawn(TargetDummyRef({
      id,
      colliderHandle: colliderRef.current?.handle ?? null,
      flashUntil: 0,
      lastHitAt: 0,
      hitStopUntil: 0,
      hitReactUntil: 0,
      lastHitDirection: { x: 0, y: 0, z: 1 },
      lastHitWeaponId: "RIFLE",
    }));
    return () => entity.destroy();
  }, [id, world]);

  useFrame(() => {
    let flashUntil = 0;
    let hitStopUntil = 0;
    let hitReactUntil = 0;
    let lastHitAt = 0;
    let hitDirection = { x: 0, y: 0, z: 1 };
    let hitWeaponId = "RIFLE";
    world.query(TargetDummyRef).updateEach(([target]) => {
      if (target.id !== id) return;
      flashUntil = target.flashUntil;
      hitStopUntil = target.hitStopUntil;
      hitReactUntil = target.hitReactUntil;
      lastHitAt = target.lastHitAt;
      hitDirection = target.lastHitDirection;
      hitWeaponId = target.lastHitWeaponId;
    });

    const group = groupRef.current;
    if (group) {
      const now = performance.now();
      const isHitStopped = now < hitStopUntil;
      const reactDuration = Math.max(1, hitReactUntil - hitStopUntil);
      const reactT = now < hitReactUntil
        ? THREE.MathUtils.clamp((now - hitStopUntil) / reactDuration, 0, 1)
        : 1;
      const wobble = now < hitReactUntil
        ? Math.sin((now - lastHitAt) * 0.12) * (1 - reactT)
        : 0;
      const strength = hitWeaponId === "PISTOL" ? 1.25 : 0.8;

      group.scale.set(
        1 + (isHitStopped ? 0.16 * strength : 0),
        1 - (isHitStopped ? 0.08 * strength : 0),
        1 + (isHitStopped ? 0.2 * strength : 0),
      );
      group.rotation.x = -hitDirection.z * 0.1 * strength * (1 - reactT) + wobble * 0.015;
      group.rotation.z = hitDirection.x * 0.08 * strength * (1 - reactT) + wobble * 0.01;
    }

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
      <group ref={groupRef}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.4, 2.4, 0.5]} />
          <StandardNodeMaterial ref={materialRef} color="#f7d36b" emissive="#4a1508" emissiveIntensity={0.25} roughness={0.68} />
        </mesh>
      </group>
    </RigidBody>
  );
}

export default function EmberPlanetWorldRenderer({ culling = true }: { culling?: boolean }) {
  const scene = useThree(state => state.scene);
  return (
    <>
      <PlanetCullingRoot enabled={culling} occluderRadius={planetSettings.radius + planetSettings.seaLevel}>
        <EmberTerrainRenderer />
        <WaterRenderer physics={false} depthEffects opacity={0.62} renderOrder={1} terrainChunks={getEmberTerrainChunks()} palette={EMBER_WATER_PALETTE} />
        <EmberVegetation />
        <EmberGrass />
      </PlanetCullingRoot>

      {createPortal(<>
      {(JSON.parse(structureJson) as SurfaceBoxProps[]).map((box, index) => <SurfaceBox key={index} {...box} />)}
      <TargetDummy id="ember-dummy-center" x={0} z={-24} />
      <TargetDummy id="ember-dummy-right" x={10} z={-31} />
      <TargetDummy id="ember-dummy-left" x={-12} z={-34} />
      </>, scene)}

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
