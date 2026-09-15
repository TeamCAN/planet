import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useProgress } from '@react-three/drei';
import { useThree, type RootState } from '@react-three/fiber';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import {
  useGpuPreparationTasks,
  type GpuPreparationTask,
} from '@/features/graphic/gpuPreparation/GpuPreparationRegistry';

type RenderableObject = THREE.Object3D & {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
};

interface AutomaticGpuPreparationTask {
  key: string;
  label: string;
  sources: RenderableObject[];
}

const ENABLE_SYNTHETIC_SCENE_COMPILATION = false;

export default function ShaderCompileTracker({ waitForGameplay = true }: { waitForGameplay?: boolean }) {
  const compiledKeysRef = useRef(new Set<string>());
  const preparedTaskIdsRef = useRef(new Set<number>());
  const compileQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastRequestKeyRef = useRef('');
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const get = useThree((state) => state.get);
  const { active, progress, total } = useProgress();
  const preparationTasks = useGpuPreparationTasks();
  const sceneReady = useLoadingStore((state) => state.sceneProgress >= 100);
  const spawnReady = useLoadingStore((state) => state.playerSpawnStatus !== 'resolving');
  const resourcesReady = !active
    && (total === 0 || progress >= 100);
  const readyForFinalPass = !waitForGameplay || (sceneReady && spawnReady);

  useEffect(() => {
    if (!resourcesReady) return;

    const requestKey = [
      total,
      readyForFinalPass ? 'final' : 'initial',
      preparationTasks.map((task) => task.id).join(','),
    ].join('|');
    if (requestKey === lastRequestKeyRef.current) return;
    lastRequestKeyRef.current = requestKey;

    let disposed = false;
    const firstFrame = requestAnimationFrame(() => {
      compileQueueRef.current = compileQueueRef.current.then(async () => {
        if (disposed) return;
        const loadingStore = useLoadingStore.getState();
        const camera = get().camera;
        const nextFrame = createNextFrame();
        // 현재 WebGPU/TSL 조합에서는 실제 장면의 노드 컨텍스트로 준비
        const automaticTasks = ENABLE_SYNTHETIC_SCENE_COMPILATION
          ? collectAutomaticGpuTasks(scene, compiledKeysRef.current)
          : [];
        const customTasks = preparationTasks.filter((task) => (
          task.prepare && !preparedTaskIdsRef.current.has(task.id)
        ));
        loadingStore.setShaderStatus('compiling');
        loadingStore.beginGpuPreparation(automaticTasks.length + customTasks.length);
        try {
          await compileInitialGpuPrograms(
            gl,
            scene,
            camera,
            automaticTasks,
            preparationTasks,
            customTasks,
            compiledKeysRef.current,
            preparedTaskIdsRef.current,
            nextFrame,
            (completed, label) => useLoadingStore.getState().setGpuPreparationCompleted(completed, label),
            () => disposed,
          );
        } catch (error: unknown) {
          if (disposed) return;
          useLoadingStore.getState().setShaderStatus('idle');
          lastRequestKeyRef.current = '';
          console.error('셰이더 사전 컴파일 실패', error);
          return;
        }
        if (!disposed && readyForFinalPass) useLoadingStore.getState().setShaderStatus('complete');
      });
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(firstFrame);
      if (lastRequestKeyRef.current === requestKey) lastRequestKeyRef.current = '';
    };
  }, [get, gl, preparationTasks, readyForFinalPass, resourcesReady, scene, total]);

  return null;
}

function createNextFrame(): () => Promise<void> {
  return () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function compileInitialGpuPrograms(
  gl: RootState['gl'],
  scene: THREE.Scene,
  camera: THREE.Camera,
  automaticTasks: readonly AutomaticGpuPreparationTask[],
  registeredTasks: readonly GpuPreparationTask[],
  customTasks: readonly GpuPreparationTask[],
  compiledKeys: Set<string>,
  preparedTaskIds: Set<number>,
  nextFrame: () => Promise<void>,
  onProgress: (completed: number, label: string) => void,
  isCancelled: () => boolean,
): Promise<void> {
  let completed = 0;
  try {
    await compileAutomaticGpuTasks(
      gl,
      scene,
      camera,
      automaticTasks,
      compiledKeys,
      nextFrame,
      (task) => onProgress(completed, task.label),
      (task) => {
        completed += 1;
        onProgress(completed, task.label);
      },
    );
    if (isCancelled()) return;
    for (const task of registeredTasks) {
      if (!task.prepare) task.reveal();
    }

    for (const task of customTasks) {
      if (isCancelled()) return;
      onProgress(completed, task.label);
      await nextFrame();
      // 동기 후처리 준비 전에 갱신된 단계가 실제 화면에 그려질 시간 확보
      await nextFrame();
      if (isCancelled()) return;
      await task.prepare?.();
      completed += 1;
      onProgress(completed, task.label);
      preparedTaskIds.add(task.id);
      task.reveal();
      await nextFrame();
    }
  } catch (error) {
    for (const task of registeredTasks) task.reveal();
    throw error;
  }
}

async function compileAutomaticGpuTasks(
  gl: RootState['gl'],
  scene: THREE.Scene,
  camera: THREE.Camera,
  tasks: readonly AutomaticGpuPreparationTask[],
  compiledKeys: Set<string>,
  nextFrame: () => Promise<void>,
  onStart?: (task: AutomaticGpuPreparationTask) => void,
  onComplete?: (task: AutomaticGpuPreparationTask) => void,
): Promise<void> {
  if (tasks.length === 0) return;

  const preparationScene = createPreparationScene(scene);
  const compileCamera = camera.clone();
  const clones = tasks.map((task) => {
    const clone = cloneRenderableObject(task.sources[0]);
    clone.name = `gpu-auto-${task.label}`;
    clone.visible = true;
    clone.frustumCulled = false;
    preparationScene.add(clone);
    return clone;
  });

  for (const task of tasks) onStart?.(task);
  await nextFrame();
  try {
    await gl.compileAsync(preparationScene, compileCamera);
    for (const task of tasks) {
      compiledKeys.add(task.key);
      onComplete?.(task);
    }
  } finally {
    for (const clone of clones) preparationScene.remove(clone);
  }
  await nextFrame();
}

function collectAutomaticGpuTasks(
  scene: THREE.Scene,
  compiledKeys: ReadonlySet<string>,
): AutomaticGpuPreparationTask[] {
  const taskByKey = new Map<string, AutomaticGpuPreparationTask>();
  scene.traverse((object) => {
    if (!isRenderableObject(object) || object.userData.gpuPreparationIgnore) return;
    const key = createRenderableProgramKey(object);
    if (compiledKeys.has(key)) return;
    const existing = taskByKey.get(key);
    if (existing) {
      existing.sources.push(object);
      return;
    }
    taskByKey.set(key, {
      key,
      label: getRenderableLabel(object),
      sources: [object],
    });
  });
  return [...taskByKey.values()];
}

function isRenderableObject(object: THREE.Object3D): object is RenderableObject {
  const candidate = object as Partial<RenderableObject>;
  return candidate.geometry instanceof THREE.BufferGeometry
    && Boolean(candidate.material)
    && (
      object instanceof THREE.Mesh
      || object instanceof THREE.Line
      || object instanceof THREE.Points
      || object instanceof THREE.Sprite
    );
}

function createRenderableProgramKey(object: RenderableObject): string {
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  const attributes = Object.entries(object.geometry.attributes)
    .map(([name, attribute]) => `${name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}`)
    .sort()
    .join(',');
  const morphAttributes = Object.entries(object.geometry.morphAttributes)
    .map(([name, values]) => `${name}:${values.length}`)
    .sort()
    .join(',');
  const objectKind = object instanceof THREE.InstancedMesh
    ? 'instanced'
    : object instanceof THREE.SkinnedMesh
      ? 'skinned'
      : object.type;
  return [
    objectKind,
    materials.map(createMaterialProgramKey).join(','),
    attributes,
    morphAttributes,
    object.geometry.index ? 'indexed' : 'non-indexed',
    object.castShadow ? 'cast' : 'no-cast',
    object.receiveShadow ? 'receive' : 'no-receive',
  ].join('|');
}

function createMaterialProgramKey(material: THREE.Material): string {
  const values = Object.keys(material)
    .filter((property) => !/^(is[A-Z]|_)|^(visible|version|uuid|name|opacity|userData)$/.test(property))
    .sort()
    .map((property) => {
      const value = (material as unknown as Record<string, unknown>)[property];
      if (value === null || value === undefined) return `${property}:${String(value)}`;
      if (typeof value === 'number') return `${property}:${value === 0 ? 0 : 1}`;
      if (typeof value !== 'object') return `${property}:${String(value)}`;
      if ('isTexture' in value) {
        const texture = value as THREE.Texture;
        return `${property}:texture:${texture.mapping}:${texture.magFilter}:${texture.minFilter}:${texture.wrapS}:${texture.wrapT}`;
      }
      return `${property}:object`;
    });
  return `${material.type}:${material.customProgramCacheKey()}:${values.join(';')}`;
}

function getRenderableLabel(object: RenderableObject): string {
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  return object.name
    || materials.find((material) => material.name)?.name
    || object.geometry.name
    || materials[0]?.type
    || object.type;
}

function cloneRenderableObject(source: RenderableObject): RenderableObject {
  if (source instanceof THREE.InstancedMesh) {
    const clone = new THREE.InstancedMesh(source.geometry, source.material, 1);
    clone.castShadow = source.castShadow;
    clone.receiveShadow = source.receiveShadow;
    return clone as RenderableObject;
  }
  return source.clone(false) as RenderableObject;
}

function createPreparationScene(source: THREE.Scene): THREE.Scene {
  const scene = new THREE.Scene();
  scene.environment = source.environment;
  scene.background = source.background;
  scene.backgroundBlurriness = source.backgroundBlurriness;
  scene.backgroundIntensity = source.backgroundIntensity;
  scene.fog = source.fog;
  source.traverse((object) => {
    if (object instanceof THREE.Light) scene.add(object.clone());
  });
  return scene;
}
