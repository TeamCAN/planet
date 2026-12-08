import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const server = await createServer({
  root,
  configFile: path.join(root, 'vite.config.ts'),
  server: { host: '127.0.0.1', port: 0 },
  optimizeDeps: { noDiscovery: true, include: [] },
  logLevel: 'error',
});
try {
  await server.listen();
  const port = server.httpServer.address().port;
  const response = await fetch(`http://127.0.0.1:${port}/node_modules/r3f-vfx/dist/index.js`, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200);
  const code = await response.text();
  assert.ok(code.includes('prepareVfxDormancy(system);'));
  assert.ok(code.includes('void updateDormantVfx(system, delta);'));
  const helper = await fetch(`http://127.0.0.1:${port}/src/features/graphic/effects/vfxDormancy.ts`, { signal: AbortSignal.timeout(15000) });
  assert.equal(helper.status, 200);
  for (const [modulePath, marker] of [
    ['@react-three/rapier/dist/react-three-rapier.esm.js', 'Physics bridge'],
    ['core-vfx/dist/index.js', 'submitVfxCompute(renderer,'],
    ['socket.io-client/build/esm/socket.js', 'Socket dispatch'],
  ]) {
    const dependency = await fetch(`http://127.0.0.1:${port}/node_modules/${modulePath}?v=runtime-cpu`, { signal: AbortSignal.timeout(15000) });
    assert.equal(dependency.status, 200);
    assert.ok((await dependency.text()).includes(marker), modulePath);
  }
  console.log('Vite development HTTP transform: dependency query URL, VFX adapter and helper resolution passed.');
} finally { await server.close(); }
