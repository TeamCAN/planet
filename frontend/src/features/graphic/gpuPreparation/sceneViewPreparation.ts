import type { Camera, Scene } from 'three';

type PrepareView = (camera: Camera) => Promise<void>;
const preparations = new WeakMap<Scene, PrepareView>();

export function registerSceneViewPreparation(scene: Scene, prepare: PrepareView): () => void {
  preparations.set(scene, prepare);
  return () => { if (preparations.get(scene) === prepare) preparations.delete(scene); };
}

export function prepareSceneView(scene: Scene, camera: Camera): Promise<void> {
  const prepare = preparations.get(scene);
  if (!prepare) throw new Error('Scene render pipeline is not ready');
  return prepare(camera);
}
