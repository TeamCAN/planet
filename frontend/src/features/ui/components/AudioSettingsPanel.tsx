import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import type { CSSProperties } from 'react';
import SettingsSyncStatus from '@/features/accounts/settings/components/SettingsSyncStatus';

type AudioKey = 'masterVolume' | 'musicVolume' | 'sfxVolume';

const AUDIO_ROWS: Array<{
  key: AudioKey;
  label: string;
  description: string;
}> = [
  { key: 'masterVolume', label: '전체 음량', description: '모든 게임 사운드' },
  { key: 'musicVolume', label: '배경 음악', description: '행성의 음악과 환경음' },
  { key: 'sfxVolume', label: '효과음', description: '대시, 충돌 및 UI 효과음' },
];

export default function AudioSettingsPanel() {
  const audio = useSettingsStore((state) => state.settings.audio);
  const updateSettings = useSettingsStore((state) => state.updateSettings);

  const updateVolume = (key: AudioKey, value: number) => {
    updateSettings({
      audio: { ...useSettingsStore.getState().settings.audio, [key]: value },
    });
  };

  return (
    <section className="settings-page audio-settings" aria-label="사운드 설정">
      <header className="settings-page__header">
        <span className="settings-eyebrow">SOUNDS OF PLANET</span>
        <h3>나만의 사운드 밸런스</h3>
        <p>빙하 아래 울리는 행성의 소리를 조절합니다.</p>
      </header>

      <div className="settings-list">
        {AUDIO_ROWS.map((row) => {
          const value = audio[row.key];
          const percentage = Math.round(value * 100);
          return (
            <label className={`settings-row settings-row--slider${row.key === 'masterVolume' ? ' audio-settings__master' : ''}`} key={row.key}>
              <span className="settings-row__copy">
                <strong>{row.label}</strong>
                <small>{row.description}</small>
              </span>
              <span className="settings-slider">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={value}
                  aria-label={row.label}
                  style={{ '--range-progress': `${percentage}%` } as CSSProperties}
                  onChange={(event) => updateVolume(row.key, event.target.valueAsNumber)}
                />
                <output>{percentage}%</output>
              </span>
            </label>
          );
        })}
      </div>
      <SettingsSyncStatus />
    </section>
  );
}
