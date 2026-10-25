import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { useProceduralPlayerAnimation } from '@/features/player/hooks/useProceduralPlayerAnimation';
import { DEFAULT_PLAYER_COLOR } from '@/features/player/playerColor';
import { createInvulnerabilityBlinkShader } from '@/features/graphic/shader/tsl/invulnerabilityBlinkShader';

type ProceduralPlayerModelProps = {
  rootRef: RefObject<THREE.Group | null>;
  primaryMaterialRef?: RefObject<MeshStandardNodeMaterial | null>;
  weaponAnchorRef?: RefObject<THREE.Group | null>;
  motionSpeedRef: RefObject<number>;
  jumpMotionRef?: RefObject<{ readonly isGrounded: boolean; verticalVelocity: number } | null>;
  bodyColor?: THREE.ColorRepresentation;
  isDead?: boolean;
  animationKey?: string | number;
  sampleGround?: boolean;
  visualLod?: boolean;
  isInvulnerable?: boolean;
  castShadow?: boolean;
  /** Skip per-frame blink state updates for models that never become invulnerable. */
  sharedShaders?: boolean;
};

type BlinkShader = ReturnType<typeof createInvulnerabilityBlinkShader>;
const sharedBlinkShaders = new Map<string, BlinkShader>();

function getSharedBlinkShader(baseColor: THREE.ColorRepresentation): BlinkShader {
  const key = new THREE.Color(baseColor).getHexString();
  let shader = sharedBlinkShaders.get(key);
  if (!shader) {
    shader = createInvulnerabilityBlinkShader({ baseColor, materialState: true });
    sharedBlinkShaders.set(key, shader);
  }
  return shader;
}

function useBlinkShader(baseColor: THREE.ColorRepresentation): BlinkShader {
  return useMemo(
    () => getSharedBlinkShader(baseColor),
    [baseColor],
  );
}

const EYE_COLOR = '#202a44';
const EYE_HIGHLIGHT_COLOR = '#f8fbfc';
const BODY_SIZE = 1.4;
const BODY_HALF_HEIGHT = BODY_SIZE / 2;
const COLLIDER_BOTTOM = -1;
// Upper-right edge of the body (the model faces +z, so its right side is -x).
const WEAPON_ANCHOR_POSITION: [number, number, number] = [-0.82, 0.5, 0.2];

export const PLAYER_NAME_TAG_HEIGHT = 1.8;

export function ProceduralPlayerModel({
  rootRef,
  primaryMaterialRef,
  weaponAnchorRef,
  motionSpeedRef,
  jumpMotionRef,
  bodyColor = DEFAULT_PLAYER_COLOR,
  isDead = false,
  animationKey = 0,
  sampleGround = true,
  visualLod = false,
  isInvulnerable = false,
  castShadow = true,
  sharedShaders = false,
}: ProceduralPlayerModelProps) {
  const slimeRef = useRef<THREE.Group>(null);
  const faceRef = useRef<THREE.Group>(null);
  const bodyBlinkShader = useBlinkShader(bodyColor);
  const eyeBlinkShader = useBlinkShader(EYE_COLOR);
  const highlightBlinkShader = useBlinkShader(EYE_HIGHLIGHT_COLOR);

  // Each material refers to this model's state, while all models reuse color graphs.
  const blinkState = useRef({ time: 0, enabled: 0, immune: 0 });
  useFrame(({ clock }) => {
    if (sharedShaders) return;
    blinkState.current.time = clock.elapsedTime;
    blinkState.current.enabled = isInvulnerable ? 1 : 0;
  });

  useProceduralPlayerAnimation({
    rootRef,
    slimeRef,
    faceRef,
    motionSpeedRef,
    jumpMotionRef,
    isDead,
    resetKey: animationKey,
    bodyHalfHeight: BODY_HALF_HEIGHT,
    colliderBottom: COLLIDER_BOTTOM,
    sampleGround,
    visualLod,
  });

  useLayoutEffect(() => {
    rootRef.current?.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) {
        object.layers.set(WATER_DEPTH_EXCLUDED_LAYER);
        const mesh = object as THREE.Mesh;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          material.userData.blink = blinkState.current;
        }
      }
    });
  }, [rootRef]);

  return (
    <group ref={rootRef}>
      <group ref={slimeRef} position={[0, COLLIDER_BOTTOM + BODY_HALF_HEIGHT, 0]}>
        <RoundedBox
          args={[BODY_SIZE, BODY_SIZE, BODY_SIZE]}
          radius={0.09}
          smoothness={2}
          castShadow={castShadow}
          receiveShadow
        >
          <StandardNodeMaterial
            ref={primaryMaterialRef}
            colorNode={bodyBlinkShader.colorNode}
            emissive={bodyColor}
            emissiveIntensity={0}
            roughness={0.78}
          />
        </RoundedBox>

        <group ref={weaponAnchorRef} position={WEAPON_ANCHOR_POSITION} />

        <group ref={faceRef} position={[0, 0, BODY_HALF_HEIGHT + 0.006]}>
          <mesh position={[-0.28, 0.14, 0]}>
            <boxGeometry args={[0.18, 0.27, 0.026]} />
            <StandardNodeMaterial
                colorNode={eyeBlinkShader.colorNode}
              roughness={0.72}
            />
          </mesh>
          <mesh position={[0.28, 0.14, 0]}>
            <boxGeometry args={[0.18, 0.27, 0.026]} />
            <StandardNodeMaterial
                colorNode={eyeBlinkShader.colorNode}
              roughness={0.72}
            />
          </mesh>

          <mesh position={[-0.24, 0.21, 0.017]}>
            <boxGeometry args={[0.055, 0.065, 0.012]} />
            <StandardNodeMaterial
                colorNode={highlightBlinkShader.colorNode}
              emissive={EYE_HIGHLIGHT_COLOR}
              emissiveIntensity={0.08}
            />
          </mesh>
          <mesh position={[0.32, 0.21, 0.017]}>
            <boxGeometry args={[0.055, 0.065, 0.012]} />
            <StandardNodeMaterial
                colorNode={highlightBlinkShader.colorNode}
              emissive={EYE_HIGHLIGHT_COLOR}
              emissiveIntensity={0.08}
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}
