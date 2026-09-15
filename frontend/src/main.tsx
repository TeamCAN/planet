import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { WorldProvider } from 'koota/react'
import { createWorld } from 'koota'
import LevaProvider from '@/global/components/canvas/helpers/LevaProvider.tsx'
import { startLoadingPerformanceTracking } from '@/global/utils/loadingPerformance';
import { useSceneStore } from '@/scenes/stores/useSceneStore';

const world = createWorld();
if (import.meta.env.DEV && new URLSearchParams(location.search).has('loading-perf')) {
  if (new URLSearchParams(location.search).get('loading-perf') === 'entry') useSceneStore.getState().setCurrentScene('ENTRY');
  startLoadingPerformanceTracking();
}

createRoot(document.getElementById('root')!).render(
  <WorldProvider world={world}>
    <LevaProvider />
    <App />
  </WorldProvider>,
)
