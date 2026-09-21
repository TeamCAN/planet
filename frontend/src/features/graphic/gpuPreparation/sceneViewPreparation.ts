import type { Camera, Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

export async function compileWithoutFrameCopies<T>(renderer: WebGPURenderer, operation: () => T | PromiseLike<T>): Promise<Awaited<T>> {
  let state = frameCopyOverrides.get(renderer);
  if (!state) {
    state = { copy: renderer.copyFramebufferToTexture, users: 0 };
    frameCopyOverrides.set(renderer, state);
    renderer.copyFramebufferToTexture = () => undefined;
  }
  state.users += 1;
  // r182 compile의 ScreenNode 갱신은 이전 framebuffer 참조, 컴파일 중 화면 복사 생략
  try { return await operation(); }
  finally {
    state.users -= 1;
    if (state.users === 0) {
      renderer.copyFramebufferToTexture = state.copy;
      frameCopyOverrides.delete(renderer);
    }
  }
}

const frameCopyOverrides = new WeakMap<WebGPURenderer, {
  copy: WebGPURenderer['copyFramebufferToTexture'];
  users: number;
}>();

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
