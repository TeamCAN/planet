import { WaterMaterial } from '@/features/graphic/materials/WaterMaterial';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFBO } from '@react-three/drei';
import Geometry from './Geometry';
import { getTimeLightState } from '@/features/time/timeRuntime';
import { useCullableGeometry } from './hooks/useCullableObject';
import { CULLING_PREPARE_FRAME_PRIORITY } from './culling/PlanetCullingRoot';

const _depthPassScale = 1.0;
const _depthOnlyMaterial = new THREE.MeshDepthMaterial();
const _viewLightDirection = new THREE.Vector3();
const WATER_RENDER_LAYER = 1;

interface WaterRendererProps {
  physics?: boolean;
}

interface WaterChunkProps {
  readonly geometry: THREE.BufferGeometry;
  readonly index: number;
  readonly setMeshRef: (index: number, mesh: THREE.Mesh | null) => void;
  readonly setMaterialRef: (index: number, material: THREE.ShaderMaterial | null) => void;
}

function WaterChunk({ geometry, index, setMeshRef, setMaterialRef }: WaterChunkProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  useCullableGeometry(meshRef, geometry, { insideBehavior: 'show' });

  return (
    <mesh
      ref={(mesh) => {
        meshRef.current = mesh;
        mesh?.layers.set(WATER_RENDER_LAYER);
        setMeshRef(index, mesh);
      }}
      geometry={geometry}
      receiveShadow
    >
      <WaterMaterial
        ref={(material) => setMaterialRef(index, material as THREE.ShaderMaterial | null)}
        transparent
        depthWrite={false}
        side={THREE.FrontSide}
      />
    </mesh>
  );
}

// 굴절 및 깊이 기반 물 셰이더로 행성의 해수면 청크 렌더링
const Water = ({ physics = true }: WaterRendererProps) => {
  const { size, camera, gl, scene } = useThree();

  const geo = useMemo(() => new Geometry(), []);
  const chunks = geo.waterGeometry;

  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const materialRefs = useRef<(THREE.ShaderMaterial | null)[]>([]);
  const setMeshRef = (index: number, mesh: THREE.Mesh | null) => {
    chunkRefs.current[index] = mesh;
  };
  const setMaterialRef = (index: number, material: THREE.ShaderMaterial | null) => {
    materialRefs.current[index] = material;
  };

  const depthWidth = Math.max(1, Math.floor(size.width * _depthPassScale));
  const depthHeight = Math.max(1, Math.floor(size.height * _depthPassScale));
  const depthTexture = useMemo(
    () => new THREE.DepthTexture(depthWidth, depthHeight),
    [depthWidth, depthHeight],
  );

  const renderTarget = useFBO(depthWidth, depthHeight, {
    depthBuffer: true,
    depthTexture,
  });

  // Per-frame update: render a depth-only pass of the terrain (excluding water) for refraction,
  // update occlusion culling, and sync shared shader uniforms across all water chunks
  useFrame((state) => {
    camera.layers.enable(WATER_RENDER_LAYER);

    if (physics) {
      // 깊이 패스 동안 렌더 타깃의 depthTexture를 샘플링하지 않도록 언바인드
      for (let i = 0; i < materialRefs.current.length; i++) {
        const m = materialRefs.current[i];
        if (m) m.uniforms.tDepth.value = null;
      }

      // 워터 전용 레이어를 제외한 지형 depth pass
      const originalLayerMask = camera.layers.mask;
      const originalOverrideMaterial = scene.overrideMaterial;
      const originalShadowAutoUpdate = gl.shadowMap.autoUpdate;
      camera.layers.set(0);
      scene.overrideMaterial = _depthOnlyMaterial;
      gl.shadowMap.autoUpdate = false;

      const oldTarget = gl.getRenderTarget();
      gl.setRenderTarget(renderTarget);
      gl.clear(true, true, true);

      try {
        gl.render(scene, camera);
      } finally {
        gl.setRenderTarget(oldTarget);
        camera.layers.mask = originalLayerMask;
        scene.overrideMaterial = originalOverrideMaterial;
        gl.shadowMap.autoUpdate = originalShadowAutoUpdate;
      }

    }

    // 모든 청크가 동일한 유니폼을 공유하도록 일괄 업데이트
    const time = state.clock.getElapsedTime();
    const light = getTimeLightState();
    _viewLightDirection
      .copy(light.direction)
      .negate()
      .transformDirection(camera.matrixWorldInverse);
    for (let i = 0; i < materialRefs.current.length; i++) {
      const m = materialRefs.current[i];
      if (!m) continue;
      m.uniforms.uTime.value = time;
      m.uniforms.uResolution.value.set(depthWidth, depthHeight);
      m.uniforms.cameraNear.value = camera.near;
      m.uniforms.cameraFar.value = camera.far;
      m.uniforms.tDepth.value = physics ? renderTarget.depthTexture : null;
      m.uniforms.uDepthEnabled.value = physics ? 1 : 0;
      m.uniforms.uProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
      m.uniforms.uCameraMatrixWorld.value.copy(camera.matrixWorld);
      m.uniforms.uLightDirection.value.copy(_viewLightDirection);
      m.uniforms.uLightColor.value.copy(light.color);
      m.uniforms.uLightIntensity.value = light.intensity;

      const mesh = chunkRefs.current[i];
      if (mesh) mesh.getWorldPosition(m.uniforms.uPlanetCenter.value);
    }
  }, CULLING_PREPARE_FRAME_PRIORITY);

  // JSX for the visible water mesh chunks, shared between the physics and non-physics render paths
  const waterChunks = (
    <group>
      {chunks.map((chunkGeo, index) => (
        <WaterChunk
          key={index}
          geometry={chunkGeo}
          index={index}
          setMeshRef={setMeshRef}
          setMaterialRef={setMaterialRef}
        />
      ))}
    </group>
  );

  if (!physics) {
    return waterChunks;
  }

  return (
    <>
      {waterChunks}
    </>
  );
};

// Public entry point wrapping the internal Water component
export default function WaterRenderer(props: WaterRendererProps) {
  return <Water {...props} />;
}
