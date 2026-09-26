import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { windUniforms } from '@/features/weather/windUniforms';

const baseDirection = new THREE.Vector3(1, 0.04, 0.35).normalize();
const target = new THREE.Vector3();

export default function EmberWind() {
  const elapsed = useRef(0);
  useFrame((_, delta) => {
    elapsed.current += Math.min(delta, 0.1);
    const phase = elapsed.current % 90;
    const strength = 0.13
      + 0.25 * THREE.MathUtils.smoothstep(phase, 14, 34)
      + 0.49 * THREE.MathUtils.smoothstep(phase, 56, 73)
      - 0.74 * THREE.MathUtils.smoothstep(phase, 77, 90);
    const pulse = 0.75 + Math.sin(elapsed.current * 0.86) * 0.18
      + Math.sin(elapsed.current * 2.4) * 0.07;
    windUniforms.strength.value = THREE.MathUtils.damp(
      windUniforms.strength.value, strength * pulse, 1.5, delta,
    );
    windUniforms.gust.value = THREE.MathUtils.damp(
      windUniforms.gust.value, Math.max(0, pulse), 2, delta,
    );
    target.copy(baseDirection);
    target.z += Math.sin(elapsed.current * 0.21) * 0.18;
    windUniforms.direction.value.lerp(target.normalize(), 1 - Math.exp(-delta * 0.5)).normalize();
  });
  useEffect(() => () => {
    windUniforms.strength.value = 0;
    windUniforms.gust.value = 0;
  }, []);
  return null;
}
