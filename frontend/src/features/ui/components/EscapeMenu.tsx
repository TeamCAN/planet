import { useEffect, useRef, useState } from 'react';
import { requestCameraPointerLock } from '@/features/camera/requestCameraPointerLock';
import GraphicsSettingsPanel from '@/features/graphic/settings/GraphicsSettingsPanel';
import { useLoadingStore } from '@/features/ui/stores/useLoadingStore';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { progressionBlocksInput } from '@/features/progression/progressionInput';
import { useProgressionStore } from '@/features/progression/useProgressionStore';
import '@/features/ui/styles/escape-menu.css';

const HIDDEN_SCENES = new Set(['ENTRY', 'PLANET_SELECT', 'SESSION_SELECT']);

export default function EscapeMenu() {
  const progressionOpen = useProgressionStore(state => state.open);
  const currentScene = useSceneStore((state) => state.currentScene);
  const isTransitionComplete = useLoadingStore((state) => state.isTransitionComplete);
  const [openedScene, setOpenedScene] = useState<string | null>(null);
  const [tab, setTab] = useState<'general' | 'graphics'>('graphics');
  const previousPointerLockElementRef = useRef<HTMLCanvasElement | null>(null);
  const hidden = HIDDEN_SCENES.has(currentScene) || !isTransitionComplete;
  const open = openedScene === currentScene;

  const resume = () => {
    const previousElement = previousPointerLockElementRef.current;
    if (previousElement?.isConnected) void requestCameraPointerLock(previousElement);
    setOpenedScene(null);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || hidden || progressionBlocksInput()) return;
      // 포인터 잠금 중 ESC는 브라우저의 잠금 해제를 우선 사용
      if (document.pointerLockElement) return;
      event.preventDefault();
      setOpenedScene((current) => current === currentScene ? null : currentScene);
    };
    let previousPointerLockElement = document.pointerLockElement;
    if (previousPointerLockElement instanceof HTMLCanvasElement) {
      previousPointerLockElementRef.current = previousPointerLockElement;
    }
    const onPointerLockChange = () => {
      const currentPointerLockElement = document.pointerLockElement;
      if (currentPointerLockElement instanceof HTMLCanvasElement) {
        previousPointerLockElementRef.current = currentPointerLockElement;
      }
      if (previousPointerLockElement && !currentPointerLockElement && !hidden && !progressionBlocksInput()) {
        if (previousPointerLockElement instanceof HTMLCanvasElement) {
          previousPointerLockElementRef.current = previousPointerLockElement;
        }
        setOpenedScene(currentScene);
      }
      previousPointerLockElement = currentPointerLockElement;
    };
    window.addEventListener('keydown', onKeyDown);
    const unsubscribeProgression = useProgressionStore.subscribe(state => { if (state.open) setOpenedScene(null); });
    document.addEventListener('pointerlockchange', onPointerLockChange);
    return () => {
      unsubscribeProgression();
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    };
  }, [currentScene, hidden]);

  if (!open || hidden || progressionOpen) return null;
  return (
    <div className="escape-menu" role="dialog" aria-modal="true" aria-label="게임 메뉴">
      <div className="escape-menu__panel">
        <nav role="tablist" aria-label="설정 탭">
          <button type="button" role="tab" aria-selected={tab === 'general'} onClick={() => setTab('general')}>일반</button>
          <button type="button" role="tab" aria-selected={tab === 'graphics'} onClick={() => setTab('graphics')}>그래픽</button>
        </nav>
        {tab === 'general'
          ? <section role="tabpanel"><button type="button" onClick={resume}>계속하기</button></section>
          : <div role="tabpanel"><GraphicsSettingsPanel /></div>}
      </div>
    </div>
  );
}
