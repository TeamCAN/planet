import SnowyPlanetObjects from "./SnowyPlanetObjects";
import SnowyPlanetRenderer from "./SnowyPlanetRenderer";
import { Environment } from "@react-three/drei";
import { planetSettings } from '@/features/planet/constants';
import { PlanetCullingRoot } from '@/features/planet/culling/PlanetCullingRoot';
import { SnowAtmosphere } from './SnowAtmosphere';

const PLANET_OCCLUDER_RADIUS = planetSettings.radius + planetSettings.seaLevel;

interface SnowyPlanetWorldRendererProps {
  physics?: boolean;
  objects?: boolean;
}

// Top-level composition of the snowy planet scene: terrain, decorative objects, and skybox environment
export default function SnowyPlanetWorldRenderer({
  physics = true,
  objects = true,
}: SnowyPlanetWorldRendererProps) {
  return (
    <>
      <PlanetCullingRoot occluderRadius={PLANET_OCCLUDER_RADIUS}>
        <SnowyPlanetRenderer physics={physics} />
        {objects && <SnowyPlanetObjects />}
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
