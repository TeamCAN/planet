import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { StandardNodeMaterial } from '@/features/graphic/materials/StandardNodeMaterial';
import { WATER_DEPTH_EXCLUDED_LAYER } from '@/features/planet/renderLayers';
import { useProceduralPlayerAnimation } from '@/features/player/hooks/useProceduralPlayerAnimation';
import { DEFAULT_PLAYER_COLOR } from '@/features/player/playerColor';
import { appearanceScale, DEFAULT_APPEARANCE, normalizeAppearance, type CharacterAppearance } from '../customization';
import { BlinkMaterialState, createInvulnerabilityBlinkShader } from '@/features/graphic/shader/tsl/invulnerabilityBlinkShader';

type ProceduralPlayerModelProps = {
  appearance?: CharacterAppearance;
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
  appearance = DEFAULT_APPEARANCE,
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
  const look = normalizeAppearance(appearance);
  const eyeScale: [number, number, number] = look.eyes === 'round' ? [1.25, 0.85, 1] : look.eyes === 'sleepy' ? [1.3, 0.35, 1] : [1, 1, 1];
  const slimeRef = useRef<THREE.Group>(null);
  const faceRef = useRef<THREE.Group>(null);
  const bodyBlinkShader = useBlinkShader(bodyColor);
  const eyeBlinkShader = useBlinkShader(EYE_COLOR);
  const highlightBlinkShader = useBlinkShader(EYE_HIGHLIGHT_COLOR);

  // Each material refers to this model's state, while all models reuse color graphs.
  const blinkState = useMemo(() => new BlinkMaterialState(), []);
  useFrame(({ clock }) => {
    if (sharedShaders) return;
    blinkState.update(clock.elapsedTime, isInvulnerable);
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
      }
    });
  }, [rootRef, look.hat, look.eyes]);

  return (
    <group ref={rootRef}>
      <group ref={slimeRef} position={[0, COLLIDER_BOTTOM + BODY_HALF_HEIGHT, 0]}>
        <group scale={appearanceScale(look.height)} position={[0, BODY_HALF_HEIGHT * (look.height - 1), 0]}>
        <RoundedBox
          args={[BODY_SIZE, BODY_SIZE, BODY_SIZE]}
          radius={0.09}
          smoothness={2}
          castShadow={castShadow}
          receiveShadow
        >
          <StandardNodeMaterial
            userData={{ blink: blinkState }}
            ref={primaryMaterialRef}
            colorNode={bodyBlinkShader.colorNode}
            emissive={bodyColor}
            emissiveIntensity={0}
            roughness={0.78}
          />
        </RoundedBox>

        <group ref={weaponAnchorRef} position={WEAPON_ANCHOR_POSITION} />

        <group ref={faceRef} position={[0, 0, BODY_HALF_HEIGHT + 0.006]}>
          <mesh position={[-0.28, 0.14, 0]} scale={eyeScale}>
            {look.eyes === 'round' ? <sphereGeometry args={[0.13, 16, 12]} /> : <boxGeometry args={[0.18, 0.27, 0.026]} />}
            <StandardNodeMaterial
              userData={{ blink: blinkState }}
              colorNode={eyeBlinkShader.colorNode}
              roughness={0.72}
            />
          </mesh>
          <mesh position={[0.28, 0.14, 0]} scale={eyeScale}>
            {look.eyes === 'round' ? <sphereGeometry args={[0.13, 16, 12]} /> : <boxGeometry args={[0.18, 0.27, 0.026]} />}
            <StandardNodeMaterial
              userData={{ blink: blinkState }}
              colorNode={eyeBlinkShader.colorNode}
              roughness={0.72}
            />
          </mesh>

          <group visible={look.eyes !== 'sleepy'}>
          <mesh position={[-0.24, 0.21, 0.017]}>
            <boxGeometry args={[0.055, 0.065, 0.012]} />
            <StandardNodeMaterial
              userData={{ blink: blinkState }}
              colorNode={highlightBlinkShader.colorNode}
              emissive={EYE_HIGHLIGHT_COLOR}
              emissiveIntensity={0.08}
            />
          </mesh>
          <mesh position={[0.32, 0.21, 0.017]}>
            <boxGeometry args={[0.055, 0.065, 0.012]} />
            <StandardNodeMaterial
              userData={{ blink: blinkState }}
              colorNode={highlightBlinkShader.colorNode}
              emissive={EYE_HIGHLIGHT_COLOR}
              emissiveIntensity={0.08}
            />
          </mesh>
          </group>
        </group>
        {look.hat !== 'none' && <group position={[0, BODY_HALF_HEIGHT, 0]}>
          {look.hat === 'cap' ? <>
            <mesh position={[0, 0.18, 0]}><boxGeometry args={[1.18, 0.36, 1.1]} /><StandardNodeMaterial color="#385d87" roughness={0.8} /></mesh>
            <mesh position={[0, 0.04, 0.57]}><boxGeometry args={[1.3, 0.09, 0.5]} /><StandardNodeMaterial color="#29486d" roughness={0.8} /></mesh>
          </> : <>
            <mesh position={[0, 0.12, 0]}><boxGeometry args={[1.12, 0.24, 1.05]} /><StandardNodeMaterial color="#e8ba58" metalness={0.35} roughness={0.4} /></mesh>
            {[-0.43, 0, 0.43].map((x) => <mesh key={x} position={[x, 0.36, 0]}><coneGeometry args={[0.18, 0.35, 4]} /><StandardNodeMaterial color="#f4ce70" metalness={0.35} roughness={0.4} /></mesh>)}
          </>}
        </group>}
        </group>
      </group>
    </group>
  );
}
