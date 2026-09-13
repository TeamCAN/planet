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

export default function ShaderCompileTracker() {
  const lastCompiledTotal = useRef(-1);
  const compiledKeysRef = useRef(new Set<string>());
  const preparedTaskIdsRef = useRef(new Set<number>());
  const preparationRunRef = useRef<Promise<void>>(Promise.resolve());
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const get = useThree((state) => state.get);
  const { active, progress, total } = useProgress();
  const preparationTasks = useGpuPreparationTasks();
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const readyToCompile = !active
    && (total === 0 || progress >= 100)
    && sceneProgress >= 100
    && playerSpawnStatus !== 'resolving';

  useEffect(() => {
    if (!readyToCompile) return;
    const pendingTasks = preparationTasks.filter((task) => !preparedTaskIdsRef.current.has(task.id));
    if (total === lastCompiledTotal.current && pendingTasks.length === 0) {
      useLoadingStore.getState().setShaderStatus('complete');
      return;
    }

    let disposed = false;
    const firstFrame = requestAnimationFrame(() => {
      if (disposed) return;

      const loadingStore = useLoadingStore.getState();
      const camera = get().camera;
      const nextFrame = createNextFrame();
      // Compiling cloned renderables in a synthetic scene is unsafe for the
      // current WebGPU/TSL stack: CSM nodes lose their live camera and several
      // node materials are built in the vertex stage without uv/normal data.
      // Let those programs compile against their real objects during loading.
      const automaticTasks: AutomaticGpuPreparationTask[] = ENABLE_SYNTHETIC_SCENE_COMPILATION
        ? collectAutomaticGpuTasks(scene, compiledKeysRef.current)
        : [];
      const customTasks = pendingTasks.filter((task) => task.prepare);
      loadingStore.setShaderStatus('compiling');
      loadingStore.beginGpuPreparation(automaticTasks.length + customTasks.length);
      const run = preparationRunRef.current.then(async () => {
        if (disposed) return;
        await compileInitialGpuPrograms(
          gl,
          scene,
          camera,
          automaticTasks,
          pendingTasks,
          customTasks,
          compiledKeysRef.current,
          nextFrame,
          (completed, label) => useLoadingStore.getState().setGpuPreparationCompleted(completed, label),
          () => disposed,
        );
      });
      preparationRunRef.current = run.catch(() => undefined);
      void run
        .then(() => {
          if (disposed) return;
          for (const task of pendingTasks) preparedTaskIdsRef.current.add(task.id);
          lastCompiledTotal.current = total;
          useLoadingStore.getState().setShaderStatus('complete');
        }).catch((error: unknown) => {
          if (disposed) return;
          useLoadingStore.getState().setShaderStatus('idle');
          console.error('셰이더 사전 컴파일 실패', error);
        });
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(firstFrame);
    };
  }, [get, gl, preparationTasks, readyToCompile, scene, total]);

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
  const preparationScene = createPreparationScene(scene);
  const compileCamera = camera.clone();
  for (const task of tasks) {
    onStart?.(task);
    await nextFrame();
    await compileAutomaticTask(gl, preparationScene, compileCamera, task);
    compiledKeys.add(task.key);
    onComplete?.(task);
    await nextFrame();
  }
}

async function compileAutomaticTask(
  gl: RootState['gl'],
  preparationScene: THREE.Scene,
  camera: THREE.Camera,
  task: AutomaticGpuPreparationTask,
): Promise<void> {
  const clone = cloneRenderableObject(task.sources[0]);
  clone.name = `gpu-auto-${task.label}`;
  clone.visible = true;
  clone.frustumCulled = false;
  preparationScene.add(clone);
  try {
    await gl.compileAsync(preparationScene, camera);
  } finally {
    preparationScene.remove(clone);
  }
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
