import CharacterPreviewPanel from '../features/player/components/CharacterPreviewPanel';
import { createRoot } from 'react-dom/client';
import { _roots } from '@react-three/fiber';
import CharacterCustomizer from '../features/player/components/CharacterCustomizer';
import { useAuthStore } from '../features/accounts/auth/stores/useAuthStore';
import { useGamePhaseStore } from '../scenes/stores/useGamePhaseStore';

let root: ReturnType<typeof createRoot>;

export function mountCustomizer() {
  const viewport = document.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width, initial-scale=1';
  document.head.appendChild(viewport);
  document.body.style.margin = '0';
  document.body.innerHTML = '<main style="max-width:380px;margin:16px auto;padding:16px;background:#edf2f2"><form id="customizer-test"></form></main>';
  const form = document.getElementById('customizer-test')!;
  form.addEventListener('submit', (event) => { event.preventDefault(); throw new Error('Customizer must not submit nickname form'); });
  root = createRoot(form);
  root.render(<><CharacterCustomizer /><CharacterPreviewPanel /></>);
}

export async function mountEntry(returningGuest = false) {
  root.unmount();
  const { default: EntryScreen } = await import('../scenes/EntryScreen');
  useAuthStore.setState({ isLoading: false, isAuthenticated: false, user: null });
  useGamePhaseStore.setState({ isGuest: returningGuest, guestInfo: returningGuest ? { guestId: 'mobile-test', guestName: 'Guest_2026' } : null });
  document.body.innerHTML = '<div id="entry-test"></div>';
  root = createRoot(document.getElementById('entry-test')!);
  root.render(<EntryScreen />);
}

export function readPreviewPose() {
  const canvas = document.querySelector('canvas')!;
  const state = _roots.get(canvas)!.store.getState();
  const scene = state.scene;
  const pose = scene.getObjectByName('character-preview-pose')!;
  const backend = (state.gl as unknown as { backend: object }).backend;
  return { backend: 'isWebGPUBackend' in backend ? 'webgpu' : 'webgl2', clearAlpha: state.gl.getClearAlpha(), cameraZoom: state.camera.zoom, y: pose.position.y, scaleY: pose.scale.y, bodyScaleY: pose.children[0].children[0].scale.y };
}
