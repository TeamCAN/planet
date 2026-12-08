import { Suspense, useLayoutEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import * as THREE from 'three';
import { createWebGPURenderer } from '@/features/graphic/renderer/createWebGPURenderer';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { ProceduralPlayerModel } from './ProceduralPlayerModel';
import { playerSettings } from '../constants';
import type { CharacterAppearance } from '../customization';

export type PreviewMotion = 'idle' | 'crouch' | 'move' | 'jump';

function PreviewCamera({ motion }: { motion: PreviewMotion }) {
  const compact = useThree((state) => state.size.height <= 220);
  const zoom = compact ? motion === 'jump' ? 0.85 : 1.5 : 1;
  return <>
    <PerspectiveCamera makeDefault position={[3.6, 2.8, 6.5]} fov={43} near={0.1} far={40} zoom={zoom} onUpdate={(camera) => camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER)} />
    <OrbitControls target={[0, compact && motion !== 'jump' ? 1 : 1.6, 0]} enablePan={false} enableZoom={false} minPolarAngle={0.6} maxPolarAngle={1.8} />
  </>;
}

function PreviewModel({ appearance, motion }: { appearance: CharacterAppearance; motion: PreviewMotion }) {
  const root = useRef<THREE.Group>(null);
  const pose = useRef<THREE.Group>(null);
  const speed = useRef(0);
  const jump = useRef({ isGrounded: true, verticalVelocity: 0 });
  const elapsed = useRef(0);
  useLayoutEffect(() => { elapsed.current = 0; }, [motion]);
  useFrame((_, delta) => {
    elapsed.current += Math.min(delta, 0.05);
    speed.current = motion === 'move' ? playerSettings.movementSpeed : 0;
    const jumpTime = elapsed.current % 2.2;
    const airTime = 2 * playerSettings.jumpVelocity / -playerSettings.gravity;
    const airborne = motion === 'jump' && jumpTime < airTime;
    jump.current.isGrounded = !airborne;
    jump.current.verticalVelocity = airborne ? playerSettings.jumpVelocity + playerSettings.gravity * jumpTime : 0;
    if (!pose.current) return;
    const crouched = motion === 'crouch';
    const target = playerSettings.proneVisualScale;
    pose.current.scale.set(crouched ? target.x : 1, crouched ? target.y : 1, crouched ? target.z : 1);
    pose.current.position.y = 1 + (crouched ? playerSettings.proneVisualYOffset : 0)
      + (airborne ? playerSettings.jumpVelocity * jumpTime + 0.5 * playerSettings.gravity * jumpTime * jumpTime : 0);
  }, -1);
  return <group name="character-preview-pose" ref={pose} position={[0, 1, 0]}>
    <ProceduralPlayerModel appearance={appearance} rootRef={root} motionSpeedRef={speed} jumpMotionRef={jump} sampleGround={false} castShadow={false} sharedShaders />
  </group>;
}

export default function CharacterPreview({ appearance, motion }: { appearance: CharacterAppearance; motion: PreviewMotion }) {
  return <Canvas
    gl={createWebGPURenderer}
    dpr={[1, 1.5]}
    camera={{ position: [3.6, 2.8, 6.5], fov: 43, near: 0.1, far: 40 }}
    onCreated={({ camera, gl }) => {
      camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
      gl.setClearColor(0x000000, 0);
    }}
  >
    <ambientLight intensity={1.8} />
    <directionalLight position={[4, 6, 5]} intensity={3} />
    <Suspense fallback={null}>
      <Physics paused gravity={[0, 0, 0]}>
        <PreviewModel appearance={appearance} motion={motion} />
      </Physics>
    </Suspense>
    <PreviewCamera motion={motion} />
  </Canvas>;
}
