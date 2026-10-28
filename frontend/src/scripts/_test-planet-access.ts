import assert from 'node:assert/strict';
import { preparePlanetAccess } from '../scenes/entry/planetAccess';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { useSceneStore } from '../scenes/stores/useSceneStore';
import { keepsSession } from '../features/network/sessionPlanet';

const original = useNetworkStore.getState();
const scene = useSceneStore.getState();
const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));
try {
  for (const planet of ['PLANET', 'EMBER_PLANET']) {
    useSceneStore.setState({ currentScene: 'PLANET_SELECT', lastGameScene: 'PLANET' });
    const requests: string[] = [];
    useNetworkStore.setState({ connectionCheckComplete: true, connectionState: 'connected',
      roomId: '', roomPlanet: '', initialSyncRoomId: '',
      requestPlanetSession: async selected => {
        requests.push(selected);
        assert.equal(useSceneStore.getState().currentScene, 'PLANET_SELECT');
        useNetworkStore.setState({ roomId: 'selected-room', roomPlanet: selected });
        return 'selected-room';
      } });
    let ready = false;
    const entry = preparePlanetAccess(planet, new AbortController().signal, 1000).then(() => { ready = true; });
    await flush();
    assert.deepEqual(requests, [planet], 'Clicking a planet must initiate admission while still in the selector');
    assert.equal(ready, false, 'Landing must wait for initial sync');
    useNetworkStore.setState({ initialSyncRoomId: 'another-room' });
    await flush(); assert.equal(ready, false);
    useNetworkStore.setState({ initialSyncRoomId: 'selected-room' });
    await entry;
    assert.equal(keepsSession('PLANET_SELECT', planet, useNetworkStore.getState().roomPlanet), true,
      'The gameplay transition must retain the admitted room');
    await preparePlanetAccess(planet, new AbortController().signal, 1000);
    assert.equal(requests.length, 1, 'Landing resource rechecks must not rejoin');
    assert.equal(keepsSession('PLANET_SELECT', planet, planet === 'PLANET' ? 'EMBER_PLANET' : 'PLANET'), false);
    assert.equal(keepsSession('SESSION_SELECT', planet, planet), true);
    assert.equal(keepsSession('SESSION_SELECT', planet, ''), false);
  }

  const switched: string[] = [];
  useNetworkStore.setState({ roomId: 'old-snow', roomPlanet: 'PLANET', initialSyncRoomId: 'old-snow',
    requestPlanetSession: async planet => {
      switched.push(planet);
      useNetworkStore.setState({ roomId: 'new-ember', roomPlanet: planet, initialSyncRoomId: 'new-ember' });
      return 'new-ember';
    } });
  await preparePlanetAccess('EMBER_PLANET', new AbortController().signal, 1000);
  assert.deepEqual(switched, ['EMBER_PLANET'], 'A ready session on another planet must be replaced');

  let requested = false;
  useNetworkStore.setState({ connectionCheckComplete: false, connectionState: 'connecting',
    roomId: '', roomPlanet: '', initialSyncRoomId: '', requestPlanetSession: async planet => {
      requested = true;
      useNetworkStore.setState({ roomId: 'after-connect', roomPlanet: planet, initialSyncRoomId: 'after-connect' });
      return 'after-connect';
    } });
  const connecting = preparePlanetAccess('EMBER_PLANET', new AbortController().signal, 1000);
  await flush(); assert.equal(requested, false);
  useNetworkStore.setState({ connectionCheckComplete: true, connectionState: 'connected' });
  await connecting; assert.equal(requested, true);

  useNetworkStore.setState({ connectionCheckComplete: true, connectionState: 'disconnected',
    requestPlanetSession: async () => { throw new Error('Offline landing must not request admission'); } });
  await preparePlanetAccess('PLANET', new AbortController().signal, 1000);

  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(preparePlanetAccess('PLANET', cancelled.signal, 1000), /cancelled/);
  let cancelJoin: (() => void) | undefined;
  useNetworkStore.setState({ connectionState: 'connected', roomId: '', roomPlanet: '',
    requestPlanetSession: () => new Promise<string>((_resolve, reject) => { cancelJoin = () => reject(new Error('Cancelled join')); }),
    disconnectAll: async () => { cancelJoin?.(); } });
  const controller = new AbortController();
  const aborted = preparePlanetAccess('EMBER_PLANET', controller.signal, 1000);
  const rejected = assert.rejects(aborted, /Cancelled join/);
  await flush(); controller.abort(); await rejected;
  console.log('Planet admission before landing, initial-sync wait, room retention, connection readiness, offline and cancellation passed.');
} finally {
  useNetworkStore.setState(original);
  useSceneStore.setState(scene);
}
