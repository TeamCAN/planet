import * as THREE from 'three';
import type { NodeMaterial } from 'three/webgpu';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  createDissolveUniforms,
  injectDissolveShader,
  type DissolveUniforms,
} from '@/features/graphic/modifiers/injectDissolveShader';
import { scheduleLoadingRetry } from '@/global/utils/loadingScheduler';

type Options = {
  /** Replay existing uniforms without reinjecting material graphs. */
  replayKey?: number;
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
  /** 대상 머티리얼에 디졸브 셰이더가 모두 적용된 직후 호출 */
  onReady?: () => void | (() => void);
  /** 셰이더 준비 직후 hook이 직접 대상을 표시할지 여부 */
  showWhenReady?: boolean;
  /** Reverse the current reveal smoothly when the player dies. */
  disappearing?: boolean;
  disappearDuration?: number;
  /** Keep light-bearing parents in the render list to preserve shader cache keys. */
  hideOnDisappear?: boolean;
};

// Plays a "dissolve in" entry animation on a group's meshes by injecting a
// dissolve shader and animating its progress uniform over time.
export const useDissolveEntry = (
  groupRef: React.RefObject<THREE.Object3D | null>,
  options: Options = {},
) => {
  const {
    replayKey = 0,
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
    onReady,
    showWhenReady = true,
    disappearing = false,
    disappearDuration = 1.2,
    hideOnDisappear = true,
  } = options;

  // Refs used instead of state so the animation loop (useFrame) can read/update
  // values every frame without triggering re-renders.
  const uniformsRef = useRef<DissolveUniforms | null>(null);
  const hasAppliedRef = useRef(false);
  const elapsedRef = useRef(0);
  const delayElapsedRef = useRef(0);
  const completedRef = useRef(false);

  const previousReplayKey = useRef(replayKey);
  const cancelReadyRef = useRef<void | (() => void)>(undefined);
  const isStartedRef = useRef(false);
  const disappearanceRef = useRef<{ elapsed: number; from: number } | null>(null);

  // Keep latest callback/prop values in refs so useFrame always sees current
  // values without needing to be re-subscribed.
  const onCompleteRef = useRef(onComplete);
  const onReadyRef = useRef(onReady);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    onCompleteRef.current = onComplete;
    onReadyRef.current = onReady;
    enabledRef.current = enabled;
  }, [enabled, onComplete, onReady]);

  // shader 주입 전 첫 프레임에 기본 머티리얼이 번쩍이는 것을 막기 위해 group을 미리 숨김
  useLayoutEffect(() => {
    const root = groupRef.current;
    if (root) root.visible = false;
  }, [groupRef]);

  // Creates the dissolve uniforms and repeatedly polls until the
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


    const applyToMeshes = () => {
      const root = groupRef.current;
      if (!root) return false;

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
        if (showWhenReady) root.visible = true;
        cancelReadyRef.current = onReadyRef.current?.();
        if (enabledRef.current) isStartedRef.current = true;
        return true;
      }
      return false;
    };

    const cancelRetry = scheduleLoadingRetry(applyToMeshes);
    return () => {
      cancelRetry();
      cancelReadyRef.current?.();
      cancelReadyRef.current = undefined;
    };
  }, [startProgress, freq, edge, edgeColor, edgeIntensity, groupRef, showWhenReady]);
  useEffect(() => {
    if (previousReplayKey.current === replayKey) return;
    previousReplayKey.current = replayKey;
    const uniforms = uniformsRef.current;
    if (!uniforms || !hasAppliedRef.current) return;
    cancelReadyRef.current?.();
    elapsedRef.current = 0;
    delayElapsedRef.current = 0;
    completedRef.current = false;
    disappearanceRef.current = null;
    isStartedRef.current = enabledRef.current;
    uniforms.uProgress.value = startProgress;
    cancelReadyRef.current = onReadyRef.current?.();
  }, [replayKey, startProgress]);

  // Once the shader has been applied, allow `enabled` to (re)start the animation.
  useLayoutEffect(() => {
    const uniforms = uniformsRef.current;
    if (!hasAppliedRef.current || !uniforms) return;
    if (enabled) {
      elapsedRef.current = 0;
      delayElapsedRef.current = 0;
      completedRef.current = false;
      uniforms.uProgress.value = startProgress;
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
    if (uniforms && hasAppliedRef.current && disappearing) {
      const transition = disappearanceRef.current ?? { elapsed: 0, from: uniforms.uProgress.value };
      const elapsed = transition.elapsed + delta;
      disappearanceRef.current = { elapsed, from: transition.from };
      const t = Math.min(1, elapsed / Math.max(disappearDuration, 1e-4));
      const eased = t * t * (3 - 2 * t);
      uniforms.uProgress.value = THREE.MathUtils.lerp(transition.from, 1, eased);
      if (groupRef.current && hideOnDisappear) groupRef.current.visible = t < 1;
      return;
    }
    if (disappearanceRef.current) {
      disappearanceRef.current = null;
      elapsedRef.current = 0;
      completedRef.current = false;
      isStartedRef.current = enabled;
      if (groupRef.current) groupRef.current.visible = enabled;
    }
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

    // Visual reveal follows elapsed time, including frames slower than 30 FPS.
    elapsedRef.current += Math.max(0, delta);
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
