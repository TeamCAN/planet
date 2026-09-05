import * as THREE from 'three';
import type { NodeMaterial } from 'three/webgpu';
import { useEffect, useLayoutEffect, useRef } from 'react';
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
  /** 트리거 (true가 되면 애니메이션 시작) */
  enabled?: boolean;
  /** 지연 시간 (초) */
  delay?: number;
  /** 재생 완료 콜백 */
  onComplete?: () => void;
};

// Plays a "dissolve in" entry animation on a group's meshes by injecting a
// dissolve shader and animating its progress uniform over time.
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
    edgeColor = '#ffffff',
    edgeIntensity = 2.0,
    enabled = true,
    delay = 0,
    onComplete,
  } = options;

  // Refs used instead of state so the animation loop (useFrame) can read/update
  // values every frame without triggering re-renders.
  const uniformsRef = useRef<DissolveUniforms | null>(null);
  const hasAppliedRef = useRef(false);
  const elapsedRef = useRef(0);
  const delayElapsedRef = useRef(0);
  const completedRef = useRef(false);

  const isStartedRef = useRef(false);

  // Keep latest callback/prop values in refs so useFrame always sees current
  // values without needing to be re-subscribed.
  const onCompleteRef = useRef(onComplete);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    onCompleteRef.current = onComplete;
    enabledRef.current = enabled;
  }, [enabled, onComplete]);

  // shader 주입 전 첫 프레임에 기본 머티리얼이 번쩍이는 것을 막기 위해 group을 미리 숨김
  useLayoutEffect(() => {
    const root = groupRef.current;
    if (root) root.visible = false;
  }, [groupRef]);

  // Creates the dissolve uniforms and repeatedly polls (via rAF) until the
  // group's meshes exist, then injects the dissolve shader into each of them.
  useEffect(() => {
    const uniforms = createDissolveUniforms({
      progress: startProgress,
      freq,
      edge,
      edgeColor,
      edgeIntensity,
    });
    uniformsRef.current = uniforms;
    elapsedRef.current = 0;
    delayElapsedRef.current = 0;
    completedRef.current = false;
    hasAppliedRef.current = false;
    isStartedRef.current = false;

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
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach((material) => {
          if ('isNodeMaterial' in material) {
            injectDissolveShader(material as NodeMaterial, uniforms);
          }
        });
      });

      if (foundAny) {
        hasAppliedRef.current = true;
        root.visible = true;
        if (enabledRef.current) isStartedRef.current = true;
      } else {
        rafId = requestAnimationFrame(applyToMeshes);
      }
    };

    rafId = requestAnimationFrame(applyToMeshes);
    return () => cancelAnimationFrame(rafId);
  }, [startProgress, freq, edge, edgeColor, edgeIntensity, groupRef]);
  // Once the shader has been applied, allow `enabled` to (re)start the animation.
  useEffect(() => {
    const uniforms = uniformsRef.current;
    if (!hasAppliedRef.current || !uniforms) return;
    if (enabled) {
      isStartedRef.current = true;
      return;
    }
    isStartedRef.current = false;
    elapsedRef.current = 0;
    delayElapsedRef.current = 0;
    completedRef.current = false;
    uniforms.uProgress.value = startProgress;
  }, [enabled, startProgress]);

  // Per-frame animation: waits for delay, then eases uProgress from
  // startProgress to endProgress over `duration`, firing onComplete at the end.
  useFrame((_, delta) => {
    const uniforms = uniformsRef.current;
    if (!uniforms || !hasAppliedRef.current || !isStartedRef.current || completedRef.current) {
      if (uniforms && hasAppliedRef.current && !isStartedRef.current) {
        uniforms.uProgress.value = startProgress;
      }
      return;
    }

    if (delayElapsedRef.current < delay) {
      delayElapsedRef.current += delta;
      return;
    }

    elapsedRef.current += Math.min(delta, 1 / 30);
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
