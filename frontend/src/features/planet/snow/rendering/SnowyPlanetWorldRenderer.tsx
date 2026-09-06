import { memo, useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import SnowyPlanetObjects from "./SnowyPlanetObjects";
import SnowyPlanetRenderer from "./SnowyPlanetRenderer";
import { Environment } from "@react-three/drei";
import { planetSettings } from '@/features/planet/constants';
import { PlanetCullingRoot } from '@/features/planet/culling/PlanetCullingRoot';
import { SnowAtmosphere } from './SnowAtmosphere';
import {
  VEGETATION_RENDER_LAYER,
  WATER_DEPTH_EXCLUDED_LAYER,
} from '@/features/planet/renderLayers';

const PLANET_OCCLUDER_RADIUS = planetSettings.radius + planetSettings.seaLevel;

interface SnowyPlanetWorldRendererProps {
  physics?: boolean;
  objects?: boolean;
  icePlates?: boolean;
  physicsAnchor?: readonly [number, number, number];
  treeScaleMultiplier?: number;
  treeDensity?: number;
  treeClusterStrength?: number;
  treeVariantMix?: 'default' | 'miniature';
  bushScaleMultiplier?: number;
  bushDensity?: number;
  rockScaleMultiplier?: number;
  rockDensity?: number;
  objectZoneStrength?: number;
}

function EnablePlanetRenderLayers() {
  const camera = useThree((state) => state.camera);

  useLayoutEffect(() => {
    camera.layers.enable(VEGETATION_RENDER_LAYER);
    camera.layers.enable(WATER_DEPTH_EXCLUDED_LAYER);
  }, [camera]);

  return null;
}

// Top-level composition of the snowy planet scene: terrain, decorative objects, and skybox environment
function SnowyPlanetWorldRenderer({
  physics = true,
  objects = true,
  icePlates = physics,
  physicsAnchor,
  treeScaleMultiplier = 1,
  treeDensity = 1,
  treeClusterStrength = 0,
  treeVariantMix = 'default',
  bushScaleMultiplier = 1,
  bushDensity = 1,
  rockScaleMultiplier = 1,
  rockDensity = 1,
  objectZoneStrength = 0,
}: SnowyPlanetWorldRendererProps) {
  return (
    <>
      <EnablePlanetRenderLayers />
      <PlanetCullingRoot occluderRadius={PLANET_OCCLUDER_RADIUS}>
        <SnowyPlanetRenderer
          physics={physics}
          icePlates={icePlates}
          physicsAnchor={physicsAnchor}
        />
        {objects && (
          <SnowyPlanetObjects
            treeScaleMultiplier={treeScaleMultiplier}
            treeDensity={treeDensity}
            treeClusterStrength={treeClusterStrength}
            treeVariantMix={treeVariantMix}
            bushScaleMultiplier={bushScaleMultiplier}
            bushDensity={bushDensity}
            rockScaleMultiplier={rockScaleMultiplier}
            rockDensity={rockDensity}
            objectZoneStrength={objectZoneStrength}
          />
        )}
      </PlanetCullingRoot>
      {physics && <SnowAtmosphere />}
      {physics && <Environment
        files={[
          '/assets/textures/skybox/px.png', // +X (오른쪽)
          '/assets/textures/skybox/nx.png', // -X (왼쪽)
          '/assets/textures/skybox/py.png', // +Y (위)
          '/assets/textures/skybox/ny.png', // -Y (아래)
          '/assets/textures/skybox/pz.png', // +Z (앞)
          '/assets/textures/skybox/nz.png', // -Z (뒤)
        ]}
      />}
    </>
  );
}

export default memo(SnowyPlanetWorldRenderer);
