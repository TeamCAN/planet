import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useProgress } from '@react-three/drei';
import '@/features/ui/styles/loading-screen.css';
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
export const LOADING_ENTRANCE_MS = 1100;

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
  }, [headless, isLoading, lobby, onComplete, presentationOnly, setTransitionComplete, setWorldRevealActive, visible]);

  useEffect(() => {
    return scheduleLoadingTask(() => {
      setDisplayedPhase((current) => {
        if (PHASE_ORDER[nextPhase] <= PHASE_ORDER[current]) return current;
        return nextPhase;
      });
    });
  }, [nextPhase]);

  if (headless || !visible) return null;

  return (
    <div
      className={`planet-loader${exiting && !isLoading ? ' planet-loader--exit' : ''}${entrance ? ' planet-loader--enter' : ''}${entered ? ' planet-loader--entered' : ''}`}
      style={{ '--loader-entrance-duration': `${LOADING_ENTRANCE_MS}ms` } as CSSProperties}
      role="status"
      aria-live="polite"
    >
      <div className="planet-loader__backdrop" aria-hidden="true" />
      <main className="planet-loader__content">
        <img className="planet-loader__logo" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
        <h1 className="planet-loader__title">PLANET</h1>
        <div className="planet-loader__loading-label">
          <span className="planet-loader__spinner" aria-hidden="true" />
          <strong>LOADING</strong>
          <span className="planet-loader__dots" aria-hidden="true"><i /><i /><i /></span>
        </div>
        {/* <span className="planet-loader__phase">{PHASE_LABEL[displayedPhase]}</span> */}
      </main>
    </div>
  );
}
