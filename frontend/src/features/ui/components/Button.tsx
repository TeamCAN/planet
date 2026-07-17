import { useState } from 'react';
import { Text } from '@react-three/drei';

export interface ButtonProps {
  label: string;
  onClick: () => void;
  size?: [number, number];
  position?: [number, number, number];
}

// A clickable 3D button rendered as a plane mesh with a text label, used inside a react-three-fiber scene.
export function Button({ label, onClick, size = [1, 0.4], position = [0, 0, 0] }: ButtonProps) {
  // Tracks hover state to change the button's fill color on pointer enter/leave.
  const [hovered, setHovered] = useState(false);

  return (
    <group position={position}>
      <mesh
        onClick={onClick}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
      >
        <planeGeometry args={size} />
        <meshBasicMaterial color={hovered ? '#4a4a4a' : '#2a2a2a'} />
      </mesh>
      <Text position={[0, 0, 0.01]} fontSize={0.15} color="white" anchorX="center" anchorY="middle">
        {label}
      </Text>
    </group>
  );
}
