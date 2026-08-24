import { useEffect } from 'react';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import { useLoadingStore } from '../stores/useLoadingStore';

const DEFAULT_TITLE = '· Planet ·';
const LOADING_TITLES = [
  'Loading',
  'Loading .',
  'Loading . .',
  'Loading . . .',
  'Loading . .',
  'Loading .',
];
const NON_GAME_SCENES = new Set(['ENTRY', 'PLANET_SELECT', 'SESSION_SELECT']);

export default function BrowserTab() {
  const currentScene = useSceneStore((state) => state.currentScene);
  const isTransitionComplete = useLoadingStore((state) => state.isTransitionComplete);
  const isLoading = !NON_GAME_SCENES.has(currentScene) && !isTransitionComplete;

  useEffect(() => {
    const favicon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (!favicon) return;

    favicon.href = currentScene === 'PLANET' && !isLoading
      ? '/planet_snow.svg'
      : '/planet.svg';
  }, [currentScene, isLoading]);

  useEffect(() => {
    if (!isLoading) {
      document.title = DEFAULT_TITLE;
      return;
    }

    let frame = 0;
    document.title = LOADING_TITLES[frame];

    const interval = window.setInterval(() => {
      frame = (frame + 1) % LOADING_TITLES.length;
      document.title = LOADING_TITLES[frame];
    }, 400);

    return () => window.clearInterval(interval);
  }, [isLoading]);

  return null;
}
