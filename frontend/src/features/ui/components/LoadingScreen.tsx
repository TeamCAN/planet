import { useEffect, useRef, useState } from 'react';
import { useProgress } from '@react-three/drei';
import '@/features/ui/styles/loading-screen.css';
import { useLoadingStore } from '../stores/useLoadingStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';
import { scheduleLoadingTask } from '@/global/utils/loadingScheduler';

type LoadingPhase = 'resources' | 'terrain' | 'physics' | 'shaders' | 'finalizing';

const PHASE_ORDER: Record<LoadingPhase, number> = {
  resources: 0,
  terrain: 1,
  physics: 2,
  shaders: 3,
  finalizing: 4,
};

const SETTLE_MS = 250;
const FADE_MS = 600;
const MIN_VISIBLE_MS = 600;

const PHASE_LABEL: Record<LoadingPhase, string> = {
  resources: 'INITIALIZING ORBIT',
  terrain: 'FORMING TERRAIN',
  physics: 'CALIBRATING WORLD',
  shaders: 'PREPARING ATMOSPHERE',
  finalizing: 'ARRIVAL READY',
};

export default function LoadingScreen({ lobby = false }: { lobby?: boolean }) {
  const { active, progress, total } = useProgress();
  const shaderStatus = useLoadingStore((state) => state.shaderStatus);
  const geometryProgress = useLoadingStore((state) => state.geometryProgress);
  const sceneProgress = useLoadingStore((state) => state.sceneProgress);
  const playerSpawnStatus = useLoadingStore((state) => state.playerSpawnStatus);
  const setTransitionComplete = useLoadingStore((state) => state.setTransitionComplete);
  const lobbyResourcesReady = useEntryUiStore((state) => state.resourcesReady);
  const [visible, setVisible] = useState(() => !(lobby && lobbyResourcesReady));
  const [fading, setFading] = useState(false);
  const [displayedPhase, setDisplayedPhase] = useState<LoadingPhase>('resources');
  const mountedAt = useRef(0);

  const resourceProgress = total === 0
    ? geometryProgress > 0 ? 100 : 0
    : Math.min(100, Math.max(0, progress));
  const resourcesComplete = !active && resourceProgress >= 100;
  const geometryComplete = geometryProgress >= 100;
  const sceneComplete = sceneProgress >= 100;
  const shadersComplete = shaderStatus === 'complete';
  const isLoading = lobby
    ? !lobbyResourcesReady
    : !resourcesComplete
    || !geometryComplete
    || !sceneComplete
    || playerSpawnStatus === 'resolving'
    || !shadersComplete;

  const nextPhase: LoadingPhase = !resourcesComplete
    ? 'resources'
    : !geometryComplete
      ? 'terrain'
      : !sceneComplete || playerSpawnStatus === 'resolving'
        ? 'physics'
        : !shadersComplete
          ? 'shaders'
          : 'finalizing';

  useEffect(() => {
    if (mountedAt.current === 0) mountedAt.current = performance.now();

    if (isLoading) {
      // 이미 입장이 끝난 뒤 시작된 지연 로딩은 플레이어 물리를 다시 동결하지 않음
      if (!visible) return;
      setTransitionComplete(false);
      return;
    }

    if (!visible) return;

    const elapsed = performance.now() - mountedAt.current;
    const closeDelay = SETTLE_MS + Math.max(0, MIN_VISIBLE_MS - elapsed);
    let removeTimer = 0;
    const settleTimer = window.setTimeout(() => {
      setFading(true);
      removeTimer = window.setTimeout(() => {
        setTransitionComplete(true);
        setVisible(false);
      }, FADE_MS);
    }, closeDelay);

    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(removeTimer);
    };
  }, [isLoading, setTransitionComplete, visible]);

  useEffect(() => {
    return scheduleLoadingTask(() => {
      setDisplayedPhase((current) => {
        if (PHASE_ORDER[nextPhase] <= PHASE_ORDER[current]) return current;
        return nextPhase;
      });
    });
  }, [nextPhase]);

  if (!visible) return null;

  return (
    <div className={`planet-loader${fading ? ' planet-loader--fade' : ''}`} role="status" aria-live="polite">
      <div className="planet-loader__backdrop" aria-hidden="true" />
      <main className="planet-loader__content">
        <img className="planet-loader__logo" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
        <h1 className="planet-loader__title">PLANET</h1>
        <div className="planet-loader__loading-label">
          <span className="planet-loader__spinner" aria-hidden="true" />
          <strong>LOADING</strong>
          <span className="planet-loader__dots" aria-hidden="true"><i /><i /><i /></span>
        </div>
        <span className="planet-loader__phase">{PHASE_LABEL[displayedPhase]}</span>
      </main>
    </div>
  );
}
