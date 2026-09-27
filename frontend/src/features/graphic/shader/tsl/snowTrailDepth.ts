import { Fn, modelWorldMatrix, positionLocal, step, uniform, vec4 } from 'three/tsl';
import { SnowDepthField } from '@/features/planet/snow/depth/SnowDepthField';

/** Shared vertex-stage lookup keeps the snow shell and trail shading at the same height. */
export function createSnowTrailDepthNode() {
    const snowCamVP = uniform(SnowDepthField.snowCamVPUniform.value);
    return Fn(() => {
        const worldPosition = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
        const clip = snowCamVP.mul(vec4(worldPosition, 1));
        const uv = clip.xy.div(clip.w).mul(0.5).add(0.5);
        const inside = step(0, uv.x).mul(step(uv.x, 1))
            .mul(step(0, uv.y)).mul(step(uv.y, 1));
        return inside.mix(1, SnowDepthField.snowDepthNode.sample(uv).r).clamp(0, 1);
    })();
}
