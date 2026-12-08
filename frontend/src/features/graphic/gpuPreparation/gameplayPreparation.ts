import { Mesh, type Camera, type LightShadow, type Object3D, type Scene } from 'three';
import { createPreparationBudget } from './preparationBudget';
import { compileSceneView } from './sceneViewPreparation';

export type PreparationView = <T>(operation: () => T) => T;
type PrepareGameplay = (camera: Camera, withView: PreparationView) => Promise<void>;
const preparations = new WeakMap<Scene, Set<PrepareGameplay>>();
const preparedMeshes = new WeakMap<Mesh, WeakMap<Camera, string>>();

export function registerGameplayPreparation(scene: Scene, prepare: PrepareGameplay): () => void {
  let tasks = preparations.get(scene);
  if (!tasks) { tasks = new Set(); preparations.set(scene, tasks); }
  tasks.add(prepare);
  return () => { tasks.delete(prepare); };
}

/** Only opt-in resident objects: never simulate combat or prepare the whole planet again. */
export async function prepareGameplayObjects(
  scene: Scene, camera: Camera, withView: PreparationView, isCancelled: () => boolean,
): Promise<void> {
  const meshes: Mesh[] = [];
  const collect = (object: Object3D, optedIn: boolean) => {
    optedIn ||= object.userData.prepareForGameplay === true;
    if (optedIn && object instanceof Mesh) meshes.push(object);
    object.children.forEach(child => collect(child, optedIn));
  };
  collect(scene, false);
  const stamp = (mesh: Mesh) => `${mesh.geometry.uuid}:${(Array.isArray(mesh.material) ? mesh.material : [mesh.material])
    .map(material => `${material.uuid}:${material.version}`).join(',')}`;
  const pending = meshes.filter(mesh => preparedMeshes.get(mesh)?.get(camera) !== stamp(mesh));
  const budget = createPreparationBudget();
  for (let start = 0; start < pending.length; start += 4) {
    if (isCancelled()) return;
    const batch = pending.slice(start, start + 4);
    // Restore every mutation before yielding, so no warmup object can flash in the lobby.
    await withView(() => withOnlyPreparationMeshes(scene, batch, () => compileSceneView(scene, camera)));
    if (isCancelled()) return;
    for (const mesh of batch) {
      let cameras = preparedMeshes.get(mesh);
      if (!cameras) { cameras = new WeakMap(); preparedMeshes.set(mesh, cameras); }
      cameras.set(camera, stamp(mesh));
    }
    await budget(start + 4 < pending.length);
  }
}

export async function prepareGameplayViews(
  scene: Scene, camera: Camera, withView: PreparationView, isCancelled: () => boolean,
): Promise<void> {
  for (const prepare of [...(preparations.get(scene) ?? [])]) {
    if (isCancelled()) return;
    if (preparations.get(scene)?.has(prepare)) await prepare(camera, withView);
  }
}

export function withOnlyPreparationMeshes<T>(scene: Scene, meshes: readonly Mesh[], operation: () => T): T {
  const selected = new Set<Object3D>();
  for (const mesh of meshes) for (let node: Object3D | null = mesh; node; node = node.parent) selected.add(node);
  const state: { object: Object3D; visible: boolean; culled: boolean }[] = [];
  const shadows: { shadow: LightShadow; autoUpdate: boolean; needsUpdate: boolean }[] = [];
  scene.traverse(object => {
    state.push({ object, visible: object.visible, culled: object.frustumCulled });
    if (object instanceof Mesh || selected.has(object)) object.visible = selected.has(object);
    if (selected.has(object)) object.frustumCulled = false;
    const shadow = (object as Object3D & { shadow?: LightShadow }).shadow;
    if (shadow) {
      shadows.push({ shadow, autoUpdate: shadow.autoUpdate, needsUpdate: shadow.needsUpdate });
      shadow.autoUpdate = false; shadow.needsUpdate = false;
    }
  });
  try { return operation(); }
  finally {
    for (const { object, visible, culled } of state) {
      object.visible = visible; object.frustumCulled = culled;
    }
    for (const { shadow, autoUpdate, needsUpdate } of shadows) { shadow.autoUpdate = autoUpdate; shadow.needsUpdate = needsUpdate; }
  }
}
