import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

export async function requestCameraPointerLock(element: HTMLCanvasElement): Promise<'locked' | 'failed' | 'skipped'> {
  // 터치 환경은 시점 드래그 영역으로 조작하므로 커서 잠금을 요청하지 않음
  if (isMobileBrowser()) return 'skipped';
  if (!element.isConnected || !element.requestPointerLock) return 'failed';
  if (document.pointerLockElement === element) return 'locked';

  const attempt = (raw: boolean) => new Promise<boolean>((resolve) => {
    const finish = (locked: boolean) => {
      clearTimeout(timer);
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('pointerlockerror', onError);
      resolve(locked);
    };
    const onChange = () => finish(document.pointerLockElement === element);
    const onError = () => finish(false);
    const timer = setTimeout(() => finish(document.pointerLockElement === element), 2000);
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('pointerlockerror', onError);
    try {
      const result = raw ? element.requestPointerLock({ unadjustedMovement: true }) : element.requestPointerLock();
      // Older implementations return void; their result is reported by the events above.
      void Promise.resolve(result).then(() => {
        if (document.pointerLockElement === element) finish(true);
      }, onError);
    } catch {
      finish(false);
    }
  });

  if (await attempt(true)) return 'locked';
  // 원시 입력 미지원 시 한 번만 일반 잠금으로 재시도한다.
  if (!element.isConnected) return 'failed';
  return await attempt(false) ? 'locked' : 'failed';
}
