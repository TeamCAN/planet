import { useEffect, useRef } from 'react';
import { useProgress } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { getDebugCameraForPrewarm } from '@/features/camera/debugCameraPrewarmRegistry';

export default function ShaderCompileTracker() {
  const lastCompiledTotal = useRef(-1);
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const set = useThree((state) => state.set);
  const get = useThree((state) => state.get);
  const { active, progress, total } = useProgress();
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const readyToCompile = !active && (total === 0 || progress >= 100) && sceneProgress >= 100;

  useEffect(() => {
    if (!readyToCompile || total === lastCompiledTotal.current) return;
    if (total === 0 && lastCompiledTotal.current >= 0) return;

    let disposed = false;
    const firstFrame = requestAnimationFrame(() => {
      if (disposed) return;

      useLoadingStore.getState().setShaderStatus('compiling');
      const camera = get().camera;
      const debugCamera = getDebugCameraForPrewarm();
      const compileCameras = debugCamera && debugCamera !== camera
        ? [camera, debugCamera]
        : [camera];
      const nextFrame = () => new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
      void Promise.all(compileCameras.map((compileCamera) => (
        gl.compileAsync(scene, compileCamera)
      )))
        .then(async () => {
          if (!debugCamera || disposed) return;
          set({ camera: debugCamera });
          await nextFrame();
          await nextFrame();
          set({ camera });
          await nextFrame();
        })
        .catch((error: unknown) => console.error('셰이더 사전 컴파일 실패', error))
        .then(() => {
          if (disposed) return;
          lastCompiledTotal.current = total;
          useLoadingStore.getState().setShaderStatus('complete');
        });
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(firstFrame);
    };
  }, [get, gl, readyToCompile, scene, set, total]);

  return null;
}
