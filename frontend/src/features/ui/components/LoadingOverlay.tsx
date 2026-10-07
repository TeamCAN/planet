import type { CSSProperties } from 'react';
import '@/features/ui/styles/loading-screen.css';

export const LOADING_ENTRANCE_MS = 1100;

/**
 * 로딩 화면의 표시 부분.
 * Entry처럼 3D 런타임을 아직 불러오지 않은 화면에서도 쓸 수 있도록 상태 연동 없이 마크업만 둔다.
 */
export default function LoadingOverlay({
  exiting = false,
  entrance = false,
  entered = false,
}: {
  exiting?: boolean;
  entrance?: boolean;
  entered?: boolean;
}) {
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
        <div className="planet-loader__loading-label">
          <span className="planet-loader__spinner" aria-hidden="true" />
          <strong>LOADING</strong>
          <span className="planet-loader__dots" aria-hidden="true"><i /><i /><i /></span>
        </div>
      </main>
    </div>
  );
}
