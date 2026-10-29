import { SESSION_ENTRY_TIMEOUT_MS, SessionEntryError, planetEntryErrorMessage } from '../features/network/sessionEntryError';
import assert from 'node:assert/strict';
import { acceptsSessionEntry } from '../features/network/sessionPlanet';

// A response belongs to one entry request, even when both rooms use the same planet.
const joined = { sessionId: 'snow-a', requestId: 'old-request', session: { planet: 'PLANET' } };
assert.equal(acceptsSessionEntry(joined, 'PLANET', 'new-request', ''), false);
assert.equal(acceptsSessionEntry(joined, 'PLANET', 'old-request', ''), true);
assert.equal(acceptsSessionEntry(joined, 'EMBER_PLANET', 'old-request', ''), false);
assert.equal(acceptsSessionEntry(joined, null, null, ''), false);
assert.equal(acceptsSessionEntry(joined, 'PLANET', null, 'snow-a'), true);
assert.equal(acceptsSessionEntry(joined, 'PLANET', null, 'snow-b'), false);

console.log('Session entry response isolation checks passed.');

// The backend can spend 10s checking ownership before reporting a storage failure.
// Switching rooms can perform two lease checks and two persistence calls.
assert.ok(SESSION_ENTRY_TIMEOUT_MS > 4 * 10000, 'Client admission must not expire before backend storage operations');
const unavailable = new SessionEntryError('SESSION_STORE_UNAVAILABLE', 'Firebase Realtime Database operation failed');
assert.equal(unavailable.code, 'SESSION_STORE_UNAVAILABLE');
assert.match(planetEntryErrorMessage(unavailable), /cannot reach its storage/);
assert.match(planetEntryErrorMessage(new SessionEntryError('SESSION_TIMEOUT', 'timeout')), /Could not join/);
assert.equal(planetEntryErrorMessage(new SessionEntryError('SESSION_CONFLICT', 'Session is full.')), 'Session is full.');
console.log('Session admission timeout budget and storage failure reporting passed.');
