import type { CSSProperties } from 'react';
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
  const horizontal = Math.round(settings.horizontalOffset * 100);
  const top = Math.round(settings.topMargin * 100);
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
        <label className="settings-row">
          <span className="settings-row__copy"><strong>표시 위치</strong><small>나침반과 화면 가장자리를 피해 배치합니다.</small></span>
          <select aria-label="백미러 위치" value={settings.position} onChange={event => change({ position: event.target.value as RearViewSettings['position'] })}>
            <option value="top-left">좌측 상단</option><option value="top-center">중앙 상단</option><option value="top-right">우측 상단</option>
          </select>
        </label>
        <label className="settings-row">
          <span className="settings-row__copy"><strong>크기</strong><small>화면이 좁으면 비율을 유지하며 줄어듭니다.</small></span>
          <select aria-label="백미러 크기" value={settings.size} onChange={event => change({ size: event.target.value as RearViewSettings['size'] })}>
            <option value="small">작게</option><option value="medium">보통</option><option value="large">크게</option>
          </select>
        </label>
        <label className="settings-row settings-row--slider">
          <span className="settings-row__copy"><strong>가로 보정</strong><small>선택한 위치에서 좌우로 조절합니다.</small></span>
          <span className="settings-slider"><input type="range" aria-label="백미러 가로 보정" min="-20" max="20" step="1" value={horizontal}
            style={{ '--range-progress': `${(horizontal + 20) / 40 * 100}%` } as CSSProperties}
            onChange={event => change({ horizontalOffset: event.target.valueAsNumber / 100 })} /><output>{horizontal > 0 ? '+' : ''}{horizontal}%</output></span>
        </label>
        <label className="settings-row settings-row--slider">
          <span className="settings-row__copy"><strong>위쪽 여백</strong><small>화면 높이를 기준으로 거리를 조절합니다.</small></span>
          <span className="settings-slider"><input type="range" aria-label="백미러 위쪽 여백" min="2" max="25" step="1" value={top}
            style={{ '--range-progress': `${(top - 2) / 23 * 100}%` } as CSSProperties}
            onChange={event => change({ topMargin: event.target.valueAsNumber / 100 })} /><output>{top}%</output></span>
        </label>
      </div>
      <div className="rear-view-settings__actions"><button type="button" onClick={() => change(createDefaultRearViewSettings())}>백미러 기본값 복원</button></div>
      <SettingsSyncStatus />
    </section>
  );
}
