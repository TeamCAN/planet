import { useEffect, useRef, useState } from "react";
import { useProgress } from "@react-three/drei";
import "@/features/ui/styles/loading-screen.css";

interface LoadingScreenProps {
  /** active=false 인 상태가 이 시간(ms) 이상 유지되어야 화면을 닫음 (LoadingManager 깜빡임 방지) */
  settleMs?: number;
  /** 페이드아웃 길이 — CSS transition과 맞춰야 함 */
  fadeMs?: number;
  /** 최소 노출 시간 — 너무 짧게 끝나면 의도가 안 보이므로 */
  minVisibleMs?: number;
}

/**
 * R3F의 useProgress(@react-three/drei)는 THREE.LoadingManager의 글로벌 상태를 구독함.
 * Canvas 외부의 HTML 오버레이에서도 안전하게 사용 가능.
 *
 * 표시 조건:
 *   - 최초 렌더 시 노출
 *   - active=true 또는 (progress > 0 && progress < 100) 일 때 유지
 *   - active=false && (progress === 0 || progress >= 100) 이 settleMs ms 이상 유지되면 페이드아웃
 *   - 에셋이 없어 progress가 0인 채로 active=false면 즉시 페이드아웃 (0% 무한 대기 방지)
 *
 * 자산 추가 로딩(중간 합류)도 지원: 이미 닫혔다가 새 로딩이 시작되면 다시 표시.
 */
export default function LoadingScreen({
  settleMs = 250,
  fadeMs = 600,
  minVisibleMs = 600,
}: LoadingScreenProps) {
  const { active, progress, item, loaded, total } = useProgress();
  // 처음엔 숨김 — 실제로 에셋 로딩이 시작(active=true)될 때만 표시
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);
  const mountedAt = useRef<number>(performance.now());
  const settleTimer = useRef<number | null>(null);
  const removeTimer = useRef<number | null>(null);
  // 한 번이라도 로딩이 시작됐는지 추적 — 로딩 없는 씬은 페이드아웃도 생략
  const wasShown = useRef(false);

  useEffect(() => {
    if (active || (progress > 0 && progress < 100)) {
      // 로딩 시작 또는 진행 중 → 화면 표시
      wasShown.current = true;
      mountedAt.current = performance.now();
      if (settleTimer.current) { window.clearTimeout(settleTimer.current); settleTimer.current = null; }
      if (removeTimer.current) { window.clearTimeout(removeTimer.current); removeTimer.current = null; }
      setVisible(true);
      setFading(false);
      return;
    }

    // 로딩 없는 씬(에셋 0개)은 한 번도 표시 안 했으므로 페이드아웃 불필요
    if (!wasShown.current) return;

    // 모두 로드된 상태가 settleMs 이상 안정적으로 유지되어야 페이드아웃 시작
    settleTimer.current = window.setTimeout(() => {
      const elapsed = performance.now() - mountedAt.current;
      const wait = Math.max(0, minVisibleMs - elapsed);
      window.setTimeout(() => {
        setFading(true);
        removeTimer.current = window.setTimeout(() => {
          setVisible(false);
          wasShown.current = false;
        }, fadeMs);
      }, wait);
    }, settleMs);

    return () => {
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
    };
  }, [active, progress, settleMs, fadeMs, minVisibleMs]);

  if (!visible) return null;

  const pct = Math.min(100, Math.max(0, Math.round(progress)));
  const lastSegment = item ? item.split(/[\\/]/).pop() : "";

  return (
    <div className={`loading-screen${fading ? " loading-screen--fade" : ""}`}>
      <div className="loading-screen__center">
        <div className="loading-screen__brand">
          <span className="loading-screen__dot" />
          <h2 className="loading-screen__title">PLANET</h2>
          <span className="loading-screen__dot" />
        </div>
        <p className="loading-screen__subtitle">Loading universe…</p>

        <div
          className="loading-screen__bar"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="에셋 로딩 진행률"
        >
          <div className="loading-screen__bar-fill" style={{ width: `${pct}%` }} />
        </div>

        <div className="loading-screen__meta">
          <span className="loading-screen__pct">{pct}%</span>
          <span className="loading-screen__count">
            {loaded} / {total || "?"}
          </span>
        </div>

        <p className="loading-screen__item" title={item}>
          {lastSegment || " "}
        </p>

        <p className="loading-screen__hint">Stabilizing orbit</p>
      </div>
    </div>
  );
}
