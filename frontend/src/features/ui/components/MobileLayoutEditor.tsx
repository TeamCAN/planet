import { useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import { DEFAULT_MOBILE_LAYOUTS, EMBER_CONTROL_IDS, SNOW_CONTROL_IDS, mobileControlStyle, mobileProfileForScene, type MobileControlId, type MobileLayouts, type MobileProfileId } from '@/features/ui/mobileLayout';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import './mobile-layout-editor.css';

const labels: Record<MobileControlId, string> = {
  stick: 'Move', jump: 'Jump', boost: 'Dash', prone: 'Prone',
  switch: 'Switch', reload: 'Reload', aim: 'Aim', fire: 'Fire',
};

export default function MobileLayoutEditor({ onClose }: { onClose: () => void }) {
  const saved = useSettingsStore(state => state.settings.controls.mobileLayout);
  const update = useSettingsStore(state => state.updateSettings);
  const scene = useSceneStore(state => state.currentScene);
  const [profile, setProfile] = useState<MobileProfileId>(() => mobileProfileForScene(scene) ?? 'snow');
  const [layouts, setLayouts] = useState<MobileLayouts>(() => structuredClone(saved));
  const [active, setActive] = useState<MobileControlId | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  const move = (id: MobileControlId, event: PointerEvent<HTMLButtonElement>) => {
    const bounds = stage.current?.getBoundingClientRect();
    if (!bounds) return;
    const radius = id === 'stick' ? Math.min(85, Math.max(55, Math.min(bounds.width * .145, bounds.height * .15))) : 46;
    const x = Math.min(1 - radius / bounds.width, Math.max(radius / bounds.width, (event.clientX - bounds.left) / bounds.width));
    const y = Math.min(1 - radius / bounds.height, Math.max(radius / bounds.height, (event.clientY - bounds.top) / bounds.height));
    setLayouts(current => ({ ...current, [profile]: { ...current[profile], [id]: { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 } } }));
  };
  const save = () => {
    update({ controls: { mobileLayout: layouts } });
    onClose();
  };

  return createPortal(<div className="mobile-layout-editor" role="dialog" aria-modal="true" aria-label="모바일 버튼 위치 편집">
    <div className="mobile-layout-editor__toolbar">
      <div><strong>모바일 버튼 위치</strong><span>행성을 선택하고 버튼을 드래그하세요. 각 행성의 배치가 따로 저장됩니다.</span></div>
      <div className="mobile-layout-editor__tools">
        <button type="button" onClick={() => setLayouts(current => ({ ...current, [profile]: structuredClone(DEFAULT_MOBILE_LAYOUTS[profile]) }))}>이 행성 기본 배치</button>
        <button type="button" onClick={onClose}>취소</button>
        <button type="button" className="mobile-layout-editor__save" onClick={save}>저장</button>
      </div>
      <div className="mobile-layout-editor__profiles" role="tablist" aria-label="행성별 조작 배치">
        <button type="button" role="tab" aria-selected={profile === 'snow'} onClick={() => setProfile('snow')}>Snow</button>
        <button type="button" role="tab" aria-selected={profile === 'ember'} onClick={() => setProfile('ember')}>Ember</button>
      </div>
    </div>
    <div className="mobile-layout-editor__stage" ref={stage}>
      <span className="mobile-layout-editor__crosshair" aria-hidden="true">+</span>
      {(profile === 'snow' ? SNOW_CONTROL_IDS : EMBER_CONTROL_IDS).map(id => <button key={id} type="button"
        className={`mobile-layout-editor__control${id === 'stick' ? ' mobile-layout-editor__control--stick' : ''}${active === id ? ' is-active' : ''}`}
        style={mobileControlStyle(profile === 'snow' ? layouts.snow[id as keyof typeof layouts.snow] : layouts.ember[id])}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); setActive(id); move(id, event); }}
        onPointerMove={event => { if (active === id) move(id, event); }}
        onPointerUp={() => setActive(null)} onPointerCancel={() => setActive(null)}
        onLostPointerCapture={() => setActive(null)}>{labels[id]}</button>)}
    </div>
  </div>, document.body);
}
