import { useCameraStore } from '@/features/camera/stores/useCameraStore';
import { Bloom, ChromaticAberration, ColorAverage, EffectComposer, Noise, ToneMapping, Vignette, SSAO, HueSaturation } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { useMemo } from 'react';

export default function PostProcessingManager({mode = 'default', intensity = 1}) {
  const cameraStore = useCameraStore();

  const config = useMemo(() => {
    switch (mode) {
      case 'snowy':
        return { bloom: 0.01, vignette: 0.5, noise: 0.08, toneMapping: false };
      default:
        return { bloom: 0.5, vignette: 0.3, noise: 0.02, toneMapping: false };
    }
  }, [mode]);

  return (
    <EffectComposer enableNormalPass={true}>
      <Bloom 
        intensity={config.bloom * intensity} 
        luminanceThreshold={0.1} 
        mipmapBlur 
      />
      {/* <Noise opacity={config.noise} /> */}

      <>
        {cameraStore.isUnderWater && (
          <>
            <Vignette eskil={false} offset={config.vignette} darkness={0.4} />
            {/* <ColorAverage 
              blendFunction={BlendFunction.COLOR_DODGE}
            /> */}
            <ChromaticAberration offset={[0.002, 0.002]} />
          </>
        )}
      </>
      {/* <SSAO samples={8} radius={3} intensity={1.5} luminanceInfluence={0.9} /> */}
      <>{config.toneMapping && <ToneMapping adaptive />}</>
    </EffectComposer>
  )
}