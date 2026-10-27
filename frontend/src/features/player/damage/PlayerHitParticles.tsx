import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry } from 'three';
import { Appearance, Blending, EmitterShape, Lighting, VFXParticles, useVFXStore } from 'r3f-vfx';
import { useNetworkStore } from '@/features/network/stores/useNetworkStore';
import { clearPlayerHitParticles, drainPlayerHitParticles } from './playerHitParticleEvents';

const NAME = 'player-hit-fragments';
export function PlayerHitParticles() {
  const geometry = useMemo(() => {
    const shape = new BoxGeometry(1, 1, 1);
    shape.scale(1, 0.55, 0.75);
    return shape;
  }, []);
  const session = useRef('');
  useEffect(() => () => { geometry.dispose(); clearPlayerHitParticles(); }, [geometry]);
  useFrame(() => {
    const store = useVFXStore.getState();
    if (!store.getParticles(NAME)) return;
    const network = useNetworkStore.getState();
    const current = `${network.roomId}:${network.connectionState}`;
    if (session.current !== current) {
      store.clear(NAME); clearPlayerHitParticles(); session.current = current;
      return;
    }
    for (const event of drainPlayerHitParticles()) {
      const up = event.position.clone().normalize();
      const axis = (key: 'x' | 'y' | 'z'): [number, number] => {
        const center = event.direction[key] * 0.8 + up[key] * 0.9;
        return [center - 1.2, center + 1.2];
      };
      store.emit(NAME, { ...event.position, count: Math.round(90 + event.strength * 70), overrides: {
        colorStart: [event.color, event.color, '#fff5dd'],
        direction: [axis('x'), axis('y'), axis('z')],
        speed: [10, 23], size: [0.12, 0.42], lifetime: [0.4, 0.85], emitterRadius: [0.15, 0.65],
      } });
    }
  });
  return <VFXParticles name={NAME} geometry={geometry} maxParticles={2048} autoStart={false}
    emitterShape={EmitterShape.SPHERE} colorStart={['#ffffff']} size={[0.12, 0.42]}
    speed={[10, 23]} lifetime={[0.4, 0.85]} fadeSize={[1, 0]} fadeOpacity={[1, 0]}
    rotation={[[0, 6.28], [0, 6.28], [0, 6.28]]} rotationSpeed={[[-9, 9], [-12, 12], [-8, 8]]}
    friction={{ intensity: 1.6 }} gravity={[0, 0, 0]}
    attractors={[{ position: [0, 0, 0], strength: 24, radius: 1000, type: 'point' }]}
    appearance={Appearance.DEFAULT} lighting={Lighting.STANDARD}
    lightingParams={{ roughness: 0.4, metalness: 0 }} blending={Blending.NORMAL} depthTest />;
}
