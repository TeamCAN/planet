import { useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { activateModalFocus } from '@/features/ui/modalFocus';
import { createPortal } from 'react-dom';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import { DEFAULT_MOBILE_LAYOUTS, EMBER_CONTROL_IDS, MOBILE_CONTROL_SIZE, SNOW_CONTROL_IDS, mobileControlStyle, mobileProfileForScene, type MobileControlId, type MobileControlPosition, type MobileLayouts, type MobileProfileId } from '@/features/ui/mobileLayout';
import { mobileControlIcon } from '@/features/ui/components/mobileControlIcons';
import { MobileControlIcon } from '@/features/ui/components/MobileControlIcon';
import { useSceneStore } from '@/scenes/stores/useSceneStore';
import './mobile-layout-editor.css';

const labels: Record<MobileControlId, string> = {
  blink: '점멸', shield: '보호막', stick: '이동', jump: '점프', boost: '대시', prone: '엎드리기', sprint: '달리기',
  fireLeft: '보조 사격', fire: '사격', aim: '조준', reload: '재장전', weapons: '무기 슬롯',
};

export default function MobileLayoutEditor({ onClose }: { onClose: () => void }) {
  const saved = useSettingsStore(state => state.settings.controls.mobileLayout);
  const update = useSettingsStore(state => state.updateSettings);
  const scene = useSceneStore(state => state.currentScene);
  const [profile, setProfile] = useState<MobileProfileId>(() => mobileProfileForScene(scene) ?? 'snow');
  const [layouts, setLayouts] = useState<MobileLayouts>(() => structuredClone(saved));
  const [active, setActive] = useState<MobileControlId | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const closeEditor = useEffectEvent(onClose);
  useLayoutEffect(() => activateModalFocus(dialog.current!, { onEscape: () => closeEditor() }), []);

  const move = (id: MobileControlId, event: PointerEvent<HTMLButtonElement>) => {
    const bounds = stage.current?.getBoundingClientRect();
    if (!bounds) return;
    // Keep the whole control on screen using its rendered size (tiers and the slot bar differ).
    const control = event.currentTarget.getBoundingClientRect();
    const radiusX = control.width / 2;
    const radiusY = control.height / 2;
    const x = Math.min(1 - radiusX / bounds.width, Math.max(radiusX / bounds.width, (event.clientX - bounds.left) / bounds.width));
    const y = Math.min(1 - radiusY / bounds.height, Math.max(radiusY / bounds.height, (event.clientY - bounds.top) / bounds.height));
    setLayouts(current => ({ ...current, [profile]: { ...current[profile], [id]: { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 } } }));
  };
  const save = () => {
    update({ controls: { mobileLayout: layouts } });
    onClose();
  };

  return createPortal(<div ref={dialog} tabIndex={-1} className="mobile-layout-editor" role="dialog" aria-modal="true" aria-label="모바일 버튼 위치 편집">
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
      {(profile === 'snow' ? SNOW_CONTROL_IDS : EMBER_CONTROL_IDS).map((id: MobileControlId) => <button key={id} type="button"
        className={`mobile-layout-editor__control mobile-layout-editor__control--${MOBILE_CONTROL_SIZE[id]}${profile === 'ember' ? ' is-round' : ''}${active === id ? ' is-active' : ''}`}
        aria-label={labels[id]}
        style={mobileControlStyle((layouts[profile] as Record<MobileControlId, MobileControlPosition>)[id])}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); setActive(id); move(id, event); }}
        onPointerMove={event => { if (active === id) move(id, event); }}
        onPointerUp={() => setActive(null)} onPointerCancel={() => setActive(null)}
        onLostPointerCapture={() => setActive(null)}>
        {profile === 'ember' && mobileControlIcon(id) ? <MobileControlIcon shapes={mobileControlIcon(id)!} /> : labels[id]}
      </button>)}
    </div>
  </div>, document.body);
}
