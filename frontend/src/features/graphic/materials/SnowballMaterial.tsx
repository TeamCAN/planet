import { useMemo } from 'react';
import type { ColorRepresentation } from 'three';
import { StandardNodeMaterial } from './StandardNodeMaterial';
import { createSnowballRimEmissiveNode } from '@/features/graphic/shader/tsl/snowballShader';

interface SnowballMaterialProps {
  color?: ColorRepresentation;
}

export function SnowballMaterial({ color = '#ffffff' }: SnowballMaterialProps) {
  const emissiveNode = useMemo(() => createSnowballRimEmissiveNode(), []);

  return (
    <StandardNodeMaterial
      color={color}
      roughness={0.86}
      emissiveNode={emissiveNode}
    />
  );
}
