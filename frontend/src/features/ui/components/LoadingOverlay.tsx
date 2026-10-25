import type { CSSProperties } from 'react';
import '@/features/ui/styles/loading-screen.css';

export const LOADING_ENTRANCE_MS = 1100;

// 3D 런타임 없이도 표시 가능한 공통 로딩 화면
export default function LoadingOverlay({
  exiting = false,
  entrance = false,
  entered = false,
  progress,
}: {
  exiting?: boolean;
  entrance?: boolean;
  entered?: boolean;
  progress?: number;
}) {
  const percentage = progress === undefined || !Number.isFinite(progress)
    ? undefined
    : Math.min(100, Math.max(0, progress));

  return (
    <div
      className={`planet-loader${exiting ? ' planet-loader--exit' : ''}${entrance ? ' planet-loader--enter' : ''}${entered ? ' planet-loader--entered' : ''}`}
      style={{ '--loader-entrance-duration': `${LOADING_ENTRANCE_MS}ms` } as CSSProperties}
      role="status"
      aria-live="polite"
    >
      <div className="planet-loader__backdrop" aria-hidden="true" />
      <main className="planet-loader__content">
        <img className="planet-loader__logo" src="/assets/brand/planet-logo.svg" alt="" aria-hidden="true" />
        <h1 className="planet-loader__title">PLANET</h1>
        <div
          className="planet-loader__loading-label"
          role="progressbar"
          aria-label="로딩"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentage === undefined ? undefined : Math.round(percentage)}
        >
          <strong className="planet-loader__letters" aria-hidden="true">
            {Array.from('LOADING', (letter, index) => (
              <span
                key={index}
                className="planet-loader__letter"
                data-letter={letter}
                style={{
                  '--letter-fill': `${Math.min(100, Math.max(0, (percentage ?? 0) * 7 - index * 100))}%`,
                  '--letter-delay': `${index * 300}ms`,
                } as CSSProperties}
              >
                {letter}
              </span>
            ))}
          </strong>
        </div>
      </main>
    </div>
  );
}
