import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { Bloom, ChromaticAberration, EffectComposer, ToneMapping, Vignette, DepthOfField } from '@react-three/postprocessing';
import { useMemo } from 'react';
import DashSpeedLinesEffect from '@/features/graphic/postprocessing/DashSpeedLinesEffect';
import DashRadialBlurEffect from '@/features/graphic/postprocessing/DashRadialBlurEffect';
import { cameraSettings } from '@/features/camera/constants';
import { snowballSettings } from '@/features/snowball/constants';

const DEFAULT_FOCUS_DISTANCE =
  cameraSettings.initialDistance +
  snowballSettings.initialRadius * cameraSettings.radiusDistanceMultiplier;

// Wraps the R3F EffectComposer with bloom/vignette/chromatic-aberration
// effects, adjusting intensity by mode (e.g. 'snowy') and camera state.
export default function PostProcessingManager({mode = 'default', intensity = 1}) {
  const isUnderWater = useCameraStore((state) => state.isUnderWater);
  const isDebugCamera = useCameraStore((state) => state.isDebugCamera);

  // Effect parameters per visual mode; recomputed only when mode changes.
  const config = useMemo(() => {
    switch (mode) {
      case 'snowy':
        return { bloom: 0.01, vignette: 0.5, noise: 0.08, toneMapping: false };
      default:
        return { bloom: 0.5, vignette: 0.3, noise: 0.02, toneMapping: false };
    }
  }, [mode]);

  return (
    <EffectComposer>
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

      {/* Underwater-only effects: vignette + chromatic aberration for a submerged look */}
      <>
        {isUnderWater && (
          <>
            <Vignette eskil={false} offset={config.vignette} darkness={0.4} />
            <ChromaticAberration offset={[0.002, 0.002]} />
          </>
        )}
      </>
      {/* <SSAO samples={8} radius={3} intensity={1.5} luminanceInfluence={0.9} /> */}
      {/* Optional tone mapping, enabled per mode config */}
      <>{config.toneMapping && <ToneMapping adaptive />}</>
    </EffectComposer>
  )
}
