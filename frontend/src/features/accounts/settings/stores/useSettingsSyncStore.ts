import { create } from 'zustand';
export type SyncStatus = 'loading' | 'synced' | 'pending' | 'saving' | 'offline' | 'error';
export const useSettingsSyncStore = create<{ status: SyncStatus; message: string; guest: boolean; cacheAvailable: boolean }>(() => ({
  status: 'loading', message: '', guest: true, cacheAvailable: true,
}));
