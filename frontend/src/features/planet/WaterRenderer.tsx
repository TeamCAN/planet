import { planetSettings } from './constants';
import { WaterMaterial } from '@/features/graphic/materials/WaterMaterial';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BallCollider, RigidBody } from '@react-three/rapier';
import { useCameraStore } from '../camera/stores/useCameraStore';
import { UnderwaterFog } from './UnderwaterFog';
import { useFBO } from '@react-three/drei';
import { COLLISION_GROUPS } from '@/global/constants';
import Geometry from './Geometry';
import { useChunkOcclusionCulling } from './hooks/useChunkOcclusionCulling';

const _waterRadius = planetSettings.radius + planetSettings.seaLevel;
const _waterSensorBias = 0.6;

interface WaterRendererProps {
  physics?: boolean;
  fog?: boolean;
}

// Renders the planet's ocean surface as chunked meshes with a refraction/depth-based water shader,
// plus an optional physics sensor collider and underwater fog effect
const Water = ({ physics = true, fog = true }: WaterRendererProps) => {
  const cameraStore = useCameraStore();
  const { size, camera, gl, scene } = useThree();

  const geo = useMemo(() => new Geometry(), []);
  const chunks = geo.waterGeometry;

  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const materialRefs = useRef<(THREE.ShaderMaterial | null)[]>([]);

  const depthTexture = useMemo(
    () => new THREE.DepthTexture(size.width, size.height),
    [size.width, size.height],
  );

  const renderTarget = useFBO(size.width, size.height, {
    depthBuffer: true,
    depthTexture,
  });

  const updateOcclusion = useChunkOcclusionCulling({
    chunks,
    chunkRefs,
    occluderRadius: _waterRadius,
    insideBehavior: 'show',
  });

  // Per-frame update: render a depth-only pass of the terrain (excluding water) for refraction,
  // update occlusion culling, and sync shared shader uniforms across all water chunks
  useFrame((state) => {
    if (physics) {
      // 깊이 패스 동안 렌더 타깃의 depthTexture를 샘플링하지 않도록 언바인드
      for (let i = 0; i < materialRefs.current.length; i++) {
        const m = materialRefs.current[i];
        if (m) m.uniforms.tDepth.value = null;
      }

      // 모든 워터 청크 숨기고 지형 레이어만 깊이 패스로 렌더
      for (let i = 0; i < chunkRefs.current.length; i++) {
        const mesh = chunkRefs.current[i];
        if (mesh) mesh.visible = false;
      }

      const originalLayer = Number.isInteger(Math.log2(camera.layers.mask))
        ? Math.log2(camera.layers.mask)
        : 0;
      camera.layers.set(0);

      const oldTarget = gl.getRenderTarget();
      gl.setRenderTarget(renderTarget);
      gl.clear(true, true, true);

      scene.traverse((obj) => {
      if (obj) {
        obj.updateMatrixWorld();
      }
    });

      gl.render(scene, camera);

      gl.setRenderTarget(oldTarget);
      camera.layers.set(originalLayer);

      for (let i = 0; i < chunkRefs.current.length; i++) {
        const mesh = chunkRefs.current[i];
        if (mesh) mesh.visible = true;
      }
    }

    updateOcclusion(state.camera);

    // 모든 청크가 동일한 유니폼을 공유하도록 일괄 업데이트
    const time = state.clock.getElapsedTime();
    for (let i = 0; i < materialRefs.current.length; i++) {
      const m = materialRefs.current[i];
      if (!m) continue;
      m.uniforms.uTime.value = time;
      m.uniforms.uResolution.value.set(size.width, size.height);
      m.uniforms.cameraNear.value = camera.near;
      m.uniforms.cameraFar.value = camera.far;
      m.uniforms.tDepth.value = physics ? renderTarget.depthTexture : null;
      m.uniforms.uDepthEnabled.value = physics ? 1 : 0;
      m.uniforms.uFoamThickness.value = 0.2;
      m.uniforms.uProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
      m.uniforms.uCameraMatrixWorld.value.copy(camera.matrixWorld);

      const mesh = chunkRefs.current[i];
      if (mesh) mesh.getWorldPosition(m.uniforms.uPlanetCenter.value);
    }
  });

  // JSX for the visible water mesh chunks, shared between the physics and non-physics render paths
  const waterChunks = (
    <group>
      {chunks.map((chunkGeo, index) => (
        <mesh
          key={index}
          ref={(el) => { chunkRefs.current[index] = el; }}
          geometry={chunkGeo}
          receiveShadow
        >
          <WaterMaterial
            ref={(m) => { materialRefs.current[index] = m as THREE.ShaderMaterial | null; }}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );

  if (!physics) {
    return waterChunks;
  }

  return (
    <>
      {fog && <UnderwaterFog isUnderwater={cameraStore.isUnderWater} />}
      <RigidBody
        type="dynamic"
        gravityScale={0}
        name="waterCollider"
        colliders={false}
        onIntersectionEnter={(e) => {
          if (e.other.rigidBodyObject?.name === "playerCamera") cameraStore.setIsUnderWater(true);
        }}
        onIntersectionExit={(e) => {
          if (e.other.rigidBodyObject?.name === "playerCamera") cameraStore.setIsUnderWater(false);
        }}
      >
        <BallCollider args={[_waterRadius - _waterSensorBias]} sensor={true} collisionGroups={COLLISION_GROUPS.WATER} />
      </RigidBody>
      {waterChunks}
    </>
  );
};

// Public entry point wrapping the internal Water component
export default function WaterRenderer(props: WaterRendererProps) {
  return <Water {...props} />;
}
