import type { ReactNode } from 'react';
import * as THREE from 'three';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import type { CharacterAppearance } from '../customization';

const star = new THREE.Shape();
for (let i = 0; i < 10; i++) {
  const angle = Math.PI / 2 + i * Math.PI / 5;
  const radius = i % 2 === 0 ? 0.17 : 0.075;
  if (i === 0) star.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  else star.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
}
star.closePath();
const heart = new THREE.Shape();
heart.moveTo(0, -0.15);
heart.bezierCurveTo(-0.32, 0.04, -0.12, 0.25, 0, 0.1);
heart.bezierCurveTo(0.12, 0.25, 0.32, 0.04, 0, -0.15);

export function CharacterEyes({ preset, material, highlight }: {
  preset: CharacterAppearance['eyes']; material: ReactNode; highlight: ReactNode;
}) {
  return <>{[-1, 1].map((side) => {
    const slit = preset === 'sleepy' || (preset === 'wink' && side === 1);
    return <group key={side} position={[side * 0.28, 0.14, 0]}>
      {preset === 'happy' ? <>
        {[-1, 1].map((segment) => <mesh key={segment} position={[segment * 0.055, 0, 0]} rotation={[0, 0, segment * -0.65]}><boxGeometry args={[0.055, 0.18, 0.026]} />{material}</mesh>)}
      </> : preset === 'star' || preset === 'heart' ? <mesh>
        <shapeGeometry args={[preset === 'star' ? star : heart]} />{material}
      </mesh> : preset === 'robot' ? <>
        <mesh><boxGeometry args={[0.26, 0.2, 0.03]} />{material}</mesh>
        <mesh position={[0, 0, 0.02]}><boxGeometry args={[0.17, 0.045, 0.01]} />{highlight}</mesh>
      </> : <mesh rotation={[0, 0, preset === 'angry' ? side * 0.35 : preset === 'diamond' ? Math.PI / 4 : 0]}>
        {preset === 'round' ? <sphereGeometry args={[0.13, 16, 12]} /> : <boxGeometry args={slit ? [0.24, 0.065, 0.026] : preset === 'diamond' ? [0.2, 0.2, 0.026] : [0.18, 0.27, 0.026]} />}
        {material}
      </mesh>}
      {['classic', 'round', 'angry', 'diamond', 'wink'].includes(preset) && !slit && <mesh position={[0.035, 0.06, preset === 'round' ? 0.12 : 0.02]}>
        <boxGeometry args={[0.045, 0.055, 0.012]} />{highlight}
      </mesh>}
    </group>;
  })}</>;
}

function Box({ position, size, color }: { position: [number, number, number]; size: [number, number, number]; color: string }) {
  return <mesh position={position}><boxGeometry args={size} /><StandardNodeMaterial color={color} roughness={0.75} /></mesh>;
}

export function CharacterHat({ preset }: { preset: CharacterAppearance['hat'] }) {
  switch (preset) {
    case 'none': return null;
    case 'cap': return <>
      <Box position={[0, 0.18, 0]} size={[1.18, 0.36, 1.1]} color="#385d87" />
      <Box position={[0, 0.04, 0.57]} size={[1.3, 0.09, 0.5]} color="#29486d" />
    </>;
    case 'crown': return <>
      <Box position={[0, 0.12, 0]} size={[1.12, 0.24, 1.05]} color="#e8ba58" />
      {[-0.43, 0, 0.43].map((x) => <mesh key={x} position={[x, 0.36, 0]}><coneGeometry args={[0.18, 0.35, 4]} /><StandardNodeMaterial color="#f4ce70" /></mesh>)}
    </>;
    case 'beanie': return <>
      <mesh position={[0, 0.07, 0]} scale={[1, 0.75, 1]}><sphereGeometry args={[0.66, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><StandardNodeMaterial color="#ca6b86" /></mesh>
      <Box position={[0, 0.06, 0]} size={[1.28, 0.16, 1.2]} color="#994b6b" />
      <mesh position={[0, 0.63, 0]}><sphereGeometry args={[0.15, 12, 8]} /><StandardNodeMaterial color="#f2c5d5" /></mesh>
    </>;
    case 'topHat': return <>
      <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.8, 0.8, 0.08, 24]} /><StandardNodeMaterial color="#292c48" /></mesh>
      <mesh position={[0, 0.38, 0]}><cylinderGeometry args={[0.46, 0.5, 0.68, 20]} /><StandardNodeMaterial color="#343953" /></mesh>
      <mesh position={[0, 0.16, 0]}><cylinderGeometry args={[0.51, 0.51, 0.12, 20]} /><StandardNodeMaterial color="#ac6478" /></mesh>
    </>;
    case 'beret': return <group rotation={[0, 0, -0.16]}>
      <mesh position={[0.09, 0.15, 0]} scale={[1.15, 0.32, 1]}><sphereGeometry args={[0.68, 20, 12]} /><StandardNodeMaterial color="#648467" /></mesh>
      <Box position={[0.09, 0.4, 0]} size={[0.07, 0.12, 0.07]} color="#385840" />
    </group>;
    case 'wizard': return <>
      <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.85, 0.85, 0.08, 24]} /><StandardNodeMaterial color="#6863a9" /></mesh>
      <mesh position={[0, 0.47, 0]} rotation={[0, 0, -0.12]}><coneGeometry args={[0.51, 0.88, 20]} /><StandardNodeMaterial color="#7a73bb" /></mesh>
      <mesh position={[0, 0.25, 0.4]}><shapeGeometry args={[star]} /><StandardNodeMaterial color="#ffe09a" /></mesh>
    </>;
    case 'party': return <>
      <mesh position={[0, 0.4, 0]}><coneGeometry args={[0.45, 0.8, 16]} /><StandardNodeMaterial color="#e69b62" /></mesh>
      <mesh position={[0, 0.86, 0]}><sphereGeometry args={[0.12, 12, 8]} /><StandardNodeMaterial color="#75bec3" /></mesh>
      {[0.15, 0.35, 0.55].map((y) => <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[(0.8 - y) * 0.57, (0.8 - y) * 0.57, 0.055, 16]} /><StandardNodeMaterial color="#fcdf9d" /></mesh>)}
    </>;
    case 'headphones': return <>
      <mesh position={[0, -0.15, 0]}><torusGeometry args={[0.77, 0.07, 8, 24, Math.PI]} /><StandardNodeMaterial color="#42516f" /></mesh>
      {[-1, 1].map((side) => <Box key={side} position={[side * 0.75, -0.35, 0]} size={[0.22, 0.45, 0.48]} color="#72b5bc" />)}
    </>;
    case 'halo': return <mesh position={[0, 0.34, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.54, 0.065, 10, 32]} /><StandardNodeMaterial color="#ffe7a3" emissive="#edb94f" emissiveIntensity={0.5} /></mesh>;
    case 'viking': return <>
      <mesh position={[0, 0, 0]} scale={[1, 0.55, 1]}><sphereGeometry args={[0.7, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><StandardNodeMaterial color="#8796a4" metalness={0.45} /></mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[side * 0.69, 0.23, 0]} rotation={[0, 0, side * -0.6]}><coneGeometry args={[0.17, 0.58, 8]} /><StandardNodeMaterial color="#f2dfb5" /></mesh>)}
    </>;
  }
}
