import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { Bloom, EffectComposer, ToneMapping, DepthOfField } from '@react-three/postprocessing';
import { useContext, useEffect, useMemo } from 'react';
import DashSpeedLinesEffect from '@/features/graphic/postprocessing/DashSpeedLinesEffect';
import DashRadialBlurEffect from '@/features/graphic/postprocessing/DashRadialBlurEffect';
import { cameraSettings } from '@/features/camera/constants';
import { snowballSettings } from '@/features/snowball/constants';
import ToonOutlineEffect from '@/features/graphic/toon/ToonOutlineEffect';
import { LevaContext } from '@/global/components/canvas/helpers/LevaContext';
import { toonUniforms } from '@/features/graphic/toon/toonUniforms';

const DEFAULT_FOCUS_DISTANCE =
  cameraSettings.initialDistance +
  snowballSettings.initialRadius * cameraSettings.radiusDistanceMultiplier;

// 모드와 카메라 상태에 맞춘 블룸 및 심도 효과 구성
export default function PostProcessingManager({mode = 'default', intensity = 1}) {
  const isDebugCamera = useCameraStore((state) => state.isDebugCamera);
  const { toon } = useContext(LevaContext);

  useEffect(() => {
    toonUniforms.outlineColor.value.set(toon.outlineColor);
    toonUniforms.outlineStrength.value = toon.outlineStrength;
    toonUniforms.outlineThreshold.value = toon.outlineThreshold;
    toonUniforms.outlineThickness.value = toon.outlineThickness;
  }, [toon.outlineColor, toon.outlineStrength, toon.outlineThreshold, toon.outlineThickness]);

  // 시각 모드가 바뀔 때만 효과 설정 재계산
  const config = useMemo(() => {
    switch (mode) {
      case 'snowy':
        return { bloom: 0.01, noise: 0.08, toneMapping: false };
      default:
        return { bloom: 0.5, noise: 0.02, toneMapping: false };
    }
  }, [mode]);

  return (
    <EffectComposer>
      <>{toon.enabled && toon.outline && <ToonOutlineEffect />}</>
      <DashRadialBlurEffect />
      <DashSpeedLinesEffect />
      <>{!isDebugCamera && 
        (<DepthOfField
          worldFocusDistance={DEFAULT_FOCUS_DISTANCE}
          worldFocusRange={300}
          bokehScale={2.5}
        />)}
      </>
      <Bloom 
        intensity={config.bloom * intensity} 
        luminanceThreshold={0.1} 
        mipmapBlur 
      />
      {/* <Noise opacity={config.noise} /> */}

      {/* <SSAO samples={8} radius={3} intensity={1.5} luminanceInfluence={0.9} /> */}
      {/* Optional tone mapping, enabled per mode config */}
      <>{config.toneMapping && <ToneMapping adaptive />}</>
    </EffectComposer>
  )
}
