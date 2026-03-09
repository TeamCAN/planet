import { Bloom, Autofocus, EffectComposer, Noise, ToneMapping } from '@react-three/postprocessing';
import { useMemo } from 'react';

export default function PostProcessingManager({mode = 'default', intensity = 1}) {
  const config = useMemo(() => {
    switch (mode) {
      case 'snowy':
        return { bloom: 0.4, vignette: 0.5, noise: 0.08, toneMapping: true };
      default:
        return { bloom: 0.5, vignette: 0.3, noise: 0.02, toneMapping: false };
    }
  }, [mode]);

  return (
    <EffectComposer enableNormalPass={true}>
      <Bloom 
        intensity={config.bloom * intensity} 
        luminanceThreshold={0.5} 
        mipmapBlur 
      />
      {/* <Vignette eskil={false} offset={config.vignette} darkness={0.4} /> */}
      <Noise opacity={config.noise} />
      <>{config.toneMapping && <ToneMapping adaptive />}</>
    </EffectComposer>
  )
}