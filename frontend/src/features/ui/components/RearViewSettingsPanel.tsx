import { useState, type CSSProperties } from 'react';
import RearViewLayoutEditor from './RearViewLayoutEditor';
import SettingsSyncStatus from '@/features/accounts/settings/components/SettingsSyncStatus';
import { createDefaultRearViewSettings } from '@/features/accounts/settings/constants';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import type { RearViewSettings } from '@/features/accounts/settings/types';
import { getRearViewRect } from '@/features/camera/rearView/rearViewLayout';
import { useRearViewViewport } from '@/features/camera/rearView/useRearViewViewport';
import '@/features/ui/styles/rear-view-settings.css';

export default function RearViewSettingsPanel() {
  const settings = useSettingsStore(state => state.settings.hud.rearView);
  const update = useSettingsStore(state => state.updateSettings);
  const viewport = useRearViewViewport();
  const rect = getRearViewRect(viewport.width, viewport.height, 1, settings, viewport.insets);
  const change = (rearView: Partial<RearViewSettings>) => update({ hud: { rearView } });
  const [editing, setEditing] = useState(false);
  const compassWidth = Math.min(540, viewport.width * (viewport.width <= 680 ? 0.68 : 0.52));
  return (
    <section className="settings-page rear-view-settings" aria-label="백미러 설정">
      <figure className="rear-view-settings__preview">
        <div className="rear-view-preview" role="img" aria-label="현재 화면에서의 백미러 배치 미리보기"
          style={{ '--preview-aspect': viewport.width / viewport.height } as CSSProperties}>
          <div className="rear-view-preview__compass" aria-hidden="true" style={{
            width: `${compassWidth / viewport.width * 100}%`, top: `${Math.max(10, viewport.insets.top) / viewport.height * 100}%`,
            height: `${80 / viewport.height * 100}%`,
          }}>N · E · S</div>
          <span className="rear-view-preview__crosshair" aria-hidden="true">+</span>
          {settings.enabled ? <div className="rear-view-preview__mirror" style={{
            left: `${rect.left / viewport.width * 100}%`, top: `${rect.top / viewport.height * 100}%`,
            width: `${rect.width / viewport.width * 100}%`, height: `${rect.height / viewport.height * 100}%`,
          }}>후방</div> : <span className="rear-view-preview__off">백미러 꺼짐</span>}
          <span className="rear-view-preview__health" aria-hidden="true">HP ━━━━━</span>
        </div>
        <figcaption>현재 화면 기준 미리보기 · 변경 사항은 바로 반영됩니다.</figcaption>
      </figure>
      <div className="settings-list">
        <label className="settings-row">
          <span className="settings-row__copy"><strong>백미러 표시</strong><small>TPS 전투에서 후방 화면을 표시합니다.</small></span>
          <input type="checkbox" aria-label="백미러 표시" checked={settings.enabled} onChange={event => change({ enabled: event.target.checked })} />
        </label>
        <div className="settings-row">
          <span className="settings-row__copy"><strong>백미러 배치</strong><small>전체 화면에서 드래그하여 위치와 크기를 편집합니다.</small></span>
          <button type="button" className="rear-view-settings__edit" onClick={() => setEditing(true)}>배치 편집</button>
        </div>
      </div>
      <div className="rear-view-settings__actions"><button type="button" onClick={() => change({ ...createDefaultRearViewSettings(), customPosition: null })}>백미러 기본값 복원</button></div>
      <SettingsSyncStatus />
      {editing && <RearViewLayoutEditor onClose={() => setEditing(false)} />}
    </section>
  );
}
