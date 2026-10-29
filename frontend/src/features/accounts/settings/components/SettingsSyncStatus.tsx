import { useSettingsSyncStore } from '../stores/useSettingsSyncStore';
import { settingsSync } from '../services/settingsSyncRuntime';

export default function SettingsSyncStatus() {
  const { status, message, guest, cacheAvailable } = useSettingsSyncStore();
  const labels = { loading: '서버 설정을 불러오는 중', synced: '서버 저장 완료', pending: '서버 저장 대기',
    saving: '서버 저장 중', offline: '서버 연결 대기: 변경 사항을 이 기기에 보관 중', error: '설정 저장 확인 필요' };
  if (guest && cacheAvailable && !message) return null;
  return <div className="settings-sync-status" role="status" aria-live="polite">
    {!guest && <span>{labels[status]}</span>}
    {!cacheAvailable && <p>브라우저에 저장할 수 없어 미전송 변경은 창을 닫으면 사라질 수 있습니다.</p>}
    {message && <p>{message}</p>}
    {!guest && (status === 'error' || status === 'offline') && <button type="button" onClick={() => settingsSync.retry()}>저장 재시도</button>}
  </div>;
}
