import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import type { CSSProperties } from 'react';
import SettingsSyncStatus from '@/features/accounts/settings/components/SettingsSyncStatus';

type AudioKey = 'masterVolume' | 'musicVolume' | 'sfxVolume';

const AUDIO_ROWS: Array<{
  key: AudioKey;
  label: string;
}> = [
  { key: 'masterVolume', label: '전체 음량' },
  { key: 'musicVolume', label: '배경 음악' },
  { key: 'sfxVolume', label: '효과음' },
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
      <div className="settings-list">
        {AUDIO_ROWS.map((row) => {
          const value = audio[row.key];
          const percentage = Math.round(value * 100);
          return (
            <label className={`settings-row settings-row--slider${row.key === 'masterVolume' ? ' audio-settings__master' : ''}`} key={row.key}>
              <span className="settings-row__copy">
                <strong>{row.label}</strong>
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
