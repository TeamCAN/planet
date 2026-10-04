import { useState } from 'react';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useEntryUiStore } from '@/scenes/stores/useEntryUiStore';

/**
 * Entry를 벗어나기 시작했는지 여부.
 * Entry에서 쓰지 않는 무거운 UI를 첫 화면 뒤로 미루되, 입장 전환 로더가 화면을 덮는 동안
 * 불러와 씬 전환 순간에 작업이 몰리지 않게 한다. 한 번 마운트한 뒤에는 Entry로 돌아와도
 * 유지해 기존 상태가 초기화되지 않게 한다.
 */
export function useHasLeftEntry(): boolean {
  const inEntry = useSceneStore((state) => state.currentScene === 'ENTRY');
  const entering = useEntryUiStore((state) => state.transition === 'enterToSelect');
  const leaving = !inEntry || entering;
  const [hasLeft, setHasLeft] = useState(leaving);
  if (leaving && !hasLeft) setHasLeft(true);
  return hasLeft;
}
