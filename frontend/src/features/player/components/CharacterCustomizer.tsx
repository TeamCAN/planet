import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { cyclePreset, DEFAULT_APPEARANCE, EYE_LABELS, EYE_PRESETS, HAT_LABELS, HAT_PRESETS } from '../customization';
import { useCharacterAppearanceStore } from '../stores/useCharacterAppearanceStore';
import type { PreviewMotion } from './CharacterPreview';
import './character-customizer.css';

const CharacterPreview = lazy(() => import('./CharacterPreview'));
const motions: Record<PreviewMotion, string> = { idle: '정지', crouch: '웅크리기', move: '이동', jump: '점프' };

function PresetStepper<T extends string>({ label, presets, labels, value, onChange }: {
  label: string; presets: readonly T[]; labels: Record<T, string>; value: T; onChange: (value: T) => void;
}) {
  return <fieldset><legend>{label}</legend>
    <div className="character-customizer__stepper">
      <button type="button" aria-label={`이전 ${label}`} onClick={() => onChange(cyclePreset(presets, value, -1))}>‹</button>
      <div className="character-customizer__selection" aria-live="polite" aria-atomic="true">
        <strong>{labels[value]}</strong><span>{presets.indexOf(value) + 1} / {presets.length}</span>
      </div>
      <button type="button" aria-label={`다음 ${label}`} onClick={() => onChange(cyclePreset(presets, value, 1))}>›</button>
    </div>
  </fieldset>;
}

class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p role="status">3D 미리보기를 불러오지 못했습니다. 외형은 계속 설정할 수 있어요.</p> : this.props.children;
  }
}

export default function CharacterCustomizer() {
  const appearance = useCharacterAppearanceStore((state) => state.appearance);
  const setAppearance = useCharacterAppearanceStore((state) => state.setAppearance);
  const [motion, setMotion] = useState<PreviewMotion>('idle');
  return <section className="character-customizer" aria-label="캐릭터 커스터마이징">
    <div className="character-customizer__heading">
      <strong>나의 캐릭터</strong>
      <button type="button" onClick={() => { setAppearance(DEFAULT_APPEARANCE); setMotion('idle'); }}>초기화</button>
    </div>
    <div className="character-customizer__stage">
    <div className="character-customizer__preview" role="img" aria-label={`${HAT_LABELS[appearance.hat]}, ${EYE_LABELS[appearance.eyes]}, 높이 ${Math.round(appearance.height * 100)}%, ${motions[motion]} 미리보기`}>
      <PreviewBoundary><Suspense fallback={<p role="status">캐릭터 준비 중…</p>}><CharacterPreview appearance={appearance} motion={motion} /></Suspense></PreviewBoundary>
    </div>
    <p className="character-customizer__hint">드래그해서 회전 · 모션은 반복 재생됩니다</p>
    <div className="character-customizer__options" role="group" aria-label="모션 미리보기">
      {(Object.keys(motions) as PreviewMotion[]).map((value) => <button key={value} type="button" aria-pressed={motion === value} onClick={() => setMotion(value)}>{motions[value]}</button>)}
    </div>
    </div>
    <div className="character-customizer__settings">
    <label className="character-customizer__height">체형 <span>{Math.round(appearance.height * 100)}%</span>
      <input aria-label="캐릭터 높이" type="range" min="80" max="120" step="1" value={Math.round(appearance.height * 100)} onChange={(event) => setAppearance({ height: Number(event.target.value) / 100 })} />
    </label>
    <p className="character-customizer__hint">높이를 늘리면 너비와 깊이가 함께 줄어들어요</p>
    <PresetStepper label="모자" presets={HAT_PRESETS} labels={HAT_LABELS} value={appearance.hat} onChange={(hat) => setAppearance({ hat })} />
    <PresetStepper label="눈 모양" presets={EYE_PRESETS} labels={EYE_LABELS} value={appearance.eyes} onChange={(eyes) => setAppearance({ eyes })} />
    </div>
  </section>;
}
