import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import SettingsSyncStatus from '@/features/accounts/settings/components/SettingsSyncStatus';
import { useState } from 'react';
import MobileLayoutEditor from './MobileLayoutEditor';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';
export default function ControlsSettingsPanel() {
  const [editingMobile, setEditingMobile] = useState(false);
  const controls = useSettingsStore(state => state.settings.controls);
  const update = useSettingsStore(state => state.updateSettings);
  const touch = isMobileBrowser();
  return <section className="settings-page controls-settings" aria-label="조작 설정">
    <div className="settings-list">
      <label className="settings-row settings-row--slider">
        <span className="settings-row__copy"><strong>{touch ? '시점 감도' : '마우스 감도'}</strong><small>{touch ? '화면을 드래그할 때 시점 회전 속도' : '시점 회전 속도'}</small></span>
        <span className="settings-slider"><input type="range" min="0.0001" max="0.02" step="0.0001"
          value={controls.mouseSensitivity} onChange={event => update({ controls: { mouseSensitivity: event.target.valueAsNumber } })} />
          <output>{controls.mouseSensitivity.toFixed(4)}</output></span>
      </label>
      <label className="settings-row"><span className="settings-row__copy"><strong>Y축 반전</strong><small>{touch ? '드래그 상하 방향 반전' : '마우스 상하 움직임 반전'}</small></span>
        <input type="checkbox" checked={controls.invertY} onChange={event => update({ controls: { invertY: event.target.checked } })} />
      </label>
      <div className="settings-row">
        <span className="settings-row__copy"><strong>모바일 버튼 위치</strong><small>터치 조작 버튼을 드래그해 원하는 위치에 배치합니다.</small></span>
        <button type="button" className="mobile-layout-open" onClick={() => setEditingMobile(true)}>위치 편집</button>
      </div>
    </div>
    <SettingsSyncStatus />
    {editingMobile && <MobileLayoutEditor onClose={() => setEditingMobile(false)} />}
  </section>;
}
