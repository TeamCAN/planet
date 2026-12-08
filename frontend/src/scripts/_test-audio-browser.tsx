import * as THREE from 'three';
import { createRoot, extend } from '@react-three/fiber';
import { sound } from '../features/audio/sound';
import { soundCatalog } from '../features/audio/soundCatalog';
import { useSettingsStore } from '../features/accounts/settings/stores/useSettingsStore';
import { pendingWeaponFires } from '../features/network/networkEventQueue';
import { processRemoteWeaponFireSystem } from '../features/weapon/systems/processRemoteWeaponFireSystem';
import { GrenadeExplosionFxRenderer } from '../features/effects/explosion/GrenadeExplosionFxRenderer';
import { useGrenadeFxStore } from '../features/effects/explosion/useGrenadeFxStore';
import { playWeaponFireSound } from '../features/weapon/weaponFireSound';

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
const tick = async () => {
  const context = THREE.AudioContext.getContext(), audioAt = context.currentTime, started = performance.now();
  await new Promise(resolve => setTimeout(resolve, 30));
  // Headless device startup can lag wall time; scheduled gain changes need an actual audio quantum.
  while (context.state === 'running' && context.currentTime <= audioAt && performance.now() - started < 1500) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};
type Voice = { audio: THREE.Audio<GainNode | PannerNode> };

export async function testAudio() {
  const listener = new THREE.AudioListener();
  await listener.context.resume();
  sound.setListener(listener);
  const settings = useSettingsStore.getState();
  const previousAudio = settings.settings.audio;
  const active = () => [...(sound as unknown as { active: Set<Voice> }).active];
  const results: string[] = [];
  try {
    for (const [name, entry] of Object.entries(soundCatalog)) {
      const buffer = await sound.load(entry.url);
      check(buffer.duration > 0, `${name} must decode`);
    }
    results.push(`All ${Object.keys(soundCatalog).length} catalog assets fetched and decoded`);
    settings.updateSettings({ audio: { masterVolume: .8, sfxVolume: .5, musicVolume: 0 } });
    const shot = await sound.play('weaponFire', { volume: .45 });
    await tick();
    check(shot && Math.abs(shot.getVolume() - .18) < 1e-6, 'local gun must use master × SFX');
    settings.updateSettings({ audio: { sfxVolume: 0 } });
    await tick();
    check(shot.getVolume() === 0, 'active gun must mute synchronously');
    settings.updateSettings({ audio: { sfxVolume: .25 } });
    await tick();
    check(Math.abs(shot.getVolume() - .09) < 1e-6, 'active gun must unmute synchronously');
    shot.stop();
    settings.updateSettings({ audio: { masterVolume: 0 } });
    shot.play();
    await tick();
    check(shot.getVolume() === 0, 'replaying a stopped voice must use current settings');
    sound.stopAll();
    settings.updateSettings({ audio: { masterVolume: 1, sfxVolume: 1 } });
    const ambient = await sound.play('waterAmbient', { loop: true });
    await tick();
    check(ambient?.getVolume() === 1, 'underwater ambience must use SFX, independent of music');
    settings.updateSettings({ audio: { sfxVolume: 0 } });
    await tick();
    check(ambient.getVolume() === 0, 'looping ambience must mute immediately');
    sound.stopAll();
    results.push('Local shots, replay and underwater loop follow live master/SFX settings');

    const origin = { x: 50, y: 2, z: -5 };
    const payload = { shotId: 'audio-test', weaponId: 'RIFLE' as const, origin,
      muzzleOrigin: { x: 48, y: 3, z: -5 }, direction: { x: 0, y: 0, z: -1 }, firedAt: Date.now() };
    pendingWeaponFires.push(payload);
    processRemoteWeaponFireSystem();
    await tick();
    const remote = active()[0]?.audio;
    check(remote instanceof THREE.PositionalAudio, 'remote shots must create spatial audio');
    check(remote.position.x === 48 && remote.panner.positionX.value === 48, 'audio must start at muzzle world position');
    check(remote.getMaxDistance() === 250 && remote.panner.distanceModel === 'linear', 'gun must fade to silence at 250m');
    check(remote.getVolume() === 0, 'remote shots must respect muted SFX');
    settings.updateSettings({ audio: { sfxVolume: .5 } });
    await tick();
    const initialDistanceGain = ((250 - remote.position.length()) / 246) ** 2;
    check(Math.abs(remote.getVolume() - .225 * initialDistanceGain) < 1e-6, 'remote shots must combine SFX and quadratic distance gain');
    // Render the actual Web Audio distance model and measure signal, rather than only checking parameters.
    remote.setLoop(true);
    const amplitudes: number[] = [];
    for (const distance of [4, 127, 250, 300]) {
      remote.position.set(0, 0, -distance);
      sound.updateSpatialAudio();
      await tick();
      const distanceGain = remote.getVolume() / .225;
      const context = new OfflineAudioContext(2, 24000, 24000);
      const oscillator = context.createOscillator();
      const panner = context.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = remote.panner.distanceModel;
      panner.refDistance = remote.getRefDistance(); panner.maxDistance = remote.getMaxDistance();
      panner.rolloffFactor = remote.getRolloffFactor(); panner.positionZ.value = -distance;
      const gain = context.createGain(); gain.gain.value = distanceGain;
      oscillator.connect(panner).connect(gain).connect(context.destination); oscillator.start();
      const data = (await context.startRendering()).getChannelData(0);
      amplitudes.push(Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length));
    }
    check(amplitudes[0] > amplitudes[1] && Math.abs(amplitudes[1] / amplitudes[0] - .25) < .01,
      '127m must have one quarter the amplitude of 4m');
    check(amplitudes[2] < 1e-6 && amplitudes[3] < 1e-6, '250m and beyond must be silent');
    results.push(`Offline audio RMS at 4/127/250/300m: ${amplitudes.map(v => v.toFixed(4)).join(', ')}`);

    for (let i = 0; i < 20; i++) {
      remote.stop(); remote.stop(); remote.play(); remote.onEnded();
      check(active().length === 0 && !remote.isPlaying, 'spatial stop/replay/end must release voices');
    }
    pendingWeaponFires.push({ ...payload, weaponId: 'PISTOL', secondary: 'KATANA' },
      { ...payload, weaponId: 'PISTOL', secondary: 'LASER' });
    processRemoteWeaponFireSystem();
    await tick();
    const specialVoices = active().map(v => v.audio);
    check(specialVoices.length === 2 && specialVoices.every(v => v instanceof THREE.PositionalAudio),
      'remote katana and laser must emit their own spatial attack sounds');
    check(specialVoices[0].buffer === await sound.load(soundCatalog.katanaSwing.url), 'katana must use its swing sound');
    check(specialVoices[1].buffer === await sound.load(soundCatalog.laserFire.url), 'laser must use its energy sound');
    check(specialVoices.every(v => v.buffer !== remote.buffer), 'special attacks must not use ballistic gunshots');
    sound.stopAll();
    results.push('Remote fire uses muzzle location, 250m quadratic attenuation, SFX and safe node cleanup');

    // Out-of-range gunfire must avoid both buffer lookup/loading and all Web Audio node creation.
    const originalLoad = sound.load.bind(sound);
    const nodeCalls: Record<string, number> = {};
    const nodeRestores: (() => void)[] = [];
    let loads = 0;
    for (const name of ['createPanner', 'createGain', 'createBufferSource'] as const) {
      const context = listener.context as unknown as Record<string, () => AudioNode>;
      const original = context[name].bind(listener.context);
      context[name] = () => { nodeCalls[name] = (nodeCalls[name] ?? 0) + 1; return original(); };
      nodeRestores.push(() => { context[name] = original; });
    }
    sound.load = url => { loads++; return originalLoad(url); };
    const listenerParent = new THREE.Group();
    try {
      for (const distance of [250, 300, 1000]) {
        check(await playWeaponFireSound('RIFLE', undefined, { x: distance, y: 0, z: 0 }) === null,
          `${distance}m gunfire must be discarded`);
      }
      check(loads === 0 && Object.values(nodeCalls).every(value => value === 0) && active().length === 0,
        'inaudible shots must not load assets or create gain, panner or source nodes');
      const nearShot = await playWeaponFireSound('RIFLE', undefined, { x: 249, y: 0, z: 0 });
      check(nearShot instanceof THREE.PositionalAudio, 'shots inside 250m still play spatially');
      sound.stopAll();
      listenerParent.position.x = 1000; listenerParent.add(listener);
      const movedNear = await playWeaponFireSound('RIFLE', undefined, { x: 1005, y: 0, z: 0 });
      check(movedNear instanceof THREE.PositionalAudio, 'range must use listener world position');
      sound.stopAll();
      check(await playWeaponFireSound('RIFLE', undefined, { x: 0, y: 0, z: 0 }) === null,
        'listener movement changes which world positions are audible');
      listenerParent.remove(listener); listener.position.set(0, 0, 0);
      const farLoop = await sound.play('weaponFire', { position: { x: 500, y: 0, z: 0 }, maxDistance: 250,
        distanceCurve: 'quadratic', loop: true, cullOutsideRange: true });
      check(farLoop instanceof THREE.PositionalAudio, 'looping sources survive for later approach');
      sound.stopAll();
      const attached = new THREE.Group(); attached.position.x = 500;
      const attachedShot = await sound.play('weaponFire', { parent: attached, position: { x: 0, y: 0, z: 0 },
        maxDistance: 250, distanceCurve: 'quadratic', cullOutsideRange: true });
      check(attachedShot instanceof THREE.PositionalAudio, 'moving attached sources must not be culled at creation');
      sound.stopAll();
      const buffer = await originalLoad(soundCatalog.weaponFire.url);
      let release: (() => void) | undefined;
      sound.load = () => new Promise<AudioBuffer>(resolve => { release = () => resolve(buffer); });
      const pannersBefore = nodeCalls.createPanner ?? 0;
      const pending = playWeaponFireSound('RIFLE', undefined, { x: 10, y: 0, z: 0 });
      check(release, 'near request must start the asset load');
      listener.position.x = 1000; release();
      check(await pending === null && (nodeCalls.createPanner ?? 0) === pannersBefore,
        'recheck range after asynchronous loading before allocating audio nodes');
      results.push('250m gunfire culling skips asset/node allocation; near/local, moving/looping sounds and listener movement preserved');
    } finally {
      sound.stopAll(); sound.load = originalLoad; nodeRestores.forEach(restore => restore());
      listener.removeFromParent(); listener.position.set(0, 0, 0);
    }

    const [localLaser, localKatana] = await Promise.all([
      playWeaponFireSound('PISTOL', 'LASER'), playWeaponFireSound('PISTOL', 'KATANA'),
    ]);
    await tick();
    check(localLaser && localKatana && !(localLaser instanceof THREE.PositionalAudio)
      && !(localKatana instanceof THREE.PositionalAudio), 'local laser and katana provide direct audio feedback');
    check(Math.abs(localLaser.getVolume() - .11) < 1e-6 && Math.abs(localKatana.getVolume() - .3) < 1e-6,
      'special attacks must use the live SFX volume');
    settings.updateSettings({ audio: { sfxVolume: 0 } });
    await tick();
    check(localLaser.getVolume() === 0 && localKatana.getVolume() === 0, 'special attacks must mute immediately');
    sound.stopAll();
    settings.updateSettings({ audio: { sfxVolume: .5 } });
    for (let i = 0; i < 5; i++) {
      await playWeaponFireSound('PISTOL', 'LASER');
      check(active().length <= 2, '20Hz laser must not accumulate long-lived voices');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    await new Promise(resolve => setTimeout(resolve, 120));
    check(active().length === 0, 'laser sound must naturally end after firing stops');
    results.push('Laser/katana use distinct local and remote SFX; sustained 20Hz laser stays bounded and stops naturally');

    const parent = new THREE.Group(); parent.position.x = 10;
    const moving = await sound.play('weaponFire', { parent });
    check(moving instanceof THREE.PositionalAudio, 'attached sounds must be spatial');
    parent.position.x = 20; sound.updateSpatialAudio();
    await tick();
    check(moving.panner.positionX.value === 20, 'attached sounds follow moving parent');
    moving.stop(); check(parent.children.length === 0, 'stopped attached sounds must detach');
    const controller = new AbortController();
    const cancelled = sound.play('weaponFire', { parent, signal: controller.signal });
    controller.abort(); check(await cancelled === null, 'cancelled loads must not play');

    extend({ InstancedMesh: THREE.InstancedMesh, MeshBasicMaterial: THREE.MeshBasicMaterial,
      IcosahedronGeometry: THREE.IcosahedronGeometry, OctahedronGeometry: THREE.OctahedronGeometry,
      PlaneGeometry: THREE.PlaneGeometry, PointLight: THREE.PointLight });
    const canvas = document.createElement('canvas'); document.body.append(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas });
    const root = createRoot(canvas);
    await root.configure({ gl: renderer, frameloop: 'never', size: { width: 32, height: 32, top: 0, left: 0 } });
    try {
      root.render(<GrenadeExplosionFxRenderer />);
      await tick(); await tick();
      useGrenadeFxStore.getState().addExplosion(origin);
      useGrenadeFxStore.getState().addExplosion(origin, 1, 'rocketExplosion');
      await tick();
      const voices = active().map(v => v.audio);
      check(voices.length === 2 && voices.every(v => v instanceof THREE.PositionalAudio), 'grenade and RPG explosions must play spatially');
      check(voices[0].buffer === await sound.load(soundCatalog.grenadeExplosion.url), 'grenade uses its own sound');
      check(voices[1].buffer === await sound.load(soundCatalog.rocketExplosion.url), 'RPG uses its own sound');
      useGrenadeFxStore.getState().drainExpired(performance.now());
      await tick(); check(active().length === 2, 'store maintenance must not replay explosions');
      settings.updateSettings({ audio: { sfxVolume: 0 } });
      await tick();
      check(voices.every(v => v.getVolume() === 0), 'explosions must obey SFX');
      results.push('Grenade/RPG events produce distinct spatial SFX exactly once');
    } finally { root.unmount(); canvas.remove(); useGrenadeFxStore.getState().clear(); }
    sound.stopAll(); check(active().length === 0, 'stopAll must release all voices');
    return results;
  } finally {
    sound.setListener(null); settings.updateSettings({ audio: previousAudio });
    await listener.context.close();
  }
}

