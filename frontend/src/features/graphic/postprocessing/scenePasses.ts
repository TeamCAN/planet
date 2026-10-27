import type { Camera, Scene } from 'three';
import { NoColorSpace, RedFormat, UnsignedByteType } from 'three';
import { mrt, output as sceneOutput, pass, vec4 } from 'three/tsl';
import { CLOUD_MASK_OUTPUT } from '@/features/cloud/cloudMask';
import { celestialVisualScene } from '@/features/time/celestialScene';

export function createScenePasses(scene: Scene, camera: Camera, celestialEffectsActive: boolean) {
    const scenePass = pass(scene, camera);
    if (celestialEffectsActive) {
      const cloudMask = scenePass.getTexture(CLOUD_MASK_OUTPUT);
      cloudMask.format = RedFormat; cloudMask.type = UnsignedByteType; cloudMask.colorSpace = NoColorSpace;
      scenePass.setMRT(mrt({ output: sceneOutput, [CLOUD_MASK_OUTPUT]: vec4(0) }));
    }
    const celestialPass = celestialEffectsActive ? pass(celestialVisualScene, camera, { depthBuffer: false }) : null;
    if (celestialPass) { celestialPass.setResolutionScale(0.75); celestialPass.renderTarget.depthTexture = null; }
    let users = 0, retired = false;
    const dispose = () => { scenePass.dispose(); celestialPass?.dispose(); };
    return { scenePass, celestialPass,
      activate: () => { retired = false; },
      retire: () => { retired = true; if (!users) dispose(); },
      acquire: () => { users++; },
      release: () => { users--; if (retired && !users) dispose(); },
    };
}
