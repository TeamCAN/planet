import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ColorRepresentation } from 'three';
import { mix } from 'three/tsl';
import { StandardNodeMaterial } from './StandardNodeMaterial';
import { createSnowballRimEmissiveNode } from '@/features/graphic/shader/tsl/snowballShader';
import { createInvulnerabilityBlinkShader } from '@/features/graphic/shader/tsl/invulnerabilityBlinkShader';
import { createSnowballCrackShader } from '@/features/graphic/shader/tsl/snowballCrackShader';
import { getCrackLevel } from '@/features/snowball/stores/useCrackStackStore';

// 균열 표시가 목표 단계로 따라가는 속도(1/s). 새 금은 빠르게 번지고 만료는 서서히 아문다.
const CRACK_GROW_RATE = 6;
const CRACK_HEAL_RATE = 1.5;

interface SnowballMaterialProps {
  color?: ColorRepresentation;
  isInvulnerable?: boolean;
  /** 이 화면의 로컬 플레이어가 지금 때려도 안 들어가는 눈덩이(공격자별 무적) */
  isImmuneToViewer?: boolean;
  /** 균열 스택을 표시할 플레이어 id. 비우면 균열을 그리지 않는다. */
  crackOwnerId?: string;
}

export function SnowballMaterial({ color = '#ffffff', isInvulnerable = false, isImmuneToViewer = false, crackOwnerId = '' }: SnowballMaterialProps) {
  const rimEmissiveNode = useMemo(() => createSnowballRimEmissiveNode(), []);
  const blinkShader = useMemo(() => createInvulnerabilityBlinkShader({ baseColor: color }), [color]);
  const blinkShaderRef = useRef(blinkShader);
  const crackShader = useMemo(() => createSnowballCrackShader(), []);
  const crackLevelRef = useRef(crackShader.uniforms.level);
  const colorNode = useMemo(
    () => mix(blinkShader.colorNode, crackShader.crackColor, crackShader.amount.mul(0.85)),
    [blinkShader, crackShader],
  );
  const emissiveNode = useMemo(
    () => rimEmissiveNode.add(blinkShader.emissiveNode).add(crackShader.emissiveNode),
    [rimEmissiveNode, blinkShader, crackShader],
  );

  useEffect(() => {
    blinkShaderRef.current = blinkShader;
  }, [blinkShader]);

  useFrame(({ clock }, delta) => {
    const crackLevel = crackLevelRef.current;
    const target = getCrackLevel(crackOwnerId);
    const rate = target > crackLevel.value ? CRACK_GROW_RATE : CRACK_HEAL_RATE;
    crackLevel.value += (target - crackLevel.value) * Math.min(1, delta * rate);
    if (Math.abs(target - crackLevel.value) < 0.001) crackLevel.value = target;

    blinkShaderRef.current.uniforms.time.value = clock.elapsedTime;
    blinkShaderRef.current.uniforms.enabled.value = isInvulnerable ? 1 : 0;
    blinkShaderRef.current.uniforms.immune.value = isImmuneToViewer ? 1 : 0;
  });

  return (
    <StandardNodeMaterial
      roughness={0.86}
      colorNode={colorNode}
      emissiveNode={emissiveNode}
    />
  );
}
