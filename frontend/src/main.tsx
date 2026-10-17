import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { WorldProvider } from 'koota/react'
import { createWorld } from 'koota'
import DeferredLevaProvider from '@/global/components/canvas/helpers/DeferredLevaProvider.tsx'
import { beginLoadingSegment } from '@/global/utils/loadingMetrics'
import { useSceneStore } from '@/scenes/stores/useSceneStore'

// 다운로드·파싱 시간을 포함하도록 페이지 탐색 시작 시각을 기준으로 측정
const restoredScene = useSceneStore.getState().currentScene;
if (restoredScene === 'ENTRY') beginLoadingSegment('entry', {}, 0);
else beginLoadingSegment('restore', { scene: restoredScene }, 0);
const world = createWorld();

createRoot(document.getElementById('root')!).render(
  <WorldProvider world={world}>
    <DeferredLevaProvider />
    <App />
  </WorldProvider>,
)
