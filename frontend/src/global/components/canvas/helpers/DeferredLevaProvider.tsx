import { lazy, Suspense } from 'react';
import { useHasLeftEntry } from '@/scenes/hooks/useHasLeftEntry';

// Leva 패널은 Entry에서 숨겨지고 게임 설정 모듈 전체를 참조하므로 Entry를 벗어날 때 불러온다.
const LevaProvider = lazy(() => import('./LevaProvider'));

export default function DeferredLevaProvider() {
  const hasLeftEntry = useHasLeftEntry();
  if (!hasLeftEntry) return null;
  return <Suspense fallback={null}><LevaProvider /></Suspense>;
}
