import { createDefaultSettings } from '../constants';
import { mergeSettings, normalizeUserSettings, validateSettingsChanges } from '../validateUserSettings';
import { loadSettingsCache, saveSettingsCache, cacheKey } from '../storage/settingsCache';
import type { CacheStorage } from '../storage/settingsCache';
import type { GraphicsPreferences, RearViewSettings, SettingsChanges, UpdateSettingsRequest, UserSettingsV2 } from '../types';
import type { SyncStatus } from '../stores/useSettingsSyncStore';
import { ApiError } from '@/global/services/ApiError';

type Field = 'graphics' | 'audio.masterVolume' | 'audio.sfxVolume' | 'audio.musicVolume' | 'controls.mouseSensitivity' | 'controls.invertY' | 'controls.mobileLayout' | `hud.rearView.${keyof RearViewSettings}`;
const fields: Field[] = ['graphics', 'audio.masterVolume', 'audio.sfxVolume', 'audio.musicVolume', 'controls.mouseSensitivity', 'controls.invertY', 'controls.mobileLayout',
  'hud.rearView.enabled', 'hud.rearView.position', 'hud.rearView.size', 'hud.rearView.horizontalOffset', 'hud.rearView.topMargin', 'hud.rearView.customPosition'];
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  return Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every(key => Object.hasOwn(right, key) && equal(left[key], right[key]));
}
function read(value: SettingsChanges, field: Field): unknown {
  if (field === 'graphics') return value.graphics;
  if (field.startsWith('hud.')) return value.hud?.rearView?.[field.split('.')[2] as keyof RearViewSettings];
  const [section, key] = field.split('.');
  return (value[section as 'audio' | 'controls'] as Record<string, unknown> | undefined)?.[key];
}
function write(value: SettingsChanges, field: Field, item: unknown) {
  if (field === 'graphics') { if (item === undefined) delete value.graphics; else value.graphics = item as GraphicsPreferences; return; }
  if (field.startsWith('hud.')) {
    const key = field.split('.')[2];
    const rear = { ...value.hud?.rearView } as Record<string, unknown>;
    if (item === undefined) delete rear[key]; else rear[key] = item;
    if (Object.keys(rear).length) value.hud = { rearView: rear as Partial<RearViewSettings> }; else delete value.hud;
    return;
  }
  const [section, key] = field.split('.') as ['audio' | 'controls', string];
  const nested = { ...value[section] } as Record<string, unknown>;
  if (item === undefined) delete nested[key]; else nested[key] = item;
  if (Object.keys(nested).length) value[section] = nested; else delete value[section];
}
export interface SyncDependencies {
  api: {
    get(uid: string, signal: AbortSignal): Promise<UserSettingsV2>;
    patch(uid: string, request: UpdateSettingsRequest, signal: AbortSignal): Promise<UserSettingsV2>;
  };
  storage: CacheStorage | null;
  hydrate(settings: UserSettingsV2, reset: boolean): void;
  status(status: SyncStatus, message: string, guest: boolean, cacheAvailable: boolean): void;
  online(): boolean;
  schedule(callback: () => void, delay: number): unknown;
  cancel(timer: unknown): void;
  random(): number;
  guestDefaults?(): UserSettingsV2;
}
export class SettingsSyncController {
  private uid: string | null = null;
  private active = false;
  private generation = 0;
  private base = createDefaultSettings();
  private pending: SettingsChanges = {};
  private sequences: Partial<Record<Field, number>> = {};
  private sequence = 0;
  private ready = false;
  private busy = false;
  private abort = new AbortController();
  private timer: unknown;
  private attempt = 0;
  private conflicts = 0;
  private blocked = false;
  private graphicsReady = false;
  private cacheAvailable = true;
  private readonly deps: SyncDependencies;
  constructor(deps: SyncDependencies) { this.deps = deps; }
  start(uid: string | null) {
    this.stop();
    this.active = true; this.uid = uid; this.abort = new AbortController();
    this.base = createDefaultSettings(); this.pending = {}; this.sequences = {};
    this.ready = uid === null; this.busy = false; this.blocked = false;
    this.attempt = 0; this.conflicts = 0; this.graphicsReady = false;
    const cache = loadSettingsCache(this.deps.storage, uid);
    this.base = cache?.serverSnapshot ?? (uid === null ? this.deps.guestDefaults?.() ?? createDefaultSettings() : createDefaultSettings());
    this.pending = cache?.pending ?? {};
    for (const field of fields) if (read(this.pending, field) !== undefined) this.sequences[field] = ++this.sequence;
    this.deps.hydrate(mergeSettings(this.base, this.pending), true);
    this.persist();
    if (uid !== null) void this.refresh(); else this.report('synced');
  }
  stop() {
    if (this.active) this.persist();
    this.active = false; this.generation++; this.abort.abort(); this.clearTimer(); this.busy = false;
  }
  deleteCache(uid: string) {
    if (this.uid === uid) { this.stop(); this.pending = {}; }
    try { this.deps.storage?.removeItem(cacheKey(uid)); } catch { /* Storage may be unavailable. */ }
  }
  private report(status: SyncStatus, message = '') { this.deps.status(status, message, this.uid === null, this.cacheAvailable); }
  persist() {
    if (!this.active) return;
    this.cacheAvailable = saveSettingsCache(this.deps.storage, this.uid, { cacheVersion: 2, serverSnapshot: this.base, pending: this.pending });
  }
  change(changes: SettingsChanges, immediate = false) {
    if (!this.active) return;
    validateSettingsChanges(changes);
    for (const field of fields) {
      const value = read(changes, field);
      if (value !== undefined) { write(this.pending, field, structuredClone(value)); this.sequences[field] = ++this.sequence; }
    }
    if (changes.graphics) this.graphicsReady = true;
    this.persist();
    if (this.uid === null) { this.report('synced'); return; }
    if (this.blocked) { this.report('error', '저장 오류를 해결한 뒤 재시도하세요.'); return; }
    this.report(this.deps.online() ? 'pending' : 'offline');
    this.queue(immediate ? 0 : 500);
  }
  graphicsApplied(graphics: GraphicsPreferences) {
    if (this.pending.graphics && equal(this.pending.graphics, graphics)) {
      this.graphicsReady = true;
      if (this.uid !== null) this.queue(0);
    }
  }
  graphicsFailed() { this.graphicsReady = false; this.report('error', '화면 설정을 적용하지 못했습니다. 값을 확인하고 다시 적용하세요.'); }
  private clearTimer() { if (this.timer !== undefined) this.deps.cancel(this.timer); this.timer = undefined; }
  private queue(delay: number) {
    this.clearTimer();
    if (!this.active || this.uid === null || this.blocked || !this.deps.online()) return;
    this.timer = this.deps.schedule(() => { this.timer = undefined; void this.flush(); }, delay);
  }
  async refresh() {
    if (!this.active || this.uid === null || this.busy || this.blocked) return;
    this.clearTimer();
    if (!this.deps.online()) { this.report('offline'); return; }
    this.busy = true;
    const generation = this.generation;
    this.report('loading');
    try {
      let server = await this.deps.api.get(this.uid, this.abort.signal);
      if (!this.active || generation !== this.generation) return;
      server = normalizeUserSettings(server);
      this.acceptBaseline(server);
      this.ready = true;
      // A readable server does not mean pending writes have recovered.
      // Reset only once GET confirms all intent, or PATCH succeeds.
      if (!Object.keys(this.pending).length) this.attempt = 0;
      this.report(Object.keys(this.pending).length ? 'pending' : 'synced');
    } catch (error) { if (this.active && generation === this.generation) this.failure(error); }
    finally {
      if (this.active && generation === this.generation) {
        this.busy = false;
        if (!this.blocked && this.ready && this.hasSendable()) this.queue(0);
      }
    }
  }
  private acceptBaseline(server: UserSettingsV2) {
    this.base = structuredClone(server);
    // A lost successful response is acknowledged by the subsequent GET.
    for (const field of fields) if (read(this.pending, field) !== undefined && equal(read(this.pending, field), read(server, field))) write(this.pending, field, undefined);
    this.deps.hydrate(mergeSettings(this.base, this.pending), false);
    this.persist();
  }
  private hasSendable() { return fields.some(field => read(this.pending, field) !== undefined && (field !== 'graphics' || this.graphicsReady)); }
  async flush() {
    if (!this.active || this.uid === null || this.busy || this.blocked) return;
    if (!this.deps.online()) { this.report('offline'); return; }
    if (!this.ready) { await this.refresh(); return; }
    if (!this.hasSendable()) return;
    this.clearTimer(); this.busy = true;
    const generation = this.generation;
    const sent = structuredClone(this.pending);
    if (!this.graphicsReady) delete sent.graphics;
    const sequences = { ...this.sequences };
    this.report('saving');
    let success = false;
    try {
      let server = await this.deps.api.patch(this.uid, { schemaVersion: 2, expectedRevision: this.base.revision, changes: sent }, this.abort.signal);
      if (!this.active || generation !== this.generation) return;
      server = normalizeUserSettings(server);
      for (const field of fields) if (read(sent, field) !== undefined && sequences[field] === this.sequences[field]) write(this.pending, field, undefined);
      this.acceptBaseline(server);
      this.attempt = 0; this.conflicts = 0; success = true;
      this.report(Object.keys(this.pending).length ? 'pending' : 'synced');
    } catch (error) {
      if (!this.active || generation !== this.generation) return;
      if (error instanceof ApiError && error.code === 'SETTINGS_REVISION_CONFLICT' && error.body.current) {
        try {
          this.acceptBaseline(normalizeUserSettings(error.body.current));
          if (++this.conflicts >= 3) { this.blocked = true; this.report('error', '다른 곳에서 설정이 계속 변경되고 있습니다. 재시도하세요.'); }
          else { success = true; this.report('pending'); }
        } catch (invalid) { this.blocked = true; this.report('error', String(invalid)); }
      } else this.failure(error);
    } finally {
      if (this.active && generation === this.generation) {
        this.busy = false;
        if (success && this.hasSendable()) this.queue(0);
      }
    }
  }
  private failure(error: unknown) {
    if (error instanceof ApiError && (error.status < 500 || error.code === 'SETTINGS_DATA_INVALID')) {
      this.blocked = true; this.report('error', error.message); return;
    }
    this.ready = false;
    this.report('offline', error instanceof Error ? error.message : '설정 서버에 연결할 수 없습니다.');
    const delay = Math.min(30000, 1000 * 2 ** Math.min(this.attempt++, 5)) + Math.floor(this.deps.random() * 250);
    this.queue(delay);
  }
  retry() { this.blocked = false; this.conflicts = 0; this.attempt = 0; void this.refresh(); }
  connectionChanged() {
    if (!this.deps.online()) { this.clearTimer(); this.report('offline'); }
    else if (!this.blocked) void this.refresh();
  }
}
