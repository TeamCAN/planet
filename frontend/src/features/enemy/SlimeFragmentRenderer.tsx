import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { IcosahedronGeometry } from 'three';
import { Appearance, Blending, EmitterShape, Lighting, VFXParticles, useVFXStore } from 'r3f-vfx';
import { clearSlimeFragments, drainSlimeFragments, fragmentBurst } from './slimeFragmentEvents';

const NORMAL = 'slime-fragments-normal';
const ELITE = 'slime-fragments-elite';

// Stable systems: bursts do not mount materials, meshes, lights or physics bodies.
const FragmentSystems = memo(function FragmentSystems() {
  const geometry = useMemo(() => {
    const shard = new IcosahedronGeometry(1, 0);
    shard.scale(1, 0.62, 0.8);
    return shard;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <>{[false, true].map(elite => <VFXParticles
    key={elite ? ELITE : NORMAL}
    name={elite ? ELITE : NORMAL}
    geometry={geometry}
    maxParticles={768}
    autoStart={false}
    emitterShape={EmitterShape.SPHERE}
    emitterRadius={[0, 0.25]}
    size={[0.07, 0.2]}
    speed={[3, 6]}
    lifetime={[0.3, 0.8]}
    colorStart={elite ? ['#d6ff6f', '#a3d83f', '#f1ffc6'] : ['#7ddf8e', '#41ae70', '#baf7bc']}
    fadeSize={[1, 0]}
    fadeOpacity={[1, 0]}
    rotation={[[0, Math.PI * 2], [0, Math.PI * 2], [0, Math.PI * 2]]}
    rotationSpeed={[[-7, 7], [-9, 9], [-6, 6]]}
    friction={{ intensity: 1.2 }}
    gravity={[0, 0, 0]}
    attractors={[{ position: [0, 0, 0], strength: 24, radius: 1000, type: 'point' }]}
    appearance={Appearance.DEFAULT}
    lighting={Lighting.STANDARD}
    lightingParams={{ roughness: 0.25, metalness: 0, emissive: elite ? '#70982a' : '#24663c', emissiveIntensity: 0.25 }}
    blending={Blending.NORMAL}
    depthTest
  />)}</>;
});

export function SlimeFragmentRenderer() {
  const warmed = useRef(false);
  const session = useRef('');
  useEffect(() => () => clearSlimeFragments(), []);
  useFrame(() => {
    const store = useVFXStore.getState();
    if (!store.getParticles(NORMAL) || !store.getParticles(ELITE)) return;
    const network = useNetworkStore.getState();
    const currentSession = `${network.roomId}:${network.connectionState}`;
    if (session.current !== currentSession) {
      store.clear(NORMAL); store.clear(ELITE);
      session.current = currentSession;
    }
    if (!warmed.current) {
      for (const name of [NORMAL, ELITE]) store.emit(name, { x: 0, y: 0, z: 0, count: 1,
        overrides: { size: 0.0001, lifetime: 0.01 } });
      warmed.current = true;
    }
    // Bound GPU dispatches during simultaneous hits; prefer the most recent bursts.
    const events = drainSlimeFragments().slice(-12);
    for (const event of events) {
      const { count, overrides } = fragmentBurst(event);
      store.emit(event.elite ? ELITE : NORMAL, { ...event.position, count, overrides });
    }
  });
  return <FragmentSystems />;
}
