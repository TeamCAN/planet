import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

export async function requestCameraPointerLock(element: HTMLCanvasElement) {
  // 터치 환경은 시점 드래그 영역으로 조작하므로 커서 잠금을 요청하지 않음
  if (isMobileBrowser()) return;
  try {
    await element.requestPointerLock({ unadjustedMovement: true });
  } catch {
    if (document.pointerLockElement === element) return;

    // 원시 입력을 지원하지 않는 환경에서는 일반 포인터 락으로 동작을 유지
    try {
      await element.requestPointerLock();
    } catch {
      // 포인터 락 실패는 다음 사용자 클릭에서 다시 시도
    }
  }
}
