import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import type Node from 'three/src/nodes/core/Node.js';
import { uniform } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { createWindRibbonShader } from '@/features/graphic/shader/tsl/windRibbonShader';
import { sampleSnowSurfaceRadius } from '@/features/planet/snow';
import { windUniforms } from './windUniforms';

interface RibbonDefinition {
  length: number;
  height: number;
  lateral: number;
  bend: number;
  width: number;
  phase: number;
}

const SEGMENTS = 72;
const GUST_SLOT_COUNT = 8;
const MIN_SPAWN_RADIUS = 5;
const MAX_SPAWN_RADIUS = 60;
const MIN_GROUND_CLEARANCE = 0.35;
const MAX_GROUND_CLEARANCE = 1.1;
const MEAN_SPAWN_DELAY = 0.35;
const MIN_SPAWN_DELAY = 0.08;
const MAX_SPAWN_DELAY = 2.2;
const MIN_GUST_DURATION = 1.7;
const MAX_GUST_DURATION = 2.2;
const RIBBON: RibbonDefinition = {
  length: 9.6,
  height: 0.45,
  lateral: -0.4,
  bend: 0.62,
  width: 0.052,
  phase: 0.2,
};

const _target = new THREE.Vector3();
const _wind = new THREE.Vector3();
const _up = new THREE.Vector3();
const _side = new THREE.Vector3();
const _playerPosition = new THREE.Vector3();
const _playerForward = new THREE.Vector3();
const _spawnPosition = new THREE.Vector3();
const _surfaceDirection = new THREE.Vector3();

interface GustSlotState {
  startedAt: number;
  duration: number;
}

function randomBetween(minimum: number, maximum: number) {
  return THREE.MathUtils.lerp(minimum, maximum, Math.random());
}

function randomSpawnDelay() {
  const delay = -Math.log(Math.max(Number.EPSILON, 1 - Math.random()))
    * MEAN_SPAWN_DELAY;
  return THREE.MathUtils.clamp(delay, MIN_SPAWN_DELAY, MAX_SPAWN_DELAY);
}

function createWindRibbonGeometry(): THREE.BufferGeometry {
  const vertexCount = (SEGMENTS + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const shape0 = new Float32Array(vertexCount * 4);
  const shape1 = new Float32Array(vertexCount * 4);
  const indices: number[] = [];

  let vertex = 0;
  for (let segment = 0; segment <= SEGMENTS; segment++) {
    const t = segment / SEGMENTS;
    for (const ribbonSide of [-1, 1]) {
      const attributeOffset = vertex * 4;
      shape0[attributeOffset] = t;
      shape0[attributeOffset + 1] = ribbonSide;
      shape0[attributeOffset + 2] = RIBBON.phase;
      shape0[attributeOffset + 3] = RIBBON.length;
      shape1[attributeOffset] = RIBBON.height;
      shape1[attributeOffset + 1] = RIBBON.lateral;
      shape1[attributeOffset + 2] = RIBBON.bend;
      shape1[attributeOffset + 3] = RIBBON.width;
      vertex += 1;
    }
  }

  for (let segment = 0; segment < SEGMENTS; segment++) {
    const current = segment * 2;
    const next = current + 2;
    indices.push(current, next, current + 1, next, next + 1, current + 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  for (let vertex = 0; vertex < vertexCount; vertex++) normals[vertex * 3 + 2] = 1;
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('windShape0', new THREE.BufferAttribute(shape0, 4));
  geometry.setAttribute('windShape1', new THREE.BufferAttribute(shape1, 4));
  geometry.setIndex(indices);
  return geometry;
}

function createWindRibbonMaterial(
  lifecycleProgress: Node,
  shapeVariation: Node,
): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const shader = createWindRibbonShader(lifecycleProgress, shapeVariation);
  material.vertexNode = shader.vertexNode;
  material.colorNode = shader.colorNode;
  material.opacityNode = shader.opacityNode;
  return material;
}

function createWindRibbonVisual() {
  const lifecycleProgress = uniform(0);
  const shapeVariation = uniform(new THREE.Vector4(1, 1, 1, 0));
  return {
    material: createWindRibbonMaterial(lifecycleProgress, shapeVariation),
    setLifecycle(value: number) {
      lifecycleProgress.value = value;
    },
    randomizeShape() {
      shapeVariation.value.set(
        randomBetween(0.78, 1.28),
        randomBetween(0.72, 1.38),
        randomBetween(0.84, 1.22),
        randomBetween(0, Math.PI * 2),
      );
    },
  };
}

export default function PlayerWindEffect({ active = true }: { active?: boolean }) {
  const world = useWorld();
  const gustRefs = useRef<(THREE.Group | null)[]>([]);
  const gustStatesRef = useRef<GustSlotState[]>(
    Array.from({ length: GUST_SLOT_COUNT }, () => ({ startedAt: 0, duration: 0 })),
  );
  const elapsedRef = useRef(0);
  const nextSpawnRef = useRef(0);
  const windEffectActiveRef = useRef(false);
  const geometry = useMemo(() => createWindRibbonGeometry(), []);
  const gustVisuals = useMemo(
    () => Array.from({ length: GUST_SLOT_COUNT }, createWindRibbonVisual),
    [],
  );

  useEffect(() => () => {
    geometry.dispose();
    gustVisuals.forEach(({ material }) => material.dispose());
  }, [geometry, gustVisuals]);

  useFrame((_, delta) => {
    if (!active) {
      windEffectActiveRef.current = false;
      gustStatesRef.current.forEach((slot, index) => {
        slot.duration = 0;
        const gust = gustRefs.current[index];
        if (gust) gust.visible = false;
      });
      return;
    }
    const elapsed = elapsedRef.current + Math.min(delta, 0.1);
    elapsedRef.current = elapsed;
    let hasPlayer = false;
    world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
      hasPlayer = true;
      _playerPosition.copy(controller.visualPosition);
      _up.copy(controller.up).normalize();
      _playerForward.copy(controller.planarForward);
    });

    gustStatesRef.current.forEach((slot, index) => {
      if (slot.duration <= 0) return;
      const lifecycle = THREE.MathUtils.clamp(
        (elapsed - slot.startedAt) / slot.duration,
        0,
        1,
      );
      gustVisuals[index].setLifecycle(lifecycle);
      if (lifecycle >= 1) {
        slot.duration = 0;
        const gust = gustRefs.current[index];
        if (gust) gust.visible = false;
      }
    });

    if (!hasPlayer) {
      windEffectActiveRef.current = false;
      return;
    }
    if (!windEffectActiveRef.current) {
      windEffectActiveRef.current = true;
      nextSpawnRef.current = elapsed + randomSpawnDelay();
    }
    if (elapsed < nextSpawnRef.current) return;

    const slotIndex = gustStatesRef.current.findIndex((slot) => slot.duration === 0);
    if (slotIndex < 0) {
      nextSpawnRef.current = elapsed + randomBetween(0.35, 0.7);
      return;
    }

    const gust = gustRefs.current[slotIndex];
    if (!gust) return;

    _wind.copy(windUniforms.direction.value)
      .addScaledVector(_up, -windUniforms.direction.value.dot(_up));
    if (_wind.lengthSq() < 0.0001) _wind.copy(_playerForward);
    _wind.normalize();
    _side.crossVectors(_up, _wind).normalize();

    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(THREE.MathUtils.lerp(
      MIN_SPAWN_RADIUS * MIN_SPAWN_RADIUS,
      MAX_SPAWN_RADIUS * MAX_SPAWN_RADIUS,
      Math.random(),
    ));
    const height = randomBetween(MIN_GROUND_CLEARANCE, MAX_GROUND_CLEARANCE);
    _spawnPosition.copy(_playerPosition)
      .addScaledVector(_wind, Math.cos(angle) * radius)
      .addScaledVector(_side, Math.sin(angle) * radius);
    const playerRadius = _playerPosition.length();
    if (playerRadius > MAX_SPAWN_RADIUS * 2) {
      _surfaceDirection.copy(_spawnPosition).normalize();
      _spawnPosition.copy(_surfaceDirection).multiplyScalar(
        sampleSnowSurfaceRadius(_surfaceDirection) + height,
      );
      _up.copy(_surfaceDirection);
    } else {
      _spawnPosition.addScaledVector(_up, height);
    }
    _wind.copy(windUniforms.direction.value)
      .addScaledVector(_up, -windUniforms.direction.value.dot(_up));
    if (_wind.lengthSq() < 0.0001) _wind.copy(_playerForward);
    _wind.normalize();

    gust.position.copy(_spawnPosition);
    gust.up.copy(_up);
    gust.scale.setScalar(0.78 + Math.random() * 0.46);
    _target.copy(_spawnPosition).add(_wind);
    gust.lookAt(_target);
    gust.rotateZ((Math.random() - 0.5) * 0.2);
    gust.visible = true;

    const slot = gustStatesRef.current[slotIndex];
    slot.startedAt = elapsed;
    slot.duration = randomBetween(MIN_GUST_DURATION, MAX_GUST_DURATION);
    gustVisuals[slotIndex].setLifecycle(0);
    gustVisuals[slotIndex].randomizeShape();
    nextSpawnRef.current = elapsed + randomSpawnDelay();
  });

  return (
    <group name="player-wind" visible={active} userData={{ prepareForGameplay: true }}>
      {Array.from({ length: GUST_SLOT_COUNT }, (_, index) => (
        <group
          key={`wind-gust-${index}`}
          ref={(gust) => {
            gustRefs.current[index] = gust;
          }}
          visible={false}
        >
          <mesh
            geometry={geometry}
            material={gustVisuals[index].material}
            frustumCulled={false}
            renderOrder={20}
          />
        </group>
      ))}
    </group>
  );
}
