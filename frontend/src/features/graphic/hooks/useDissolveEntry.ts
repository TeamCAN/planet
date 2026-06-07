import * as THREE from 'three';
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  createDissolveUniforms,
  injectDissolveShader,
  type DissolveUniforms,
} from '@/features/graphic/modifiers/injectDissolveShader';

type Options = {
  /** 표시 전체 재생 시간 (초) */
  duration?: number;
  /** 진행도 시작값 (1 = 완전 분해) */
  startProgress?: number;
  /** 진행도 종료값  */
  endProgress?: number;
  /** 노이즈 주파수 */
  freq?: number;
  /** edge band 두께 */
  edge?: number;
  /** edge 발광 색 */
  edgeColor?: THREE.ColorRepresentation;
  /** edge 발광 강도 */
  edgeIntensity?: number;
  /** 트리거e */
  enabled?: boolean;
  /** 재생 완료 콜백 */
  onComplete?: () => void;
};

export const useDissolveEntry = (
  groupRef: React.RefObject<THREE.Object3D | null>,
  options: Options = {},
) => {
  const {
    duration = 1.5,
    startProgress = 1.0,
    endProgress = -0.15,
    freq = 4.0,
    edge = 0.1,
    edgeColor = '#7cf3ff',
    edgeIntensity = 2.0,
    enabled = true,
    onComplete,
  } = options;

  const uniformsRef = useRef<DissolveUniforms | null>(null);
  const hasAppliedRef = useRef(false);
  const elapsedRef = useRef(0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!enabled) return;

    const uniforms = createDissolveUniforms({
      progress: startProgress,
      freq,
      edge,
      edgeColor,
      edgeIntensity,
    });
    uniformsRef.current = uniforms;
    elapsedRef.current = 0;
    completedRef.current = false;
    hasAppliedRef.current = false;

    let rafId = 0;
    const applyToMeshes = () => {
      const root = groupRef.current;
      if (!root) {
        rafId = requestAnimationFrame(applyToMeshes);
        return;
      }

      let foundAny = false;
      root.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        foundAny = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => injectDissolveShader(m, uniforms));
      });

      if (foundAny) {
        hasAppliedRef.current = true;
      } else {
        rafId = requestAnimationFrame(applyToMeshes);
      }
    };

    rafId = requestAnimationFrame(applyToMeshes);
    return () => cancelAnimationFrame(rafId);
  }, [enabled]);

  useFrame((_, delta) => {
    const uniforms = uniformsRef.current;
    if (!uniforms || !hasAppliedRef.current || completedRef.current) return;

    elapsedRef.current += delta;
    const t = Math.min(1, elapsedRef.current / Math.max(duration, 1e-4));
    // ease-out cubic — 마지막에 살짝 천천히 들어옴
    const eased = 1 - Math.pow(1 - t, 3);
    uniforms.uProgress.value = startProgress + (endProgress - startProgress) * eased;

    if (t >= 1) {
      completedRef.current = true;
      onCompleteRef.current?.();
    }
  });

  return uniformsRef;
};
