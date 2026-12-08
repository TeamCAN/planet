import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDefaultSettings } from '@/features/accounts/settings/constants';
import { DEFAULT_MOBILE_LAYOUTS } from '@/features/ui/mobileLayout';
import { validateSettingsChanges, validateUserSettings, mergeSettings, normalizeUserSettings } from '@/features/accounts/settings/validateUserSettings';
import { SettingsSyncController } from '@/features/accounts/settings/services/SettingsSyncController';
import { cacheKey, loadSettingsCache, saveSettingsCache } from '@/features/accounts/settings/storage/settingsCache';
import { ApiError } from '@/global/services/ApiError';
import { createApiRequest } from '@/global/services/createApiRequest';
import { createGraphicsSettingsStore } from '@/features/graphic/settings/useGraphicsSettingsStore';
import { resolveGraphicsSettings } from '@/features/graphic/settings/resolveGraphicsSettings';
import { useSettingsStore } from '@/features/accounts/settings/stores/useSettingsStore';
import { mouseLook } from '@/features/camera/mouseLook';
import type { UpdateSettingsRequest, UserSettingsV2 } from '@/features/accounts/settings/types';
import type { SyncStatus } from '@/features/accounts/settings/stores/useSettingsSyncStore';

const fixture = JSON.parse(readFileSync(new URL('../../../docs/contracts/user-settings-v2.json', import.meta.url), 'utf8'));
assert.deepEqual(createDefaultSettings(), fixture.defaults);
validateUserSettings(fixture.defaults);
for (const changes of fixture.invalidChanges) assert.throws(() => validateSettingsChanges(changes));
for (const request of fixture.validPatches) validateSettingsChanges(request.changes);
const clone = createDefaultSettings(); clone.graphics.values.shadows.mapSizes[0] = 512;
assert.equal(createDefaultSettings().graphics.values.shadows.mapSizes[0], 4096);
clone.hud.rearView.position = 'top-left'; assert.equal(createDefaultSettings().hud.rearView.position, 'top-center');
assert.throws(() => validateSettingsChanges({ hud: { rearView: { horizontalOffset: NaN } } }));
assert.throws(() => validateSettingsChanges({ hud: { rearView: { topMargin: Infinity } } }));
for (const customPosition of [{ x: -1, y: .5 }, { x: .5, y: NaN }, { x: .5 }, []]) {
  assert.throws(() => validateSettingsChanges({ hud: { rearView: { customPosition } } }));
}
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function deferred<T>() {
  let resolve!: (value: T) => void; let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function harness() {
  const storage = new Map<string, string>();
  const adapter = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } };
  let server = createDefaultSettings(), view = createDefaultSettings(), online = true, status: SyncStatus = 'loading', now = 0, timerId = 0;
  let reads = 0;
  const requests: Array<{ uid: string; request: UpdateSettingsRequest }> = [];
  const timers = new Map<number, { at: number; callback: () => void }>();
  let get: ((uid: string) => Promise<UserSettingsV2>) | undefined;
  let patch: ((uid: string, request: UpdateSettingsRequest) => Promise<UserSettingsV2>) | undefined;
  const controller = new SettingsSyncController({
    storage: adapter,
    api: {
      get: async uid => { reads++; return get ? get(uid) : structuredClone(server); },
      patch: async (uid, request) => {
        requests.push({ uid, request: structuredClone(request) });
        if (patch) return patch(uid, request);
        if (request.expectedRevision !== server.revision) throw new ApiError(409, { code: 'SETTINGS_REVISION_CONFLICT', current: structuredClone(server) });
        server = { ...mergeSettings(server, request.changes), revision: server.revision + 1, updatedAt: server.updatedAt + 1 };
        return structuredClone(server);
      },
    },
    hydrate: data => { view = data; },
    status: value => { status = value; },
    online: () => online, random: () => 0,
    schedule: (callback, delay) => { const id = ++timerId; timers.set(id, { at: now + delay, callback }); return id; },
    cancel: id => { timers.delete(id as number); },
  });
  return {
    controller, storage, adapter, requests, timers,
    get view() { return view; }, get server() { return server; }, get status() { return status; }, get reads() { return reads; },
    setServer: (value: UserSettingsV2) => { server = value; },
    setOnline: (value: boolean) => { online = value; },
    setGet: (value: typeof get) => { get = value; }, setPatch: (value: typeof patch) => { patch = value; },
    advance: async (ms: number) => {
      now += ms;
      for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.callback(); }
      await tick();
    },
  };
}

// Pre-rear-view V2 data gains defaults without changing user choices or revision.
{
  const old = structuredClone(createDefaultSettings()) as Partial<UserSettingsV2>;
  old.revision = 7; old.updatedAt = 123; old.audio!.musicVolume = .2;
  delete old.hud;
  const normalized = normalizeUserSettings(old);
  assert.deepEqual(normalized.hud, createDefaultSettings().hud);
  assert.equal(normalized.audio.musicVolume, .2); assert.equal(normalized.revision, 7); assert.equal(normalized.updatedAt, 123);
  assert.equal(Object.hasOwn(old, 'hud'), false, 'normalization must not mutate the source');
  assert.deepEqual(normalizeUserSettings({ ...old, hud: {} }).hud, createDefaultSettings().hud);
  assert.throws(() => normalizeUserSettings({ ...old, hud: null }));
  assert.throws(() => normalizeUserSettings({ ...old, hud: { rearView: { enabled: true } } }));
  assert.throws(() => normalizeUserSettings({ ...old, schemaVersion: 3 }));
  const h = harness();
  h.storage.set(cacheKey('legacy'), JSON.stringify({ cacheVersion: 2, serverSnapshot: old,
    pending: { audio: { masterVolume: .4 }, hud: { rearView: { enabled: false } } } }));
  const cached = loadSettingsCache(h.adapter, 'legacy');
  assert.deepEqual(cached?.serverSnapshot.hud, normalized.hud);
  assert.equal(cached?.pending.audio?.masterVolume, .4);
  assert.equal(cached?.pending.hud?.rearView?.enabled, false);
  h.setGet(async () => old as UserSettingsV2);
  h.controller.start('legacy-api'); await tick();
  assert.deepEqual(h.view.hud, normalized.hud); assert.equal(h.status, 'synced'); h.controller.stop();
}
// Partial rear-view changes preserve other preferences and cache per account/guest.
{
  const h = harness(); h.controller.start('mirror'); await tick();
  h.controller.change({ hud: { rearView: { enabled: false, position: 'top-right', horizontalOffset: -.2, topMargin: .25, customPosition: { x: .7, y: .6 } } } });
  await h.advance(500);
  assert.deepEqual(h.server.hud.rearView, { ...createDefaultSettings().hud.rearView,
    enabled: false, position: 'top-right', horizontalOffset: -.2, topMargin: .25, customPosition: { x: .7, y: .6 } });
  h.controller.change({ hud: { rearView: { customPosition: null } } }); await h.advance(500);
  assert.equal(h.server.hud.rearView.customPosition, null);
  assert.deepEqual(h.server.audio, createDefaultSettings().audio);
  h.controller.stop(); h.controller.start(null);
  h.controller.change({ hud: { rearView: { size: 'small' } } }); h.controller.stop(); h.controller.start(null);
  assert.equal(h.view.hud.rearView.size, 'small');
  h.controller.start('mirror'); assert.equal(h.view.hud.rearView.enabled, false); assert.equal(h.view.hud.rearView.size, 'medium'); await tick();
  h.setServer(createDefaultSettings()); h.controller.start('another'); await tick();
  assert.deepEqual(h.view.hud, createDefaultSettings().hud); h.controller.stop();
}
// Rear-view edits made offline survive restart and sync once that account reconnects.
{
  const h = harness(); h.setOnline(false); h.controller.start('offline-mirror');
  h.controller.change({ hud: { rearView: { position: 'top-left', size: 'large' } } }); h.controller.stop();
  h.controller.start('other'); assert.deepEqual(h.view.hud, createDefaultSettings().hud);
  h.controller.start('offline-mirror'); assert.equal(h.view.hud.rearView.position, 'top-left');
  assert.equal(h.requests.length, 0);
  h.setOnline(true); h.controller.connectionChanged(); await tick(); await h.advance(0);
  assert.deepEqual(h.server.hud.rearView, { ...createDefaultSettings().hud.rearView, position: 'top-left', size: 'large' });
  assert.equal(h.status, 'synced'); assert.equal(h.requests.length, 1); h.controller.stop();
}
// Simultaneous edits to separate rear-view fields merge rather than replace the entire mirror.
{
  const h = harness(); h.controller.start('mirror'); await tick();
  const remote = mergeSettings(h.server, { hud: { rearView: { position: 'top-left', size: 'large' } } });
  remote.revision = 1; h.setServer(remote);
  h.controller.change({ hud: { rearView: { enabled: false } } }); await h.advance(500); await h.advance(0);
  assert.deepEqual(h.server.hud.rearView, { ...remote.hud.rearView, enabled: false });
  assert.equal(h.requests.length, 2); h.controller.stop();
}
// Acknowledging a rear-view PATCH cannot erase edits made during that request.
{
  const h = harness(); h.controller.start('mirror'); await tick();
  const response = deferred<UserSettingsV2>(); h.setPatch(() => response.promise);
  h.controller.change({ hud: { rearView: { size: 'small' } } }); await h.advance(500);
  h.controller.change({ hud: { rearView: { size: 'large', topMargin: .1 } } });
  const first = mergeSettings(createDefaultSettings(), { hud: { rearView: { size: 'small' } } }); first.revision = 1;
  h.setServer(first); h.setPatch(undefined); response.resolve(first); await tick();
  assert.equal(h.view.hud.rearView.size, 'large'); assert.equal(h.view.hud.rearView.topMargin, .1);
  await h.advance(0); assert.equal(h.server.hud.rearView.size, 'large'); assert.equal(h.server.hud.rearView.topMargin, .1);
  h.controller.stop();
}
// Hydration and repeated values do not create writes; a partial HUD edit is immediately available.
{
  const store = useSettingsStore.getState;
  store().hydrate(createDefaultSettings());
  const revision = store().userRevision;
  store().updateSettings({ hud: { rearView: { enabled: true } } }); assert.equal(store().userRevision, revision);
  store().updateSettings({ hud: { rearView: { enabled: false } } });
  assert.equal(store().userRevision, revision + 1);
  assert.deepEqual(store().lastChange, { hud: { rearView: { enabled: false } } });
  assert.deepEqual(store().settings.hud.rearView, { ...createDefaultSettings().hud.rearView, enabled: false });
  store().hydrate(createDefaultSettings()); assert.equal(store().userRevision, revision + 1);
}

// Hydration never writes, user changes debounce, and partial patches preserve other fields.
{
  const h = harness(); h.controller.start('a'); await tick();
  assert.equal(h.reads, 1); assert.equal(h.requests.length, 0);
  h.controller.change({ audio: { masterVolume: .2 } });
  await h.advance(499); assert.equal(h.requests.length, 0);
  h.controller.change({ audio: { masterVolume: .4 } });
  await h.advance(499); assert.equal(h.requests.length, 0);
  await h.advance(1); assert.equal(h.requests.length, 1);
  assert.equal(h.server.audio.masterVolume, .4); assert.equal(h.server.audio.musicVolume, .5);
  assert.equal(h.status, 'synced'); h.controller.stop(); assert.equal(h.timers.size, 0);
}
// A mobile layout change is sent as one settings field and persisted by the server.
{
  const h = harness(); h.controller.start('mobile'); await tick();
  const layout = structuredClone(createDefaultSettings().controls.mobileLayout);
  layout.snow.jump = { x: .62, y: .42 };
  h.controller.change({ controls: { mobileLayout: layout } });
  await h.advance(500);
  assert.deepEqual(h.requests[0].request.changes.controls?.mobileLayout, layout);
  assert.deepEqual(h.server.controls.mobileLayout, layout);
  h.controller.stop();
}

const legacyEmberLayout = {
  stick: { x: .16, y: .79 }, jump: { x: .61, y: .43 }, boost: { x: .72, y: .71 }, prone: { x: .86, y: .71 },
  switch: { x: .72, y: .58 }, reload: { x: .58, y: .71 }, aim: { x: .72, y: .84 }, fire: { x: .86, y: .84 },
};

// Cached layouts from the earlier shared-button format keep their Snow positions; Ember gets the new default.
{
  const h = harness();
  const old = createDefaultSettings();
  (old.controls as unknown as { mobileLayout: unknown }).mobileLayout = structuredClone(legacyEmberLayout);
  h.storage.set(cacheKey('mobile'), JSON.stringify({ cacheVersion: 2, serverSnapshot: old, pending: {} }));
  const restored = loadSettingsCache(h.adapter, 'mobile');
  assert.deepEqual(restored?.serverSnapshot.controls.mobileLayout.snow.jump, legacyEmberLayout.jump);
  assert.deepEqual(restored?.serverSnapshot.controls.mobileLayout.ember, DEFAULT_MOBILE_LAYOUTS.ember);
}

// Split layouts with the pre-battle-royale Ember buttons reset only Ember.
{
  const h = harness();
  const old = createDefaultSettings();
  old.controls.mobileLayout.snow.jump = { x: .62, y: .44 };
  (old.controls.mobileLayout as unknown as { ember: unknown }).ember = structuredClone(legacyEmberLayout);
  h.storage.set(cacheKey('mobile'), JSON.stringify({ cacheVersion: 2, serverSnapshot: old, pending: {} }));
  const restored = loadSettingsCache(h.adapter, 'mobile');
  assert.deepEqual(restored?.serverSnapshot.controls.mobileLayout.snow.jump, { x: .62, y: .44 });
  assert.deepEqual(restored?.serverSnapshot.controls.mobileLayout.ember, DEFAULT_MOBILE_LAYOUTS.ember);
}

// In-flight acknowledgement cannot erase a later edit.
{
  const h = harness(); h.controller.start('a'); await tick();
  const response = deferred<UserSettingsV2>(); h.setPatch(() => response.promise);
  h.controller.change({ audio: { masterVolume: .2 } }); await h.advance(500);
  h.controller.change({ audio: { masterVolume: .8 } }); await h.advance(500);
  assert.equal(h.requests.length, 1);
  const first = mergeSettings(createDefaultSettings(), { audio: { masterVolume: .2 } }); first.revision = 1;
  h.setServer(first); h.setPatch(undefined); response.resolve(first); await tick();
  assert.equal(h.view.audio.masterVolume, .8);
  await h.advance(0); assert.equal(h.requests.length, 2);
  assert.equal(h.server.audio.masterVolume, .8); h.controller.stop();
}
// A GET arriving after user input merges rather than overwrites.
{
  const h = harness(); const read = deferred<UserSettingsV2>(); h.setGet(() => read.promise);
  h.controller.start('a'); h.controller.change({ controls: { invertY: true } });
  read.resolve(createDefaultSettings()); await tick();
  assert.equal(h.view.controls.invertY, true);
  await h.advance(0); assert.equal(h.server.controls.invertY, true); h.controller.stop();
}
// Old account responses cannot affect the new account.
{
  const h = harness(); const old = deferred<UserSettingsV2>();
  h.setGet(uid => uid === 'a' ? old.promise : Promise.resolve(createDefaultSettings()));
  h.controller.start('a'); h.controller.change({ audio: { masterVolume: .9 } });
  h.controller.start('b'); await tick();
  old.resolve(mergeSettings(createDefaultSettings(), { audio: { masterVolume: .7 } })); await tick();
  assert.equal(h.view.audio.masterVolume, 0);
  await h.advance(500); assert.equal(h.requests.length, 0);
  assert.equal(loadSettingsCache(h.adapter, 'a')?.pending.audio?.masterVolume, .9);
  assert.notEqual(cacheKey('guest'), cacheKey(null));
  h.controller.stop();
}
// Guest applied values survive a restart without contacting the account API.
{
  const h = harness();
  const graphics = createDefaultSettings().graphics;
  graphics.values.particles.density = .4;
  h.controller.start(null);
  h.controller.change({ graphics, audio: { masterVolume: .7 }, controls: { invertY: true } }, true);
  h.controller.stop();
  h.controller.start(null);
  assert.deepEqual(h.view.graphics, graphics);
  assert.equal(h.view.audio.masterVolume, .7);
  assert.equal(h.view.controls.invertY, true);
  await h.advance(1000);
  assert.equal(h.reads, 0);
  assert.equal(h.requests.length, 0);
  h.controller.stop();
}
// Offline queue survives restart, remains scoped to UID, and reconnects via GET first.
{
  const h = harness(); h.setOnline(false); h.controller.start('a');
  h.controller.change({ audio: { musicVolume: .1 } }); h.controller.stop();
  h.controller.start('b'); assert.equal(h.view.audio.musicVolume, .5);
  h.controller.start('a'); assert.equal(h.view.audio.musicVolume, .1);
  h.setOnline(true); h.controller.connectionChanged(); await tick(); await h.advance(0);
  assert.equal(h.server.audio.musicVolume, .1); assert.equal(h.requests.length, 1); h.controller.stop();
}
// Revision conflict preserves remote clean fields and local dirty fields.
{
  const h = harness(); h.controller.start('a'); await tick();
  const remote = mergeSettings(h.server, { audio: { musicVolume: .3 } }); remote.revision = 1; h.setServer(remote);
  h.controller.change({ audio: { masterVolume: .9 } }); await h.advance(500); await h.advance(0);
  assert.equal(h.server.audio.musicVolume, .3); assert.equal(h.server.audio.masterVolume, .9);
  assert.equal(h.requests.length, 2); h.controller.stop();
}
// Three conflicts stop automatic retries; fatal HTTP errors stop immediately.
{
  const h = harness(); h.controller.start('a'); await tick();
  h.setPatch(async () => { throw new ApiError(409, { code: 'SETTINGS_REVISION_CONFLICT', current: createDefaultSettings() }); });
  h.controller.change({ controls: { invertY: true } }); await h.advance(500); await h.advance(0); await h.advance(0);
  assert.equal(h.requests.length, 3); assert.equal(h.status, 'error'); assert.equal(h.timers.size, 0); h.controller.stop();
  for (const status of [400, 401, 404]) {
    const f = harness(); f.controller.start('a'); await tick();
    f.setPatch(async () => { throw new ApiError(status, { code: 'FAILED' }); });
    f.controller.change({ audio: { masterVolume: .3 } }); await f.advance(500);
    assert.equal(f.status, 'error'); assert.equal(f.timers.size, 0); f.controller.stop();
  }
}
// An ambiguous successful PATCH is resolved by GET, without duplicate PATCH.
{
  const h = harness(); h.controller.start('a'); await tick();
  h.setPatch(async (_uid, request) => {
    const committed = mergeSettings(h.server, request.changes); committed.revision = 1; h.setServer(committed);
    throw new Error('response lost');
  });
  h.controller.change({ audio: { masterVolume: .6 } }); await h.advance(500);
  assert.equal(h.status, 'offline'); await h.advance(999); assert.equal(h.reads, 1);
  await h.advance(1); assert.equal(h.reads, 2); assert.equal(h.status, 'synced'); assert.equal(h.requests.length, 1);
  h.controller.stop();
}
// Successful reconciliation GETs must not reset repeated write-failure backoff.
{
  const h = harness(); h.controller.start('a'); await tick();
  h.setPatch(async () => { throw new ApiError(503, { code: 'SETTINGS_STORE_UNAVAILABLE' }); });
  h.controller.change({ audio: { masterVolume: .6 } }); await h.advance(500);
  for (const delay of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
    const reads = h.reads, writes = h.requests.length;
    await h.advance(delay - 1);
    assert.equal(h.reads, reads); assert.equal(h.requests.length, writes);
    await h.advance(1); assert.equal(h.reads, reads + 1);
    await h.advance(0); assert.equal(h.requests.length, writes + 1);
  }
  h.setPatch(undefined);
  await h.advance(30000); await h.advance(0);
  assert.equal(h.status, 'synced'); assert.equal(h.server.audio.masterVolume, .6);
  h.setPatch(async () => { throw new Error('network unavailable'); });
  h.controller.change({ audio: { masterVolume: .7 } }); await h.advance(500);
  const reads = h.reads;
  await h.advance(999); assert.equal(h.reads, reads);
  await h.advance(1); assert.equal(h.reads, reads + 1);
  h.controller.stop();
}
// Cached graphics must successfully apply on this device before being sent.
{
  const h = harness(); const g = createDefaultSettings().graphics; g.values.resolution.renderScale = .75;
  saveSettingsCache(h.adapter, 'a', { cacheVersion: 2, serverSnapshot: createDefaultSettings(), pending: { graphics: g } });
  h.controller.start('a'); await tick(); await h.advance(500); assert.equal(h.requests.length, 0);
  h.controller.graphicsFailed(); await h.advance(500); assert.equal(h.requests.length, 0);
  h.controller.graphicsApplied({ values: structuredClone(g.values), preset: g.preset });
  await h.advance(0); assert.equal(h.requests.length, 1); h.controller.stop();
}
// Corrupted caches and unavailable storage are safe.
{
  const h = harness(); h.storage.set(cacheKey('a'), '{bad'); assert.equal(loadSettingsCache(h.adapter, 'a'), null);
  const badStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
  assert.equal(loadSettingsCache(badStorage, 'a'), null);
  assert.equal(saveSettingsCache(badStorage, 'a', { cacheVersion: 2, serverSnapshot: createDefaultSettings(), pending: {} }), false);
  h.controller.start('a'); await tick(); h.controller.change({ audio: { masterVolume: .2 } }); h.controller.stop();
  assert.equal(h.timers.size, 0);
  h.controller.start('a'); await tick(); await h.advance(0); assert.equal(h.requests.length, 1);
  h.controller.deleteCache('a'); assert.equal(h.storage.has(cacheKey('a')), false);
}
// Real graphics state machine: draft-only edits, Apply success, hydrate, recovery and reset.
{
  const store = createGraphicsSettingsStore();
  const state = store.getState;
  const environment = { backend: 'webgpu' as const, deviceDpr: 1, maxTextureSize: 8192, width: 800, height: 600, postprocessingDisabled: false, scope: 'game' as const };
  const report = (id: string) => state().reportRuntime(id, state().revision, resolveGraphicsSettings(state().requested, environment));
  state().applyDraft(); assert.equal(state().status, 'preparing'); assert.equal(state().userAppliedRevision, -1);
  const unregister = state().registerRuntime('game'); state().registerRuntime('menu');
  report('game'); assert.equal(state().status, 'preparing'); report('menu');
  assert.equal(state().status, 'applied'); assert.equal(state().userAppliedRevision, state().revision);
  const appliedRevision = state().userAppliedRevision;
  state().editDraft({ particles: { density: .4 } }); assert.equal(state().userAppliedRevision, appliedRevision);
  const prefs = createDefaultSettings().graphics; prefs.values.water.depthScale = .5;
  state().hydratePreferences(prefs); assert.equal(state().draft.particles.density, .4);
  report('game'); report('menu'); assert.equal(state().userAppliedRevision, appliedRevision);
  state().applyDraft(); state().failApply(state().revision, new Error('GPU failure'));
  report('game'); report('menu'); assert.equal(state().status, 'error'); assert.equal(state().userAppliedRevision, appliedRevision);
  const oldRevision = state().revision; state().hydratePreferences(createDefaultSettings().graphics, true);
  assert.equal(state().previousApplied, null); assert.equal(state().draftDirty, false);
  state().reportRuntime('game', oldRevision, resolveGraphicsSettings(state().requested, environment));
  assert.equal(state().status, 'preparing');
  unregister();
}
// Audio hydration is not a user edit; controls affect only mouse input.
{
  const store = useSettingsStore.getState; const before = store().userRevision;
  store().hydrate(createDefaultSettings()); assert.equal(store().userRevision, before);
  store().updateSettings({ audio: { musicVolume: .3 } }); assert.equal(store().userRevision, before + 1);
  assert.equal(store().settings.audio.sfxVolume, 1);
  assert.deepEqual(mouseLook(10, 20, { mouseSensitivity: .002, invertY: false }), { yaw: -.02, pitch: -.04 });
  assert.deepEqual(mouseLook(10, 20, { mouseSensitivity: .004, invertY: true }), { yaw: -.04, pitch: .08 });
}
// Transport refreshes a 401 once and rechecks UID after asynchronous token acquisition.
{
  const refreshes: boolean[] = [];
  let calls = 0;
  const user = { uid: 'a', getIdToken: async (force = false) => { refreshes.push(force); return 'token'; } };
  const request = createApiRequest({ currentUser: () => user, baseUrl: '', fetch: async (_url, init) => {
    assert.equal(init?.credentials, 'include');
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer token');
    return ++calls === 1 ? new Response('{}', { status: 401 }) : new Response(JSON.stringify(createDefaultSettings()));
  } });
  await request('a', '/api/users/me/settings');
  assert.deepEqual(refreshes, [false, true]); assert.equal(calls, 2);
  const token = deferred<string>(); let currentUid = 'a'; let sent = false;
  const changing = createApiRequest({ currentUser: () => ({ uid: currentUid, getIdToken: () => token.promise }), baseUrl: '',
    fetch: async () => { sent = true; return new Response('{}'); } });
  const pending = changing('a', '/api/users/me/settings'); currentUid = 'b'; token.resolve('old-token');
  await assert.rejects(pending, { name: 'AbortError' }); assert.equal(sent, false);
  let failures = 0;
  const denied = createApiRequest({ currentUser: () => user, baseUrl: '', fetch: async () => { failures++; return new Response('{}', { status: 401 }); } });
  await assert.rejects(denied('a', '/api/users/me/settings'), ApiError); assert.equal(failures, 2);
  const signal = AbortSignal.abort();
  await assert.rejects(request('a', '/api/users/me/settings', { signal }), { name: 'AbortError' });
}
console.log('User settings contract, sync, cache, graphics, controls and auth transport tests passed.');

// The previous Ember layout retains custom positions when skill buttons are added.
{
  const settings = createDefaultSettings();
  const ember = settings.controls.mobileLayout.ember as unknown as Record<string, unknown>;
  ember.fire = { x: .81, y: .73 };
  delete ember.blink; delete ember.shield;
  const migrated = normalizeUserSettings(settings);
  assert.deepEqual(migrated.controls.mobileLayout.ember.fire, { x: .81, y: .73 });
  assert.ok(migrated.controls.mobileLayout.ember.blink);
  assert.ok(migrated.controls.mobileLayout.ember.shield);
}
