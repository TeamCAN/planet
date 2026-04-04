import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { WorldProvider } from 'koota/react'
import { createWorld } from 'koota'
import LevaProvider from '@/global/components/canvas/helpers/LevaProvider.tsx'

const world = createWorld();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WorldProvider world={world}>
      <LevaProvider>
        <App />
      </LevaProvider>
    </WorldProvider>
  </StrictMode>,
)
