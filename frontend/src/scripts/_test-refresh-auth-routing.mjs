import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Run the real listener with controlled Firebase notifications and backend results.
const source = readFileSync(new URL('../features/accounts/auth/hooks/useAuthStateListener.ts', import.meta.url), 'utf8');
const user = { uid: 'member', email: 'member@example.com', displayName: 'Member' };
const session = { user, useAdmin: true };

function setup({ dev, scene, firebaseUser, result = session, profileResult = { lastEntryNickname: 'Previous nickname' } }) {
  let listener;
  let cleanup;
  const auth = { currentUser: firebaseUser };
  const sceneState = { currentScene: scene, setCurrentScene(value) { this.currentScene = value; } };
  const phase = {
    phase: 'entry', isGuest: false,
    backToEntry() { this.phase = 'entry'; },
    enterAsUser() { this.phase = 'playing'; this.isGuest = false; },
    restoreGuest(_uid, value) { this.phase = value; this.isGuest = true; },
  };
  const names = { localName: 'Player', setLocalName(value) { this.localName = value; } };
  const state = {
    user: null, isLoading: true,
    setSession(value) { state.user = value.user; state.isLoading = false; },
    clearUser() { state.user = null; state.isLoading = false; },
    setAdminPolicy() {}, setBackendUnreachable() {},
  };
  const store = (value) => Object.assign((select) => select(value), { getState: () => value });
  const context = {
    useEffect: (effect) => { cleanup = effect(); },
    useAuthStore: store(state), useSceneStore: store(sceneState), useGamePhaseStore: store(phase),
    useNameTagStore: store(names), auth,
    onAuthStateChanged: (_auth, callback) => { listener = callback; return () => {}; },
    getSession: async () => { if (!auth.currentUser) return null; if (result instanceof Error) throw result; return result; },
    getProfile: async () => { if (profileResult instanceof Error) throw profileResult; return profileResult; },
    localStorage: { getItem: () => null },
    BackendUnreachableError: class extends Error {},
  };
  const code = ts.transpileModule(source.replace(/^import .*;?\r?\n/gm, '').replaceAll('import.meta.env.DEV', String(dev)).replace('export const useAuthStateListener', 'const useAuthStateListener'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  vm.runInNewContext(`${code}\nuseAuthStateListener();`, context);
  return {
    sceneState, phase, state, names, cleanup,
    async notify(next = firebaseUser) {
      auth.currentUser = next;
      await listener(next);
      await Promise.resolve();
    },
  };
}

for (const dev of [false, true]) {
  for (const scene of ['ENTRY', 'PLANET_SELECT', 'SESSION_SELECT', 'PLANET', 'EMBER_PLANET']) {
    for (const scenario of [
      { name: 'member', firebaseUser: user, result: session, expected: 'PLANET_SELECT' },
      { name: 'signed out', firebaseUser: null, result: null, expected: 'ENTRY' },
      { name: 'rejected session', firebaseUser: user, result: null, expected: 'ENTRY' },
      { name: 'backend error', firebaseUser: user, result: new Error('offline'), expected: 'ENTRY' },
      { name: 'guest', firebaseUser: { uid: 'guest', isAnonymous: true }, result: null, expected: 'ENTRY' },
    ]) {
      const app = setup({ dev, scene, ...scenario });
      await app.notify();
      assert.equal(app.sceneState.currentScene, scenario.expected, `${scenario.name}, ${scene}, dev=${dev}`);
      assert.equal(app.phase.phase, scenario.expected === 'ENTRY' ? 'entry' : 'playing');
      assert.equal(app.state.isLoading, false);
      if (scenario.name === 'guest') assert.equal(app.phase.isGuest, false);
      if (scenario.name === 'member') assert.equal(app.names.localName, 'Previous nickname');
      app.cleanup();
    }
  }
  // Subsequent login still uses Entry's nickname form; guest entry is not reset.
  const login = setup({ dev, scene: 'ENTRY', firebaseUser: null });
  await login.notify();
  await login.notify(user);
  assert.equal(login.sceneState.currentScene, 'ENTRY');
  const guest = setup({ dev, scene: 'ENTRY', firebaseUser: null, result: null });
  await guest.notify();
  guest.sceneState.currentScene = 'PLANET_SELECT';
  await guest.notify({ uid: 'guest', isAnonymous: true });
  assert.equal(guest.sceneState.currentScene, 'PLANET_SELECT');

  const fallback = setup({ dev, scene: 'PLANET', firebaseUser: user, profileResult: new Error('profile offline') });
  await fallback.notify();
  assert.equal(fallback.sceneState.currentScene, 'PLANET_SELECT');
  assert.equal(fallback.names.localName, 'Member');

  let resolveProfile;
  const pendingProfile = new Promise((resolve) => { resolveProfile = resolve; });
  const stale = setup({ dev, scene: 'ENTRY', firebaseUser: user, profileResult: pendingProfile });
  const pending = stale.notify();
  await Promise.resolve();
  await stale.notify(null);
  resolveProfile({ lastEntryNickname: 'Stale nickname' });
  await pending;
  assert.equal(stale.sceneState.currentScene, 'ENTRY');
  assert.equal(stale.state.user, null);
}
console.log('Refresh authentication routing passed (production and development).');
