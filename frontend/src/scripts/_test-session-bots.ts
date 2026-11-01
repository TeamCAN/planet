import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { io } from 'socket.io-client';
import { SessionTestBots, type BotSession } from '../features/network/debug/SessionTestBots';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function fixture(planet: string, maxPlayers = 20) {
  let current: BotSession | null = { roomId: 'test-room', planet };
  let accounts = 0, deleted = 0, transforms = 0, failAuth = false;
  let gate: Promise<void> | undefined;
  const peers: FakeSocket[] = [];
  class FakeSocket extends EventEmitter {
    connected = false;
    joined = false;
    connect() {
      this.connected = true;
      queueMicrotask(() => super.emit('session:list', { sessions: [{ sessionId: 'test-room', planet,
        maxPlayers, members: ['human', ...peers.filter(peer => peer.joined).map((_, index) => `bot-${index}`)] }] }));
    }
    timeout() { return this; }
    override emit(name: string, ...args: unknown[]): boolean {
      if (name === 'session:list') {
        queueMicrotask(() => super.emit('session:list', { sessions: [{ sessionId: 'test-room', planet,
          maxPlayers, members: ['human', ...peers.filter(peer => peer.joined).map((_, index) => `bot-${index}`)] }] }));
      }
      if (name === 'session:join') {
        assert.deepEqual(args[0], { sessionId: 'test-room', planet, invitePassword: undefined });
        this.joined = true; queueMicrotask(() => super.emit('session:joined', { generation: 'generation' }));
      }
      if (name === 'network:activityProbe') {
        (args[1] as (error: null, reply: object) => void)(null, { generation: 'generation', activityLease: 'lease' });
      }
      if (name === 'network:message') {
        const packet = args[0] as { type: string; activityLease: string; data: { scene: string } };
        if (packet.type === 'transform') {
          assert.equal(packet.activityLease, 'lease'); assert.equal(packet.data.scene, planet); transforms++;
        }
      }
      return true;
    }
    disconnect() { this.connected = false; this.joined = false; super.emit('disconnect'); }
  }
  const bots = new SessionTestBots({ apiKey: 'test-key', url: 'http://test.invalid',
    currentSession: () => current,
    planPose: scene => ({ scene, position: { x: 0, y: 502, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }),
    connect: (() => { const socket = new FakeSocket(); peers.push(socket); return socket; }) as unknown as typeof io,
    fetch: (async (url: string | URL | Request) => {
      if (String(url).includes(':delete')) { deleted++; return Response.json({}); }
      if (failAuth) return Response.json({ error: { message: 'TEST_FAILURE' } }, { status: 400 });
      const id = ++accounts;
      await gate;
      return Response.json({ idToken: `token-${id}`, localId: `bot-${id}` });
    }) as typeof fetch,
  });
  return { bots, peers, setSession: (value: BotSession | null) => { current = value; },
    setGate: (value: Promise<void>) => { gate = value; }, failAuth: (value: boolean) => { failAuth = value; },
    counts: () => ({ accounts, deleted, transforms }) };
}

for (const planet of ['PLANET', 'EMBER_PLANET']) {
  const f = fixture(planet);
  try {
    await f.bots.spawn(19);
    assert.equal(f.bots.state.count, 19);
    await f.bots.spawn(19);
    assert.equal(f.bots.state.count, 19, 'full room leaves existing bots connected');
    assert.equal(f.counts().accounts, 19, 'full room creates no additional identity');
    await sleep(80);
    assert.ok(f.counts().transforms >= 19, 'all bots publish activity-leased transforms');
  } finally { await f.bots.stop(); }
  assert.equal(f.counts().deleted, 19); assert.equal(f.bots.state.count, 0);
  assert.ok(f.peers.every(peer => !peer.connected));
}
{
  const f = fixture('PLANET', 8);
  await f.bots.spawn(19);
  assert.equal(f.bots.state.count, 7, 'room capacity respected');
  f.setSession(null); await sleep(100);
  assert.equal(f.bots.state.count, 0); assert.equal(f.counts().deleted, 7, 'leaving the room cleans owned identities');
}
{
  const f = fixture('EMBER_PLANET');
  let release!: () => void;
  f.setGate(new Promise<void>(resolve => { release = resolve; }));
  const joining = f.bots.spawn(19);
  const stopping = f.bots.stop();
  release(); await joining; await stopping;
  assert.deepEqual(f.counts(), { accounts: 1, deleted: 1, transforms: 0 }, 'cancelled signup still deletes the late identity');
  await f.bots.spawn(1); assert.equal(f.bots.state.count, 1, 'can spawn after cancellation'); await f.bots.stop();
}
{
  const f = fixture('PLANET');
  f.failAuth(true); await f.bots.spawn(1); assert.equal(f.bots.state.busy, false);
  f.failAuth(false); await f.bots.spawn(1); assert.equal(f.bots.state.count, 1, 'can retry after authentication failure'); await f.bots.stop();
}
console.log('Session bots: Snow/Ember, 19 real-protocol peers, capacity, leased transforms, cancellation, cleanup and retry passed');
