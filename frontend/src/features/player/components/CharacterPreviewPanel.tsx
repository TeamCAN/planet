import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { EYE_LABELS, HAT_LABELS } from '../customization';
import { useCharacterAppearanceStore } from '../stores/useCharacterAppearanceStore';
import type { PreviewMotion } from './CharacterPreview';
import './character-customizer.css';

const CharacterPreview = lazy(() => import('./CharacterPreview'));
const motions: Record<PreviewMotion, string> = { idle: '정지', crouch: '웅크리기', move: '이동', jump: '점프' };

class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p role="status">3D 미리보기를 불러오지 못했습니다. 외형은 계속 설정할 수 있어요.</p> : this.props.children;
  }
}

export default function CharacterPreviewPanel() {
  const appearance = useCharacterAppearanceStore((state) => state.appearance);
  const [motion, setMotion] = useState<PreviewMotion>('idle');
  return <section className="character-preview-panel">
    <div className="character-customizer__stage">
    <div className="character-customizer__preview" role="img" aria-label={`${HAT_LABELS[appearance.hat]}, ${EYE_LABELS[appearance.eyes]}, 높이 ${Math.round(appearance.height * 100)}%, ${motions[motion]} 미리보기`}>
      <PreviewBoundary><Suspense fallback={<p role="status">캐릭터 준비 중…</p>}><CharacterPreview appearance={appearance} motion={motion} /></Suspense></PreviewBoundary>
    </div>
    <p className="character-customizer__hint">드래그해서 회전 · 모션은 반복 재생됩니다</p>
    <div className="character-customizer__options" role="group" aria-label="모션 미리보기">
      {(Object.keys(motions) as PreviewMotion[]).map((value) => <button key={value} type="button" aria-pressed={motion === value} onClick={() => setMotion(value)}>{motions[value]}</button>)}
    </div>
    </div>
  </section>;
}
