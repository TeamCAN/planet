import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { createWindRibbonShader } from '@/features/graphic/shader/tsl/windRibbonShader';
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
const GUST_SLOT_COUNT = 7;
const MIN_SPAWN_RADIUS = 5;
const MAX_SPAWN_RADIUS = 24;
const RIBBONS: readonly RibbonDefinition[] = [
  { length: 9.6, height: 1.6, lateral: -0.4, bend: 0.62, width: 0.04, phase: 0.2 },
  { length: 7.8, height: 0.8, lateral: 1.7, bend: 0.36, width: 0.034, phase: 2.5 },
  { length: 7.1, height: 2.6, lateral: -2.2, bend: 0.27, width: 0.031, phase: 4.1 },
  { length: 6.2, height: 1.2, lateral: 2.8, bend: 0.21, width: 0.028, phase: 5.4 },
];

const _target = new THREE.Vector3();
const _wind = new THREE.Vector3();
const _up = new THREE.Vector3();
const _side = new THREE.Vector3();
const _playerPosition = new THREE.Vector3();
const _playerForward = new THREE.Vector3();
const _spawnPosition = new THREE.Vector3();
const _surfaceDirection = new THREE.Vector3();

interface GustSlotState {
  activeUntil: number;
}

function createWindRibbonGeometry(): THREE.BufferGeometry {
  const vertexCount = RIBBONS.length * (SEGMENTS + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const shape0 = new Float32Array(vertexCount * 4);
  const shape1 = new Float32Array(vertexCount * 4);
  const indices: number[] = [];

  let vertex = 0;
  for (const ribbon of RIBBONS) {
    const baseVertex = vertex;
    for (let segment = 0; segment <= SEGMENTS; segment++) {
      const t = segment / SEGMENTS;
      for (const ribbonSide of [-1, 1]) {
        const attributeOffset = vertex * 4;
        shape0[attributeOffset] = t;
        shape0[attributeOffset + 1] = ribbonSide;
        shape0[attributeOffset + 2] = ribbon.phase;
        shape0[attributeOffset + 3] = ribbon.length;
        shape1[attributeOffset] = ribbon.height;
        shape1[attributeOffset + 1] = ribbon.lateral;
        shape1[attributeOffset + 2] = ribbon.bend;
        shape1[attributeOffset + 3] = ribbon.width;
        vertex += 1;
      }
    }

    for (let segment = 0; segment < SEGMENTS; segment++) {
      const current = baseVertex + segment * 2;
      const next = current + 2;
      indices.push(current, next, current + 1, next, next + 1, current + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('windShape0', new THREE.BufferAttribute(shape0, 4));
  geometry.setAttribute('windShape1', new THREE.BufferAttribute(shape1, 4));
  geometry.setIndex(indices);
  return geometry;
}

function createWindRibbonMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const shader = createWindRibbonShader();
  material.vertexNode = shader.vertexNode;
  material.colorNode = shader.colorNode;
  material.opacityNode = shader.opacityNode;
  return material;
}

export default function PlayerWindEffect() {
  const world = useWorld();
  const gustRefs = useRef<(THREE.Group | null)[]>([]);
  const gustStatesRef = useRef<GustSlotState[]>(
    Array.from({ length: GUST_SLOT_COUNT }, () => ({ activeUntil: 0 })),
  );
  const elapsedRef = useRef(0);
  const nextSpawnRef = useRef(0);
  const geometry = useMemo(() => createWindRibbonGeometry(), []);
  const material = useMemo(() => createWindRibbonMaterial(), []);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame((_, delta) => {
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
      if (slot.activeUntil > 0 && elapsed >= slot.activeUntil) {
        slot.activeUntil = 0;
        const gust = gustRefs.current[index];
        if (gust) gust.visible = false;
      }
    });

    if (!hasPlayer || windUniforms.visualStrength.value < 0.08) return;
    if (elapsed < nextSpawnRef.current) return;

    const slotIndex = gustStatesRef.current.findIndex((slot) => slot.activeUntil === 0);
    if (slotIndex < 0) {
      nextSpawnRef.current = elapsed + 0.16;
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
    const height = 0.35 + Math.random() * 3.8;
    _spawnPosition.copy(_playerPosition)
      .addScaledVector(_wind, Math.cos(angle) * radius)
      .addScaledVector(_side, Math.sin(angle) * radius);
    const playerRadius = _playerPosition.length();
    if (playerRadius > MAX_SPAWN_RADIUS * 2) {
      _surfaceDirection.copy(_spawnPosition).normalize();
      _spawnPosition.copy(_surfaceDirection).multiplyScalar(playerRadius + height);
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

    gustStatesRef.current[slotIndex].activeUntil = elapsed + 1.7 + Math.random() * 1.8;
    nextSpawnRef.current = elapsed + 0.24 + Math.random() * 0.52;
  });

  return (
    <group>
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
            material={material}
            frustumCulled={false}
            renderOrder={20}
          />
        </group>
      ))}
    </group>
  );
}
