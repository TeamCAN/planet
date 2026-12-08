import { useSettingsStore } from '../stores/useSettingsStore';
import { useSettingsSyncStore } from '../stores/useSettingsSyncStore';
import { useGraphicsSettingsStore } from '@/features/graphic/settings/useGraphicsSettingsStore';
import { useAuthStore } from '@/features/accounts/auth/stores/useAuthStore';
import { loadGraphicsPreset } from '@/features/graphic/settings/graphicsPresetStorage';
import { loadGraphicsSnapshots } from '@/features/graphic/settings/graphicsSnapshotStorage';
import { createDefaultSettings } from '../constants';
import { browserSettingsStorage } from '../storage/settingsCache';
import { getMySettings, patchMySettings } from './settingsService';
import { SettingsSyncController } from './SettingsSyncController';
import { isMobileBrowser } from '@/features/ui/isMobileBrowser';

export const settingsSync = new SettingsSyncController({
  api: { get: getMySettings, patch: patchMySettings },
  storage: browserSettingsStorage(),
  hydrate: (settings, reset) => {
    const useMobileDefault = settings.revision === 0 && typeof navigator !== 'undefined' && typeof window !== 'undefined' && isMobileBrowser()
      && settings.hud.rearView.size === 'medium';
    const hud = useMobileDefault
      ? { rearView: { ...settings.hud.rearView, size: 'tiny' as const } }
      : settings.hud;
    useSettingsStore.getState().hydrate({ ...settings, hud });
    if (useMobileDefault) settingsSync.change({ hud: { rearView: { size: 'tiny' } } });
    useGraphicsSettingsStore.getState().hydratePreferences(settings.graphics, reset);
  },
  status: (status, message, guest, cacheAvailable) => useSettingsSyncStore.setState({ status, message, guest, cacheAvailable }),
  online: () => typeof navigator === 'undefined' || navigator.onLine,
  schedule: (callback, delay) => setTimeout(callback, delay),
  cancel: timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
  random: Math.random,
  guestDefaults: () => {
    const settings = createDefaultSettings();
    const storage = browserSettingsStorage();
    if (storage) {
      const preset = loadGraphicsPreset(storage);
      const { snapshots } = loadGraphicsSnapshots(storage);
      settings.graphics = { preset, values: structuredClone(snapshots[preset].values) };
    }
    return settings;
  },
});

export function mountSettingsSync() {
  const unsubscribeSettings = useSettingsStore.subscribe((state, previous) => {
    if (state.userRevision !== previous.userRevision) settingsSync.change(state.lastChange);
  });
  const unsubscribeGraphics = useGraphicsSettingsStore.subscribe((state, previous) => {
    if (state.status === 'applied' && state.applied) {
      if (state.userAppliedRevision !== previous.userAppliedRevision && state.origin === 'user')
        settingsSync.change({ graphics: state.applied }, true);
      else if (state.applied !== previous.applied) settingsSync.graphicsApplied(state.applied);
    }
    if (state.origin === 'recovery' && state.status !== previous.status) settingsSync.graphicsFailed();
  });
  let uid = useAuthStore.getState().user?.uid ?? null;
  settingsSync.start(uid);
  const unsubscribeAuth = useAuthStore.subscribe(state => {
    const next = state.user?.uid ?? null;
    if (next !== uid) { uid = next; settingsSync.start(uid); }
  });
  const refresh = () => settingsSync.connectionChanged();
  const persist = () => settingsSync.persist();
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('offline', refresh);
  window.addEventListener('pagehide', persist);
  return () => {
    unsubscribeAuth(); unsubscribeSettings(); unsubscribeGraphics();
    window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh);
    window.removeEventListener('offline', refresh); window.removeEventListener('pagehide', persist);
    settingsSync.stop();
  };
}
