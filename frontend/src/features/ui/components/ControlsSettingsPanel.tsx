import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import SettingsSyncStatus from '@/features/accounts/settings/components/SettingsSyncStatus';
export default function ControlsSettingsPanel() {
  const controls = useSettingsStore(state => state.settings.controls);
  const update = useSettingsStore(state => state.updateSettings);
  return <section className="settings-page controls-settings" aria-label="조작 설정">
    <div className="settings-list">
      <label className="settings-row settings-row--slider">
        <span className="settings-row__copy"><strong>마우스 감도</strong><small>시점 회전 속도</small></span>
        <span className="settings-slider"><input type="range" min="0.0001" max="0.02" step="0.0001"
          value={controls.mouseSensitivity} onChange={event => update({ controls: { mouseSensitivity: event.target.valueAsNumber } })} />
          <output>{controls.mouseSensitivity.toFixed(4)}</output></span>
      </label>
      <label className="settings-row"><span className="settings-row__copy"><strong>Y축 반전</strong><small>마우스 상하 움직임 반전</small></span>
        <input type="checkbox" checked={controls.invertY} onChange={event => update({ controls: { invertY: event.target.checked } })} />
      </label>
    </div>
    <SettingsSyncStatus />
  </section>;
}
