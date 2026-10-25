import { useEffect, useRef, useState } from 'react';
import { useProgress } from '@react-three/drei';
import LoadingOverlay, { LOADING_ENTRANCE_MS } from './LoadingOverlay';
import { useLoadingStore } from '../stores/useLoadingStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { pauseLoadingTasks, scheduleLoadingTask } from '@/global/utils/loadingScheduler';
import { markLoading } from '@/global/utils/loadingMetrics';

type LoadingPhase = 'resources' | 'terrain' | 'physics' | 'shaders' | 'finalizing';

const PHASE_ORDER: Record<LoadingPhase, number> = {
  resources: 0,
  terrain: 1,
  physics: 2,
  shaders: 3,
  finalizing: 4,
};

const SETTLE_MS = 250;
const MIN_VISIBLE_MS = 600;

// const PHASE_LABEL: Record<LoadingPhase, string> = {
//   resources: 'INITIALIZING ORBIT',
//   terrain: 'FORMING TERRAIN',
//   physics: 'CALIBRATING WORLD',
//   shaders: 'PREPARING ATMOSPHERE',
//   finalizing: 'ARRIVAL READY',
// };

export default function LoadingScreen({
  lobby = false,
  headless = false,
  presentationOnly = false,
  presentationReady = false,
  onComplete,
  onExitStart,
  entrance = false,
  entered = false,
  worldReady = true,
  waitForPlayer = false,
}: {
  lobby?: boolean;
  headless?: boolean;
  /** 월드 로딩 상태 변경 없이 기존 로딩 화면을 전환 오버레이로 사용 */
  presentationOnly?: boolean;
  presentationReady?: boolean;
  onComplete?: () => void;
  /** 퇴장 애니메이션 시작. 드러나는 화면부터 조작할 수 있게 할 때 쓴다. */
  onExitStart?: () => void;
  entrance?: boolean;
  entered?: boolean;
  worldReady?: boolean;
  waitForPlayer?: boolean;
}) {
  const { active, progress, total } = useProgress();
  const shaderStatus = useLoadingStore((state) => state.shaderStatus);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const geometryProgress = useLoadingStore((state) => state.geometryProgress);
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const gpuPreparationCompleted = useLoadingStore((state) => state.gpuPreparationCompleted);
  const gpuPreparationTotal = useLoadingStore((state) => state.gpuPreparationTotal);
  const setTransitionComplete = useLoadingStore((state) => state.setTransitionComplete);
  const setWorldRevealActive = useLoadingStore((state) => state.setWorldRevealActive);
  const lobbyResourcesReady = useEntryUiStore((state) => state.resourcesReady);
  const [visible, setVisible] = useState(() => !(lobby && lobbyResourcesReady));
  const [exiting, setExiting] = useState(false);
  const [_displayedPhase, setDisplayedPhase] = useState<LoadingPhase>('resources');
  const mountedAt = useRef(0);

  const resourceProgress = total === 0
    ? geometryProgress > 0 ? 100 : 0
    : Math.min(100, Math.max(0, progress));
  const resourcesComplete = !active && resourceProgress >= 100;
  const geometryComplete = geometryProgress >= 100;
  const sceneComplete = sceneProgress >= 100;
  const shadersComplete = shaderStatus === 'complete';
  const isLoading = presentationOnly
    ? !presentationReady
    : lobby
      ? !lobbyResourcesReady
      : !resourcesComplete || !geometryComplete || !sceneComplete || !shadersComplete
        || playerSpawnStatus === 'resolving'
        || !worldReady || (waitForPlayer && playerSpawnStatus !== 'ready');

  const shaderProgress = shadersComplete ? 100 : gpuPreparationTotal > 0
    ? (gpuPreparationCompleted / gpuPreparationTotal) * 100 : 0;
  // 최종 준비 신호가 도착하기 전에는 100% 표시 방지
  const loadingProgress = !isLoading ? 100 : presentationOnly ? undefined : Math.min(99,
    lobby
      ? resourceProgress * 0.8 + shaderProgress * 0.15
      : resourceProgress * 0.5 + geometryProgress * 0.2 + sceneProgress * 0.15 + shaderProgress * 0.1,
  );

  const nextPhase: LoadingPhase = shadersComplete
    ? 'finalizing'
    : shaderStatus === 'compiling'
      ? 'shaders'
      : !resourcesComplete
        ? 'resources'
        : !geometryComplete
          ? 'terrain'
          : 'physics';

  useEffect(() => {
    if (mountedAt.current === 0) mountedAt.current = performance.now();

    if (isLoading) {
      // 이미 입장이 끝난 뒤 시작된 지연 로딩은 플레이어 물리를 다시 동결하지 않음
      if (!visible) return;
      if (!presentationOnly) {
        if (!lobby) setWorldRevealActive(false);
        setTransitionComplete(false);
      }
      return scheduleLoadingTask(() => setExiting(false));
    }

    if (headless) {
      if (!presentationOnly) setTransitionComplete(true);
      return scheduleLoadingTask(() => setVisible(false));
    }

    if (!visible) return;

    const elapsed = performance.now() - mountedAt.current;
    const closeDelay = SETTLE_MS + Math.max(0, MIN_VISIBLE_MS - elapsed);
    let removeTimer = 0;
    let resumeLoading: (() => void) | undefined;
    const settleTimer = window.setTimeout(() => {
      resumeLoading = pauseLoadingTasks();
      if (!presentationOnly && !lobby) setWorldRevealActive(true);
      markLoading('loader-exit-start');
      setExiting(true);
      onExitStart?.();
      removeTimer = window.setTimeout(() => {
        markLoading('loader-exit-complete');
        if (!presentationOnly) setTransitionComplete(true);
        setVisible(false);
        onComplete?.();
        resumeLoading?.();
        resumeLoading = undefined;
      }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : LOADING_ENTRANCE_MS);
    }, closeDelay);

    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(removeTimer);
      resumeLoading?.();
    };
  }, [headless, isLoading, lobby, onComplete, onExitStart, presentationOnly, setTransitionComplete, setWorldRevealActive, visible]);

  useEffect(() => {
    return scheduleLoadingTask(() => {
      setDisplayedPhase((current) => {
        if (PHASE_ORDER[nextPhase] <= PHASE_ORDER[current]) return current;
        return nextPhase;
      });
    });
  }, [nextPhase]);

  if (headless || !visible) return null;

  return <LoadingOverlay progress={loadingProgress} exiting={exiting && !isLoading} entrance={entrance} entered={entered} />;
}
