import { forwardRef } from 'react';
import { extend, type ThreeElement } from '@react-three/fiber';
import { MeshStandardNodeMaterial } from 'three/webgpu';

extend({ MeshStandardNodeMaterial });

export const StandardNodeMaterial = forwardRef<
  MeshStandardNodeMaterial,
  ThreeElement<typeof MeshStandardNodeMaterial>
>((props, ref) => (
  // @ts-expect-error R3F 확장 재질 intrinsic
  <meshStandardNodeMaterial ref={ref} {...props} />
));
