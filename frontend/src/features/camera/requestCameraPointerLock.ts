import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
import { canRequestCameraPointerLock, captureCameraPointerLockGuard } from './cameraPointerLockPolicy';

let inFlight = false;
let latestRequest: { canvas: HTMLCanvasElement; valid: () => boolean; rejected: boolean; reject?: () => void } | null = null;
let observedDocument: Document | null = null;

function rejectInvalidLock(event: Event) {
  const request = latestRequest;
  if (request && document.pointerLockElement === request.canvas && (request.rejected || !request.valid())) {
    request.rejected = true;
    request.reject?.();
    document.exitPointerLock();
    // An obsolete acquisition must not start a new ESC/menu lock session.
    event.stopImmediatePropagation();
  }
}

export async function requestCameraPointerLock(element: HTMLCanvasElement, source: 'canvas' | 'resume' = 'canvas'): Promise<'locked' | 'failed' | 'skipped'> {
  // 터치 환경은 시점 드래그 영역으로 조작하므로 커서 잠금을 요청하지 않음
  if (isMobileBrowser()) return 'skipped';
  if (!element.requestPointerLock || !canRequestCameraPointerLock(element, source) || inFlight) return 'failed';
  if (document.pointerLockElement === element) return 'locked';
  if (observedDocument !== document) {
    observedDocument?.removeEventListener('pointerlockchange', rejectInvalidLock, true);
    document.addEventListener('pointerlockchange', rejectInvalidLock, true);
    observedDocument = document;
  }
  const request = { canvas: element, valid: captureCameraPointerLockGuard(element, source), rejected: false, reject: undefined as (() => void) | undefined };
  latestRequest = request;
  inFlight = true;

  const attempt = (raw: boolean) => new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (locked: boolean) => {
      if (settled) {
        if (locked && latestRequest === request && request.rejected && document.pointerLockElement === element) {
          document.exitPointerLock();
        }
        return;
      }
      settled = true;
      clearTimeout(timer);
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('pointerlockerror', onError);
      request.reject = undefined;
      if (locked && (!request.valid() || request.rejected)) {
        request.rejected = true;
        if (document.pointerLockElement === element) document.exitPointerLock();
        resolve(false);
      } else resolve(locked);
    };
    const onChange = () => finish(document.pointerLockElement === element);
    const onError = () => finish(false);
    const timer = setTimeout(() => finish(document.pointerLockElement === element), 2000);
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('pointerlockerror', onError);
    request.reject = () => finish(false);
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

  let acquired = false;
  const stillValid = () => {
    if (request.valid() && !request.rejected) return true;
    request.rejected = true;
    if (document.pointerLockElement === element) document.exitPointerLock();
    return false;
  };
  try {
    const rawLocked = await attempt(true);
    if (!stillValid()) return 'failed';
    if (rawLocked) {
      acquired = true;
      return 'locked';
    }
    // A state change cancels both the result and the fallback request.
    const fallbackLocked = await attempt(false);
    if (!stillValid()) return 'failed';
    if (fallbackLocked) {
      acquired = true;
      return 'locked';
    }
    return 'failed';
  } finally {
    inFlight = false;
    // Keep the guard for acquisitions arriving after an error or timeout.
    if (acquired) {
      if (latestRequest === request) latestRequest = null;
    } else request.rejected = true;
  }
}
