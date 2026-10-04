import { beginLoadingSegment, endLoadingSegment, markLoading } from '@/global/utils/loadingMetrics';
import { LOBBY_SKYBOX_FILES, SNOW_SURFACE_TEXTURE } from '@/scenes/lobbyAssets';
import { runPlanetGeometryWorker } from '@/features/planet/planetGeometryWorkerRun';

let started = false;
// 받은 이미지가 Canvas에서 다시 요청될 때까지 브라우저 메모리 캐시에 남도록 참조 유지
const preloadedImages: HTMLImageElement[] = [];

/**
 * Entry에서 입장 의도가 보이면 유휴 시간에 행성 선택 화면을 미리 준비한다.
 * Entry 입력 중 프레임이 멈추지 않도록 메인 스레드에서 실행되는 작업은 하지 않는다.
 * - 선택 화면 코드: 실행하지 않고 다운로드만(modulepreload)
 * - 텍스처: 다운로드만
 * - 지형: Worker 계산만. three를 쓰는 수화는 Canvas 진입 때 같은 결과를 이어받아 한다.
 */
export function startLobbyPreparation(trigger: string): void {
  if (started) return;
  started = true;
  const run = () => {
    beginLoadingSegment('prewarm', { trigger });
    const code = preloadLobbyCode().then(() => markLoading('lobby-code-downloaded'));
    const textures = Promise.all([...LOBBY_SKYBOX_FILES, SNOW_SURFACE_TEXTURE].map(preloadImage))
      .then(() => markLoading('lobby-textures-downloaded'));
    const geometry = runPlanetGeometryWorker();
    // 실패해도 Canvas 진입 시 Worker를 다시 시작하므로 여기서는 기록만 한다
    geometry.catch((error: unknown) => console.error('지형 사전 준비 실패', error));
    void Promise.allSettled([code, textures, geometry]).then(() => endLoadingSegment('prewarm'));
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1000 });
  else setTimeout(run, 0);
}

async function preloadLobbyCode(): Promise<void> {
  // 개발 서버에는 빌드 청크 목록이 없다
  if (import.meta.env.DEV) return;
  const response = await fetch(`${import.meta.env.BASE_URL}lobby-preload.json`);
  if (!response.ok) return;
  const files = await response.json() as string[];
  await Promise.all(files.map((href) => new Promise<void>((resolve) => {
    // Vite의 동적 import 사전 로드와 같은 형태여야 이후 import에서 재사용되고 중복 요청되지 않는다
    if (document.querySelector(`link[rel="modulepreload"][href="${href}"]`)) {
      resolve();
      return;
    }
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.as = 'script';
    link.crossOrigin = '';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.appendChild(link);
  })));
}

function preloadImage(url: string): Promise<void> {
  return new Promise((resolve) => {
    const image = new Image();
    // three의 이미지 로더와 같은 CORS 모드로 받아야 같은 캐시 항목을 재사용한다
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve();
    image.onerror = () => resolve();
    image.src = url;
    preloadedImages.push(image);
  });
}
