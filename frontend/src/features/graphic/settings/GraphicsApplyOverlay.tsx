import { useGraphicsSettingsStore } from './useGraphicsSettingsStore';

export default function GraphicsApplyOverlay() {
  const status = useGraphicsSettingsStore((state) => state.status);
  if (status !== 'preparing' && status !== 'recovering') return null;
  return (
    <div role="status" style={{
      position: 'fixed', inset: 0, zIndex: 70, background: '#182334',
      display: 'grid', placeItems: 'center', color: '#e9f9ff', pointerEvents: 'none',
    }}>
      {status === 'recovering' ? '이전 그래픽 설정 복구 중…' : '그래픽 설정 적용 중…'}
    </div>
  );
}
