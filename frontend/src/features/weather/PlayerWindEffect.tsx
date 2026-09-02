import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { IsPlayer } from '@/core/traits/IsPlayer';
import { CharacterRef } from '@/core/traits/CharacterRef';
import { createWindRibbonShader } from '@/features/graphic/shader/tsl/windRibbonShader';

interface RibbonDefinition {
  length: number;
  height: number;
  lateral: number;
  bend: number;
  width: number;
  phase: number;
}

const SEGMENTS = 72;
const WORLD_WIND_DIRECTION = new THREE.Vector3(1, 0.08, 0.38).normalize();
const RIBBONS: readonly RibbonDefinition[] = [
  { length: 7.6, height: 2.15, lateral: -0.2, bend: 0.62, width: 0.04, phase: 0.2 },
  { length: 5.8, height: 1.25, lateral: 0.88, bend: 0.36, width: 0.034, phase: 2.5 },
  { length: 5.1, height: 2.7, lateral: -1.02, bend: 0.27, width: 0.031, phase: 4.1 },
  { length: 4.2, height: 0.78, lateral: -0.72, bend: 0.21, width: 0.028, phase: 5.4 },
];

const _target = new THREE.Vector3();
const _wind = new THREE.Vector3();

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
  const anchorRef = useRef<THREE.Group>(null!);
  const geometry = useMemo(() => createWindRibbonGeometry(), []);
  const material = useMemo(() => createWindRibbonMaterial(), []);

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;

    world.query(IsPlayer, CharacterRef).updateEach(([, controller]) => {
      const position = controller.visualPosition;
      const up = controller.up;
      anchor.position.copy(position);
      anchor.up.copy(up);

      _wind.copy(WORLD_WIND_DIRECTION).addScaledVector(up, -WORLD_WIND_DIRECTION.dot(up));
      if (_wind.lengthSq() < 0.0001) _wind.copy(controller.planarForward);
      _wind.normalize();
      _target.copy(position).add(_wind);
      anchor.lookAt(_target);
    });
  });

  return (
    <group ref={anchorRef}>
      <mesh
        geometry={geometry}
        material={material}
        frustumCulled={false}
        renderOrder={20}
      />
    </group>
  );
}
