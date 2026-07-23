import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ReactNode } from 'react';
import { useUiStore } from '@/features/ui/stores/useUiStore';

export type RotateMode = "fixed" | "billboard";

export interface PanelProps {
  id: string;
  position: [number, number, number];
  size: [number, number];
  rotation?: [number, number, number];
  rotateMode?: RotateMode;
  color?: string;
  children?: ReactNode;
}

const _worldPos = new THREE.Vector3();
const _direction = new THREE.Vector3();

// A 3D UI panel (a flat colored plane with children rendered on top) whose visibility is controlled
// via useUiStore, and which can optionally billboard to always face the camera.
export function Panel({ id, position, size, rotation = [0, 0, 0], rotateMode = "fixed", color = "#1a1a2e", children }: PanelProps) {
  const registerPanel = useUiStore((state) => state.registerPanel);
  const visible = useUiStore((state) => state.panels[id]?.visible ?? true);
  const billboardRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  // Register this panel with the UI store on mount so its visibility can be toggled elsewhere.
  useEffect(() => {
    registerPanel(id);
  }, [id, registerPanel]);

  // In billboard mode, rotate the panel each frame so it always faces the camera.
  useFrame(() => {
    if (rotateMode !== "billboard" || !billboardRef.current) return;

    billboardRef.current.getWorldPosition(_worldPos);
    _direction.subVectors(camera.position, _worldPos);
    billboardRef.current.rotation.set(0, Math.atan2(_direction.x, _direction.z), 0);
  });

  if (!visible) return null;

  // Shared visual content: background plane plus any children layered slightly in front.
  const content = (
    <group>
      <mesh>
        <planeGeometry args={size} />
        <meshBasicMaterial color={color} transparent opacity={0.85} />
      </mesh>
      <group position={[0, 0, 0.01]}>
        {children}
      </group>
    </group>
  );

  if (rotateMode === "billboard") {
    return (
      <group ref={billboardRef} position={position}>
        {content}
      </group>
    );
  }

  return (
    <group position={position} rotation={rotation}>
      {content}
    </group>
  );
}
