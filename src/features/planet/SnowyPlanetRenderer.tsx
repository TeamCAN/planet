import { RigidBody } from '@react-three/rapier';
import { useFrame } from '@react-three/fiber';
import Geometry from './Geometry';
import WaterRenderer from './WaterRenderer';
import * as THREE from 'three';
import { useRef, useMemo, useContext } from 'react';
import { planetSettings } from './constants';
import { useCameraStore } from '../camera/stores/useCameraStore';
import { LevaContext } from '@/global/components/canvas/helpers/LevaProvider';

const PLANET_MIN_RADIUS = planetSettings.radius + planetSettings.seaLevel;

const SnowyPlanet = () => {
  const geo = useMemo(() => new Geometry(), []);
  const chunks = geo.snowyPlanetGeometry;

  const chunkRefs = useRef<(THREE.Mesh | null)[]>([]);

  const chunkBounds = useMemo(() => {
    return chunks.map((chunkGeo) => {
      if (!chunkGeo.boundingSphere) {
        chunkGeo.computeBoundingSphere();
      }
      const sphere = chunkGeo.boundingSphere!;
      return {
        center: sphere.center.clone(),       // 청크 로컬 중심
        radius: sphere.radius,               // 청크 bounding sphere 반지름
      };
    });
  }, [chunks]);

  // 매 프레임 재사용할 임시 벡터들 (할당 비용 회피)
  const tmp = useRef({
    camToPlanet: new THREE.Vector3(),
    camToChunk: new THREE.Vector3(),
    camToChunkDir: new THREE.Vector3(),
    closest: new THREE.Vector3(),
  });

  const cameraStore = useCameraStore.getState();
  const targetCameraRef = cameraStore.basicCameraRef;
  const { debugCamera } = useContext(LevaContext);
  useFrame(({ camera }) => {
    const { camToPlanet, camToChunk, camToChunkDir, closest } = tmp.current;

    const referenceCamera = (debugCamera && targetCameraRef) 
      ? targetCameraRef
      : camera;

    // 카메라 위치에만 의존하는 값은 프레임당 한 번만 계산
    camToPlanet.subVectors(new THREE.Vector3(0, 0, 0), referenceCamera.position);
    const camDistSq = camToPlanet.lengthSq();
    const camDist = Math.sqrt(camDistSq);

    const insidePlanet = camDist < PLANET_MIN_RADIUS;

    for (let i = 0; i < chunks.length; i++) {
      const mesh = chunkRefs.current[i];
      if (!mesh) continue;

      if (insidePlanet) {
        mesh.visible = false;
        continue;
      }

      // 카메라에서 청크 중심으로 향하는 벡터
      const bounds = chunkBounds[i];
      camToChunk.copy(bounds.center).sub(referenceCamera.position);

      // 카메라에서 청크 중심까지의 방향
      camToChunkDir.copy(camToChunk).normalize();

      let occluded = false;
      const t = camToPlanet.dot(camToChunkDir);
      if (t > 0) {
        const camToChunkLen = camToChunk.length();

        // 광선과 행성 중심 사이 최소거리
        closest.copy(referenceCamera.position).addScaledVector(camToChunkDir, t);
        const minDist = closest.distanceTo(new THREE.Vector3(0, 0, 0));

        if (minDist < PLANET_MIN_RADIUS) {
          // 광선이 행성과 교차하는 지점 거리 계산 (tEnter)
          const halfChord = Math.sqrt(
            PLANET_MIN_RADIUS ** 2 - minDist ** 2
          );
          const tEnter = t - halfChord;

          // 청크의 가장 가까운 면이 행성과의 교점보다 멀면 가려진 것
          if (camToChunkLen - bounds.radius > tEnter) {
            occluded = true;
          }
        }
      }

      mesh.visible = !occluded;
    }
  });

  return (
    <>
      <group>
        {chunks.map((chunkGeo, index) => (
          <RigidBody
            key={index}
            type="fixed"
            colliders="trimesh"
          >
            <mesh
              ref={(el) => { chunkRefs.current[index] = el; }}
              geometry={chunkGeo}
              receiveShadow
              castShadow
            >
              <meshStandardMaterial
                vertexColors
                roughness={1}
                metalness={0.05}
                flatShading={true}
              />
            </mesh>
          </RigidBody>
        ))}
      </group>
      <WaterRenderer />
    </>
  );
};

export default function SnowyPlanetRenderer() {
  return <SnowyPlanet />;
}