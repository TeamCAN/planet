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
