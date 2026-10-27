import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { DEFAULT_APPEARANCE, EYE_PRESETS, HAT_PRESETS } from '../customization';
import { useCharacterAppearanceStore } from '../stores/useCharacterAppearanceStore';
import type { PreviewMotion } from './CharacterPreview';
import './character-customizer.css';

const CharacterPreview = lazy(() => import('./CharacterPreview'));
const hats = { none: '없음', cap: '캡 모자', crown: '왕관' };
const eyes = { classic: '기본', round: '동그란 눈', sleepy: '졸린 눈' };
const motions: Record<PreviewMotion, string> = { idle: '정지', crouch: '웅크리기', move: '이동', jump: '점프' };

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
    <div className="character-customizer__preview" role="img" aria-label={`${hats[appearance.hat]}, ${eyes[appearance.eyes]}, 높이 ${Math.round(appearance.height * 100)}%, ${motions[motion]} 미리보기`}>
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
    <fieldset><legend>모자</legend><div className="character-customizer__options">
      {HAT_PRESETS.map((hat) => <button key={hat} type="button" aria-pressed={appearance.hat === hat} onClick={() => setAppearance({ hat })}>{hats[hat]}</button>)}
    </div></fieldset>
    <fieldset><legend>눈 모양</legend><div className="character-customizer__options">
      {EYE_PRESETS.map((eye) => <button key={eye} type="button" aria-pressed={appearance.eyes === eye} onClick={() => setAppearance({ eyes: eye })}>{eyes[eye]}</button>)}
    </div></fieldset>
    </div>
  </section>;
}
