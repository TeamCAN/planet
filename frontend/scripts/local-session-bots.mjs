// Real authenticated Socket.IO peers; no browser, terrain physics or combat simulation.
// npm run test:session-bots -- --inspect
// npm run test:session-bots -- --session <id> [--minutes 30] [--password ...]
// Default: stationary around the first human pose. --wander moves around that fixed area; --follow follows the human.
// --spread --shoot: distribute rifle-firing bots across the TPS planet, with reloads and normal respawns.
// npm run test:session-bots -- --wait-room   (waits for one public 20-seat room with one human)
// npm run test:session-bots -- --stop
import { io } from 'socket.io-client';
import { loadEnv } from 'vite';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { Vector3, Quaternion, BufferGeometry, BufferAttribute, Mesh, MeshBasicMaterial, DoubleSide, Raycaster } from 'three';
import { gunzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
const cache = resolve(root, 'node_modules/.cache/planet-session-bots');
const stopPath = resolve(cache, 'stop');
const statusPath = resolve(cache, 'status.json');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  if (!args[index + 1] || args[index + 1].startsWith('--')) throw new Error(`Missing value for ${name}`);
  return args[index + 1];
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
await mkdir(cache, { recursive: true });
if (args.includes('--stop')) {
  await writeFile(stopPath, 'stop');
  console.log('Stop requested; peers leave and temporary guest accounts are deleted.');
  process.exit(0);
}
const inspect = args.includes('--inspect');
const waitRoom = args.includes('--wait-room');
const sessionId = option('--session', '');
const planetFilter = option('--planet', '');
if (planetFilter && !['PLANET', 'EMBER_PLANET'].includes(planetFilter)) throw new Error('--planet must be PLANET or EMBER_PLANET.');
const follow = args.includes('--follow');
const wander = args.includes('--wander') || follow;
const randomSpread = args.includes('--random-spread');
const spread = args.includes('--spread') || randomSpread;
const shooting = args.includes('--shoot');
if (spread && wander) throw new Error('--spread cannot be combined with --follow or --wander.');
if (!inspect && !waitRoom && !sessionId) throw new Error('Use --inspect, --wait-room or --session <id>.');
const url = new URL(option('--url', 'http://127.0.0.1:9092'));
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Only a local server is supported.');
const minutes = Number(option('--minutes', '30'));
if (!Number.isFinite(minutes) || minutes < 0.1 || minutes > 120) throw new Error('--minutes must be 0.1..120.');
const env = loadEnv('development', root, 'VITE_');
const apiKey = env.VITE_FIREBASE_API_KEY;
if (!apiKey) throw new Error('VITE_FIREBASE_API_KEY is missing.');
const bots = [];
let stopping = false;
let target;
let timer;
let connected = 0;
let transformsSent = 0;
let worldsReceived = 0;
let observedPeers = new Set();
let startedAt;
let anchorSnapshot = null;
let spreadPositions = [];
let shotsSent = 0, shotsAccepted = 0;
let enemies = [];
const vectorPayload = v => ({ x: v.x, y: v.y, z: v.z });
async function globalPositions(planet) {
  // Use exported terrain triangles so global peers are not buried inside mountains.
  const filename = planet === 'EMBER_PLANET' ? 'ember-combat-terrain.bin.gz' : 'combat-terrain.bin.gz';
  const bytes = gunzipSync(await readFile(resolve(root, '../backend/src/main/resources', filename)));
  const vertices = new Float32Array(bytes.length / 4);
  let offset = 4, written = 0;
  const tiles = bytes.readInt32BE(0);
  for (let tile = 0; tile < tiles; tile++) {
    const triangles = bytes.readInt32BE(offset); offset += 4;
    for (let value = 0; value < triangles * 9; value++, offset += 4) vertices[written++] = bytes.readFloatBE(offset);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(vertices.subarray(0, written), 3));
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const mesh = new Mesh(geometry, material); mesh.updateMatrixWorld();
  const ray = new Raycaster(); ray.far = 2000;
  // Randomize the global layout while retaining even spacing for culling tests.
  const distributionRotation = randomSpread ? new Quaternion().random() : new Quaternion();
  try {
    return Array.from({ length: 19 }, (_, index) => {
      // Fibonacci sphere: covers all longitudes and both hemispheres with similar spacing.
      const y = 1 - 2 * (index + 0.5) / 19;
      const angle = index * Math.PI * (3 - Math.sqrt(5));
      const radial = Math.sqrt(1 - y * y);
      const direction = new Vector3(Math.cos(angle) * radial, y, Math.sin(angle) * radial).applyQuaternion(distributionRotation);
      ray.set(direction.clone().multiplyScalar(1000), direction.clone().negate());
      const hit = ray.intersectObject(mesh, false)[0];
      if (!hit) throw new Error(`No terrain surface for global bot ${index + 1}.`);
      // Snow lake/ice surfaces sit near radius 500 even where the terrain floor is lower.
      return direction.multiplyScalar(Math.max(hit.point.length(), planet === 'PLANET' ? 500 : 0) + 1);
    });
  } finally { geometry.dispose(); material.dispose(); }
}
const errors = [];
const recordError = message => { errors.push(String(message)); if (errors.length > 20) errors.shift(); };
async function identity(action, body) {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`Firebase ${action}: ${data.error?.message ?? response.status}`);
  return data;
}
function event(socket, name, emit, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(deadline); socket.off(name, ok); socket.off('session:error', fail); socket.off('connect_error', connectionFailed); socket.off('disconnect', disconnected); };
    const ok = payload => { cleanup(); resolve(payload); };
    const fail = payload => { cleanup(); reject(new Error(`${payload.code}: ${payload.message}`)); };
    const connectionFailed = () => { cleanup(); reject(new Error('Local Socket.IO connection failed')); };
    const disconnected = () => { cleanup(); reject(new Error(`Disconnected while waiting for ${name}`)); };
    const deadline = setTimeout(() => { cleanup(); reject(new Error(`Timed out waiting for ${name}`)); }, timeout);
    socket.on(name, ok); socket.on('session:error', fail); socket.on('connect_error', connectionFailed); socket.on('disconnect', disconnected);
    emit();
  });
}
async function newBot() {
  const account = await identity('signUp', { returnSecureToken: true });
  const bot = { account, socket: null, generation: '', lease: '', leaseAt: 0, probePending: false,
    shotSequence: 0, shotsAccepted: 0, magazine: 24, nextShotAt: Date.now(), dead: false, healthRevision: -1, nextRespawnAt: 0, respawns: 0 };
  bots.push(bot); // Register before connecting so every partial failure is cleaned up.
  bot.socket = io(url.origin, {
    autoConnect: false, transports: ['websocket'], reconnection: false,
    query: { token: account.idToken, freshSession: 'true', snowProtocolVersion: '2', activityProtocolVersion: '2' },
  });
  bot.socket.on('session:error', payload => recordError(`${payload.code}: ${payload.message}`));
  bot.socket.on('disconnect', () => { if (bot.generation) connected--; });
  const sessions = await event(bot.socket, 'session:list', () => bot.socket.connect());
  return { bot, sessions: sessions.sessions };
}
async function status(phase) {
  await writeFile(statusPath, JSON.stringify({ phase, pid: process.pid, updatedAt: new Date().toISOString(),
    sessionId: target?.sessionId, planet: target?.planet, maxPlayers: target?.maxPlayers,
    connectedBots: connected, transformsSent, worldsReceived, observedPeers: observedPeers.size,
    elapsedSeconds: startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0, errors,
    mode: spread ? 'global' : follow ? 'follow' : wander ? 'fixed-area' : 'stationary', randomizedDistribution: randomSpread, anchor: anchorSnapshot,
    positions: spreadPositions.map(p => ({ x: p.x, y: p.y, z: p.z })),
    shooting, shotsSent, shotsAccepted,
    shooters: shooting ? bots.map((bot, index) => ({ name: `LoadBot${String(index + 1).padStart(2, '0')}`,
      shotsSent: bot.shotSequence, shotsAccepted: bot.shotsAccepted, dead: bot.dead, respawns: bot.respawns })) : undefined,
  }, null, 2));
}
async function cleanup() {
  stopping = true;
  clearInterval(timer);
  for (const { socket } of bots) {
    if (socket?.connected) socket.emit('session:leave', {});
  }
  await sleep(500);
  for (const { socket } of bots) socket?.disconnect();
  // Delete only the anonymous identities created by this run, using their own tokens.
  for (const { account } of bots) {
    try { await identity('delete', { idToken: account.idToken }); }
    catch { recordError(`Temporary guest cleanup failed for ${account.localId}`); }
  }
  connected = 0;
  await status('stopped');
}
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });
const stopped = async () => { try { await readFile(stopPath); return true; } catch { return stopping; } };

try {
  await unlink(stopPath).catch(() => {});
  // Check local availability before creating any Firebase guests.
  await fetch(url.origin, { signal: AbortSignal.timeout(5000) });
  let { bot: first, sessions } = await newBot();
  if (inspect) {
    console.log(JSON.stringify(sessions.map(s => ({ sessionId: s.sessionId, name: s.sessionName,
      members: s.members.length, maxPlayers: s.maxPlayers, planet: s.planet, inviteOnly: s.inviteOnly })), null, 2));
  } else {
    const waitDeadline = Date.now() + 10 * 60 * 1000;
    while (!target && !await stopped()) {
      const candidates = sessions.filter(s => (sessionId ? s.sessionId === sessionId
        : !s.inviteOnly && s.maxPlayers >= 20 && s.members.length === 1) && (!planetFilter || s.planet === planetFilter));
      if (candidates.length > 1) throw new Error('Multiple eligible rooms; choose one with --session <id>.');
      target = candidates[0];
      if (target) break;
      if (!waitRoom || Date.now() >= waitDeadline) throw new Error('Target room not found; create a public 20-seat room or specify --session.');
      await status('waiting-for-20-seat-room');
      await sleep(2000);
      sessions = (await event(first.socket, 'session:list', () => first.socket.emit('session:list', {}))).sessions;
    }
    if (!target) throw new Error('Stopped before joining.');
    if (shooting && target.planet !== 'EMBER_PLANET') throw new Error('--shoot requires a TPS/EMBER_PLANET session.');
    if (target.maxPlayers - target.members.length < 19) throw new Error(`Room has only ${target.maxPlayers - target.members.length} free seats; 19 are required.`);
    console.log(`Joining ${target.sessionId} (${target.planet}, ${target.members.length}/${target.maxPlayers}) with 19 bots.`);
    if (spread) {
      spreadPositions = await globalPositions(target.planet);
      console.log('Prepared 19 terrain-height positions distributed across the entire spherical map.');
    }
    if (shooting) {
      // Observe one socket to count each server-approved broadcast exactly once.
      first.socket.on('network:message', packet => {
        if (packet.type !== 'weaponFire') return;
        const shooter = bots.find(bot => bot.account.localId === packet.senderId);
        if (shooter) { shotsAccepted++; shooter.shotsAccepted++; }
      });
      first.socket.on('enemy:state', packet => { enemies = packet.enemies ?? []; });
      first.socket.on('enemy:death', packet => { enemies = enemies.filter(enemy => enemy.id !== packet.id); });
    }
    let anchor = new Vector3(0, 500, 0);
    const humanIds = new Set(target.members);
    const up = new Vector3(0, 1, 0);
    const updateAnchor = packet => {
      const transforms = packet.transforms ?? {};
      for (const id of Object.keys(transforms)) observedPeers.add(id);
      if (!follow && anchorSnapshot) return;
      const human = [...humanIds].map(id => transforms[id]).find(t => t?.scene === target.planet && t.position);
      if (human) {
        const next = new Vector3(human.position.x, human.position.y, human.position.z);
        if (next.length() > 100) {
          anchor.copy(next);
          anchorSnapshot = { x: next.x, y: next.y, z: next.z };
        }
      }
    };
    const probe = bot => {
      if (!bot.generation || bot.probePending || !bot.socket.connected) return;
      bot.probePending = true;
      const sentAt = Date.now();
      bot.socket.timeout(2000).emit('network:activityProbe', { generation: bot.generation }, (error, reply) => {
        bot.probePending = false;
        if (!error && reply?.generation === bot.generation) { bot.lease = reply.activityLease; bot.leaseAt = sentAt; }
      });
    };
    startedAt = Date.now();
    timer = setInterval(() => {
      const now = Date.now();
      // Wait for a real human pose instead of placing bots at an unrelated fallback pole.
      if (!spread && !anchorSnapshot) {
        bots.forEach(probe);
        return;
      }
      const normal = anchor.clone().normalize();
      const tangent = new Vector3().crossVectors(normal, Math.abs(normal.y) < 0.9 ? up : new Vector3(1, 0, 0)).normalize();
      const bitangent = new Vector3().crossVectors(normal, tangent).normalize();
      bots.forEach((bot, index) => {
        if (!bot.generation || !bot.socket.connected) return;
        if (now - bot.leaseAt >= 250) probe(bot);
        if (!bot.lease || now - bot.leaseAt >= 2000) return;
        const angle = index / 19 * Math.PI * 2 + (wander ? (now - startedAt) / 12000 : 0);
        const radius = 10 + (index % 3) * 4;
        const pos = spread ? spreadPositions[index] : anchor.clone().addScaledVector(tangent, Math.cos(angle) * radius).addScaledVector(bitangent, Math.sin(angle) * radius).normalize().multiplyScalar(anchor.length());
        const rotation = new Quaternion().setFromUnitVectors(up, pos.clone().normalize());
        bot.socket.emit('network:message', { type: 'transform', senderId: bot.account.localId,
          generation: bot.generation, activityLease: bot.lease,
          data: { scene: target.planet, position: { x: pos.x, y: pos.y, z: pos.z },
            rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w }, isProne: false, bodyScale: 1 },
        });
        transformsSent++;
        if (!shooting) return;
        if (bot.dead) {
          if (now >= bot.nextRespawnAt) {
            bot.socket.emit('network:message', { type: 'playerRespawnRequest', generation: bot.generation,
              activityLease: bot.lease, data: {} });
            bot.nextRespawnAt = now + 1200;
          }
          return;
        }
        if (now < bot.nextShotAt) return;
        const normal = pos.clone().normalize();
        const origin = pos.clone().addScaledVector(normal, 0.5);
        let targetEnemy = null, targetDistance = 150;
        for (const enemy of enemies) {
          if (enemy.hp <= 0 || !enemy.position) continue;
          const distance = origin.distanceTo(new Vector3(enemy.position.x, enemy.position.y, enemy.position.z));
          if (distance < targetDistance) { targetEnemy = enemy; targetDistance = distance; }
        }
        const direction = targetEnemy
          ? new Vector3(targetEnemy.position.x, targetEnemy.position.y, targetEnemy.position.z).sub(origin).normalize()
          : new Vector3(0, 0, 1).applyQuaternion(rotation).normalize();
        const muzzle = origin.clone().addScaledVector(direction, 0.8);
        const tracerTarget = targetEnemy
          ? new Vector3(targetEnemy.position.x, targetEnemy.position.y, targetEnemy.position.z)
          : muzzle.clone().addScaledVector(direction, 90);
        const data = { shotId: String(++bot.shotSequence), weaponId: 'RIFLE', origin: vectorPayload(origin),
          muzzleOrigin: vectorPayload(muzzle), direction: vectorPayload(direction), tracerTarget: vectorPayload(tracerTarget), firedAt: now };
        bot.socket.emit('network:message', { type: 'weaponFire', generation: bot.generation, activityLease: bot.lease, data });
        shotsSent++;
        if (targetEnemy) bot.socket.emit('network:message', { type: 'weaponHitscanCandidate', generation: bot.generation,
          activityLease: bot.lease, data: { shotId: data.shotId, weaponId: 'RIFLE', targetKind: 'enemy', targetId: targetEnemy.id,
            hitDirection: data.direction } });
        bot.magazine--;
        // Normal rifle: 9 rounds/sec, 24-round magazine, 1450 ms reload. Never catch up stalled shots in a burst.
        if (bot.magazine === 0) { bot.magazine = 24; bot.nextShotAt = now + 1450; }
        else bot.nextShotAt = Math.max(bot.nextShotAt + 1000 / 9, now);
      });
    }, 50);
    for (let index = 0; index < 19 && !await stopped(); index++) {
      const bot = index === 0 ? first : (await newBot()).bot;
      if (shooting) bot.socket.on('player:damage', packet => {
        if (packet.playerId !== bot.account.localId) return;
        if (packet.healthRevision < bot.healthRevision) return;
        bot.healthRevision = packet.healthRevision ?? bot.healthRevision;
        const wasDead = bot.dead;
        bot.dead = packet.hp <= 0;
        if (bot.dead && !wasDead) bot.nextRespawnAt = Date.now() + 1200;
        if (wasDead && !bot.dead) { bot.respawns++; bot.magazine = 24; bot.nextShotAt = Date.now() + 150; }
      });
      bot.socket.on('sync:initial', updateAnchor);
      bot.socket.on('world:state', packet => { worldsReceived++; updateAnchor(packet); });
      const joined = await event(bot.socket, 'session:joined', () => bot.socket.emit('session:join', {
        sessionId: target.sessionId, planet: target.planet, invitePassword: option('--password', undefined),
      }));
      bot.generation = joined.generation;
      bot.nextShotAt = Date.now() + (index * 17) % 111;
      connected++;
      probe(bot);
      bot.socket.emit('network:message', { type: 'nameTagSync', generation: bot.generation,
        data: { peerId: bot.account.localId, displayName: `LoadBot${String(index + 1).padStart(2, '0')}` } });
      console.log(`Bot ${index + 1}/19 joined.`);
      await status('joining');
      await sleep(250);
    }
    while (!await stopped() && Date.now() - startedAt < minutes * 60000) {
      if (connected !== 19) throw new Error(`Expected 19 connected bots, got ${connected}.`);
      await status('running');
      await sleep(2000);
    }
  }
} catch (error) {
  // Do not print Socket.IO request objects, which may contain authentication tokens.
  const message = error instanceof Error ? error.message : 'Bot run failed';
  recordError(message); console.error(message); process.exitCode = 1;
} finally {
  await cleanup();
}
