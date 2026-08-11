import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TIME_FOG_COLORS } from '@/features/time/constants';
import { useTimeStore } from '@/features/time/stores/useTimeStore';
import type { TimeOfDay } from '@/features/time/types';

const FOG_COLORS: Record<TimeOfDay, THREE.Color> = {
  night: new THREE.Color(TIME_FOG_COLORS.night),
  dawn: new THREE.Color(TIME_FOG_COLORS.dawn),
  day: new THREE.Color(TIME_FOG_COLORS.day),
  dusk: new THREE.Color(TIME_FOG_COLORS.dusk),
};
const FOG_COLOR_TRANSITION_SPEED = 2.4;

export function SnowAtmosphere() {
  const fogRef = useRef<THREE.Fog>(null);
  const phase = useTimeStore((state) => state.phase);

  useFrame((_, delta) => {
    const fog = fogRef.current;
    if (!fog) return;
    const alpha = 1 - Math.exp(-FOG_COLOR_TRANSITION_SPEED * delta);
    fog.color.lerp(FOG_COLORS[phase], alpha);
  });

  return (
    <fog
      ref={fogRef}
      attach="fog"
      args={[TIME_FOG_COLORS.day, 60, 340]}
    />
  );
}
