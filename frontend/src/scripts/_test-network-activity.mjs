import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { io } from 'socket.io-client';
import * as THREE from 'three';
import { ActivityConnection, ACTIVITY_LEASE_MS, isPlayerActivity } from '../features/network/activityConnection.ts';
import { sendNetworkMessage } from '../features/network/sendNetworkMessage.ts';
import { recoverCharacter, recoverSnowball } from '../features/network/applyLocalRecovery.ts';

const { WebSocketServer } = createRequire(import.meta.url)('ws');
const connection = new ActivityConnection();
connection.begin('room', 0);
assert.equal(connection.token(0), null);
const initial = connection.probe(0);
assert.equal(connection.accept(initial, 'room', 'lease', 80), true);
assert.equal(connection.token(999), 'lease');
assert.equal(connection.token(2000), 'lease', 'a delayed probe must not stop movement under load');
assert.equal(connection.token(ACTIVITY_LEASE_MS), null);
// Both the outage tail and an old reply arriving just before a delayed watchdog are rejected.
assert.equal(connection.accept(initial, 'room', 'old-reply', 5000), false);
assert.ok(connection.probe(5000));
connection.begin('room', 6000);
assert.equal(connection.accept(initial, 'room', 'previous-connection', 6000), false);
const delayed = connection.probe(6000);
assert.equal(connection.accept(delayed, 'room', 'too-slow', 8001), false);
const recent = connection.probe(8001);
assert.equal(connection.accept(recent, 'room', 'fresh', 8050), true);
assert.equal(connection.accept(delayed, 'room', 'reordered', 8051), false);
connection.clear();
assert.equal(connection.token(8052), null);
for (const type of ['transform', 'weaponFire', 'weaponHitscanCandidate', 'snowballImpact', 'snowTrail',
  'grenadeThrow', 'grenadeExplode', 'itemPickup', 'activeSkillRequest', 'playerDeathRequest', 'playerRespawnRequest']) {
  assert.equal(isPlayerActivity(type), true);
}
assert.equal(isPlayerActivity('chat'), false);

// A delayed timer renews its lease without session re-entry or local pose recovery.
connection.begin('room', 7000);
const beforeHide = connection.probe(7000);
assert.equal(connection.accept(beforeHide, 'room', 'visible-lease', 7010), true);
assert.equal(connection.token(7020), 'visible-lease');
const slowProbe = connection.probe(7300);
assert.equal(connection.accept(slowProbe, 'room', 'busy-renderer-lease', 8250), true,
  'a delayed response from a busy second browser renews activity');
assert.equal(connection.token(9700), 'busy-renderer-lease');
assert.equal(connection.expired(120000), true);
assert.ok(connection.probe(120000));
assert.equal(connection.accept(beforeHide, 'room', 'delayed-hidden-reply', 120000), false);
const afterReturn = connection.probe(240000);
assert.equal(connection.accept(beforeHide, 'room', 'old-lease', 240010), false);
assert.equal(connection.accept(afterReturn, 'room', 'resumed-lease', 240010), true);
assert.equal(connection.token(240020), 'resumed-lease');
assert.equal(connection.expired(240000 + ACTIVITY_LEASE_MS), true, 'visible outages still expire');

// Recovery must remove movement/impact accumulated while no activity could reach the server.
const bodyCalls = {};
const body = Object.fromEntries(['setTranslation', 'setNextKinematicTranslation', 'setRotation', 'setNextKinematicRotation']
  .map(name => [name, value => { bodyCalls[name] = value; }]));
body.rotation = () => ({ x: 0, y: 0, z: 0, w: 1 });
const character = {
  rigidBody: body, verticalVelocity: 25, knockbackVelocity: new THREE.Vector3(20, 1, 2),
  currentUp: new THREE.Vector3(), oldUp: new THREE.Vector3(), planarForward: new THREE.Vector3(), aimForward: new THREE.Vector3(),
  characterController: { setUp() {} }, resetPosture() {},
};
const transform = { position: { x: 0, y: 500, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
recoverCharacter(character, transform);
assert.deepEqual(bodyCalls.setTranslation, transform.position);
assert.deepEqual(bodyCalls.setNextKinematicTranslation, transform.position);
assert.equal(character.verticalVelocity, 0);
assert.equal(character.knockbackVelocity.lengthSq(), 0);
assert.deepEqual(character.currentUp.toArray(), [0, 1, 0]);
assert.deepEqual(character.planarForward.toArray(), [0, 0, 1],
  'recovery must restore the model-facing +Z direction');
const heading = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 3);
character.targetRotation.copy(heading);
const corrected = { ...transform, rotation: { x: 0, y: 0, z: 0, w: 1 } };
recoverCharacter(character, corrected, true);
assert.ok(character.targetRotation.angleTo(heading) < 0.00001,
  'resuming the same session must preserve the local heading');
assert.ok(bodyCalls.setRotation.angleTo(heading) < 0.00001);
assert.ok(character.planarForward.angleTo(new THREE.Vector3(0, 0, 1).applyQuaternion(heading)) < 0.00001,
  'knockback recovery must retain the facing direction');
const snowball = { rigidBody: body, targetPosition: new THREE.Vector3(200, 0, 0),
  lastPosition: new THREE.Vector3(199, 0, 0), setScore(value) { this.score = value; } };
recoverSnowball(snowball, { totalScore: 900, position: transform.position });
assert.equal(snowball.score, 900);
assert.equal(snowball.lastPosition, null);
assert.equal(snowball.currentVelocity, 0);

// Exercise the installed Socket.IO/Engine.IO transport, including its same-turn writable=false.
const wire = [];
const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
await once(server, 'listening');
server.on('connection', ws => {
  ws.send('0' + JSON.stringify({ sid: 'engine-test', upgrades: [], pingInterval: 60000, pingTimeout: 60000, maxPayload: 1000000 }));
  ws.on('message', raw => {
    const value = raw.toString();
    if (value === '40') ws.send('40' + JSON.stringify({ sid: 'socket-test' }));
    else if (value.startsWith('42')) {
      wire.push(JSON.parse(value.slice(2)));
      server.emit('activity');
    }
  });
});
const socket = io(`http://127.0.0.1:${server.address().port}`, {
  transports: ['websocket'], reconnection: true, reconnectionDelay: 10, reconnectionDelayMax: 10, randomizationFactor: 0,
});
try {
  await once(socket, 'connect', { signal: AbortSignal.timeout(3000) });
  connection.begin('room', 0);
  connection.accept(connection.probe(0), 'room', 'live-token', 10);
  for (const type of ['transform', 'weaponFire', 'weaponHitscanCandidate']) {
    assert.equal(sendNetworkMessage(socket, { type, data: transform }, 'room', connection, true, 20), true);
  }
  while (wire.length < 3) await once(server, 'activity', { signal: AbortSignal.timeout(3000) });
  assert.deepEqual(wire.map(([, message]) => message.type), ['transform', 'weaponFire', 'weaponHitscanCandidate']);
  assert.ok(wire.every(([, message]) => message.activityLease === 'live-token'));
  assert.equal(sendNetworkMessage(socket, { type: 'weaponFire', data: {} }, 'room', connection, false, 20), false);
  assert.equal(sendNetworkMessage(socket, { type: 'weaponFire', data: {} }, 'room', connection, true, 5000), false);
  const originalSocketId = socket.id;
  assert.equal(socket.connected, true);
  // Renew only the lease: no begin(), snapshot, session join, or pose reset.
  connection.accept(connection.probe(6000), 'room', 'resynced-token', 6010);
  assert.equal(sendNetworkMessage(socket, { type: 'transform', data: transform }, 'room', connection, true, 6020), true);
  while (wire.length < 4) await once(server, 'activity', { signal: AbortSignal.timeout(3000) });
  assert.equal(wire[3][1].activityLease, 'resynced-token');
  assert.equal(socket.id, originalSocketId);
  assert.ok(wire.every(([event]) => event === 'network:message'), 'lease renewal must not rejoin the session');
  const disconnected = once(socket, 'disconnect');
  const reconnected = once(socket, 'connect', { signal: AbortSignal.timeout(3000) });
  socket.io.engine.transport.close();
  await disconnected;
  await reconnected;
  assert.equal(wire.length, 4, 'reconnection must not replay discarded activities');
  socket.disconnect();
  assert.equal(sendNetworkMessage(socket, { type: 'transform', data: transform }, 'room', connection, true, 20), false);
  assert.equal(socket.sendBuffer.length, 0);
} finally {
  socket.disconnect();
  for (const ws of server.clients) ws.terminate();
  await new Promise(resolve => server.close(resolve));
}
console.log('Activity expiry, delayed replies, reconnect isolation, position recovery and live Socket.IO delivery passed.');
