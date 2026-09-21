import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ColorRepresentation } from 'three';
import { StandardNodeMaterial } from './StandardNodeMaterial';
import { createSnowballRimEmissiveNode } from '@/features/graphic/shader/tsl/snowballShader';
import { createInvulnerabilityBlinkShader } from '@/features/graphic/shader/tsl/invulnerabilityBlinkShader';

interface SnowballMaterialProps {
  color?: ColorRepresentation;
  isInvulnerable?: boolean;
}

export function SnowballMaterial({ color = '#ffffff', isInvulnerable = false }: SnowballMaterialProps) {
  const rimEmissiveNode = useMemo(() => createSnowballRimEmissiveNode(), []);
  const blinkShader = useMemo(() => createInvulnerabilityBlinkShader({ baseColor: color }), [color]);
  const blinkShaderRef = useRef(blinkShader);
  const emissiveNode = rimEmissiveNode.add(blinkShader.emissiveNode);

  useEffect(() => {
    blinkShaderRef.current = blinkShader;
  }, [blinkShader]);

  useFrame(({ clock }) => {
    blinkShaderRef.current.uniforms.time.value = clock.elapsedTime;
    blinkShaderRef.current.uniforms.enabled.value = isInvulnerable ? 1 : 0;
  });

  return (
    <StandardNodeMaterial
      roughness={0.86}
      colorNode={blinkShader.colorNode}
      emissiveNode={emissiveNode}
      opacityNode={blinkShader.opacityNode}
      transparent
      depthWrite
    />
  );
}
