import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useWorld } from 'koota/react';
import * as THREE from 'three';
import { Cullable } from '@/core/traits/Cullable';
import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { useLevaRuntimeStore } from '@/global/stores/useLevaRuntimeStore';

const MAX_DEBUG_BOUNDS = 512;
const visibleColor = new THREE.Color('#35df85');
const hiddenColor = new THREE.Color('#fa6565');
const _sphere = new THREE.Sphere();
const _matrix = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _rotation = new THREE.Quaternion();

export function PlanetCullingDebugOverlay({ coordinateRoot }: { coordinateRoot: THREE.Group | null }) {
  const world = useWorld();
  const scene = useThree((state) => state.scene);
  const debugCamera = useLevaRuntimeStore((state) => state.debugCamera);
  const showCulling = useLevaRuntimeStore((state) => state.showCulling);
  const showCullingBounds = useLevaRuntimeStore((state) => state.showCullingBounds);
  const active = debugCamera && showCulling && showCullingBounds;
  const boundsMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const cameraHelperRef = useRef<THREE.CameraHelper | null>(null);

  useEffect(() => {
    if (!active) return;
    const geometry = new THREE.SphereGeometry(1, 8, 6);
    const material = new THREE.MeshBasicMaterial({ wireframe: true, depthTest: false, toneMapped: false });
    const mesh = new THREE.InstancedMesh(geometry, material, MAX_DEBUG_BOUNDS);
    mesh.name = 'main-camera-culling-bounds';
    mesh.frustumCulled = false;
    mesh.renderOrder = 1000;
    mesh.count = 0;
    const cameraHelper = new THREE.CameraHelper(new THREE.PerspectiveCamera());
    cameraHelper.name = 'main-camera-frustum';
    cameraHelper.frustumCulled = false;
    boundsMeshRef.current = mesh;
    cameraHelperRef.current = cameraHelper;
    scene.add(cameraHelper, mesh);
    return () => {
      scene.remove(cameraHelper, mesh);
      boundsMeshRef.current = null;
      cameraHelperRef.current = null;
      geometry.dispose();
      material.dispose();
      cameraHelper.dispose();
    };
  }, [active, scene]);

  useFrame(() => {
    if (!active || !coordinateRoot) return;
    const boundsMesh = boundsMeshRef.current;
    const cameraHelper = cameraHelperRef.current;
    if (!boundsMesh || !cameraHelper) return;
    const mainCamera = useCameraStore.getState().basicCameraRef;
    if (!mainCamera) return;
    mainCamera.updateWorldMatrix(true, false);
    cameraHelper.camera = mainCamera;
    cameraHelper.matrix = mainCamera.matrixWorld;
    cameraHelper.update();
    coordinateRoot.updateWorldMatrix(true, false);

    let count = 0;
    const addSphere = (sphere: THREE.Sphere, visible: boolean) => {
      if (count >= MAX_DEBUG_BOUNDS) return;
      _sphere.copy(sphere).applyMatrix4(coordinateRoot.matrixWorld);
      _scale.setScalar(_sphere.radius);
      _matrix.compose(_sphere.center, _rotation, _scale);
      boundsMesh.setMatrixAt(count, _matrix);
      boundsMesh.setColorAt(count, visible ? visibleColor : hiddenColor);
      count++;
    };

    world.query(Cullable).updateEach(([target]) => {
      if (target.coordinateRoot !== coordinateRoot || count >= MAX_DEBUG_BOUNDS) return;
      if (target.kind === 'object') {
        if (target.localBoundingSphere) addSphere(target.localBoundingSphere, target.object.visible);
        return;
      }
      if (target.viewRole === 'shadow') return;
      const visibleIndices = new Set(target.visibleIndices);
      for (let index = 0; index < target.instances.length && count < MAX_DEBUG_BOUNDS; index++) {
        addSphere(target.instances[index].localBoundingSphere, visibleIndices.has(index));
      }
    });
    boundsMesh.count = count;
    boundsMesh.instanceMatrix.needsUpdate = true;
    if (boundsMesh.instanceColor) boundsMesh.instanceColor.needsUpdate = true;
  });

  return null;
}
