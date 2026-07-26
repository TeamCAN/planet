import { useEffect, useRef } from 'react';
import { useProgress } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';

export default function ShaderCompileTracker() {
  const lastCompiledTotal = useRef(-1);
  const { gl, scene, camera } = useThree();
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
      void gl.compileAsync(scene, camera)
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
  }, [camera, gl, readyToCompile, scene, total]);

  return null;
}
