import { useEffect } from 'react';
import { mountSettingsSync } from '../services/settingsSyncRuntime';
export function useSettingsSync() { useEffect(mountSettingsSync, []); }
