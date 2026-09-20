import type { Camera, Scene, Texture, RenderTarget } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

export async function compileWithoutFrameCopies<T>(renderer: WebGPURenderer, operation: () => T | PromiseLike<T>): Promise<Awaited<T>> {
  const copy = renderer.copyFramebufferToTexture;
  // r182 builds bindings synchronously before awaiting pipeline compilation.
  // Allocate viewport textures with the scene target's format, but do not copy
  // an unrendered framebuffer. A no-op leaves bindings missing or canvas-formatted.
  const textures = (renderer as unknown as {
    _textures: { updateTexture(texture: Texture, options: { renderTarget: RenderTarget | null }): void };
  })._textures;
  renderer.copyFramebufferToTexture = (texture) => {
    textures.updateTexture(texture, { renderTarget: renderer.getRenderTarget() });
  };
  // Restore before yielding: other batches and visible frames share this renderer.
  let result: T | PromiseLike<T>;
  try { result = operation(); }
  finally { renderer.copyFramebufferToTexture = copy; }
  return await result;
}

type PrepareView = (camera: Camera) => Promise<void>;
const preparations = new WeakMap<Scene, PrepareView>();
const compilations = new WeakMap<Scene, PrepareView>();
const depthPreparations = new WeakMap<Scene, PrepareView>();

export function registerSceneDepthPreparation(scene: Scene, prepare: PrepareView): () => void {
  depthPreparations.set(scene, prepare);
  return () => { if (depthPreparations.get(scene) === prepare) depthPreparations.delete(scene); };
}

export function prepareSceneDepthView(scene: Scene, camera: Camera): Promise<void> {
  return depthPreparations.get(scene)?.(camera) ?? Promise.resolve();
}

export function registerSceneViewPreparation(scene: Scene, prepare: PrepareView, compile?: PrepareView): () => void {
  preparations.set(scene, prepare);
  if (compile) compilations.set(scene, compile);
  return () => {
    if (preparations.get(scene) === prepare) preparations.delete(scene);
    if (compile && compilations.get(scene) === compile) compilations.delete(scene);
  };
}

export function compileSceneView(scene: Scene, camera: Camera): Promise<void> {
  const compile = compilations.get(scene);
  if (!compile) throw new Error('Scene compile pipeline is not ready');
  return compile(camera);
}

export function prepareSceneView(scene: Scene, camera: Camera): Promise<void> {
  const prepare = preparations.get(scene);
  if (!prepare) throw new Error('Scene render pipeline is not ready');
  return prepare(camera);
}
