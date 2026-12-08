import type { CSSProperties } from 'react';
import { cyclePreset, DEFAULT_APPEARANCE, EYE_LABELS, EYE_PRESETS, HAT_LABELS, HAT_PRESETS } from '../customization';
import { useCharacterAppearanceStore } from '../stores/useCharacterAppearanceStore';
import './character-customizer.css';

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

export default function CharacterCustomizer() {
  const appearance = useCharacterAppearanceStore((state) => state.appearance);
  const setAppearance = useCharacterAppearanceStore((state) => state.setAppearance);
  return <section className="character-customizer" aria-label="캐릭터 커스터마이징">
    <div className="character-customizer__heading">
      <strong>나의 캐릭터</strong>
      <button type="button" onClick={() => setAppearance(DEFAULT_APPEARANCE)}>초기화</button>
    </div>
    <div className="character-customizer__settings">
    <label className="character-customizer__height">체형 <span>{Math.round(appearance.height * 100)}%</span>
      <input style={{ '--range-progress': `${(appearance.height - 0.8) / 0.4 * 100}%` } as CSSProperties} aria-label="캐릭터 높이" type="range" min="80" max="120" step="1" value={Math.round(appearance.height * 100)} onChange={(event) => setAppearance({ height: Number(event.target.value) / 100 })} />
    </label>
    <PresetStepper label="모자" presets={HAT_PRESETS} labels={HAT_LABELS} value={appearance.hat} onChange={(hat) => setAppearance({ hat })} />
    <PresetStepper label="눈 모양" presets={EYE_PRESETS} labels={EYE_LABELS} value={appearance.eyes} onChange={(eyes) => setAppearance({ eyes })} />
    </div>
  </section>;
}
