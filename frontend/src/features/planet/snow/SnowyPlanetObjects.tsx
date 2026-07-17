import ProceduralPlanetObjects from '@/features/planet/objects/ProceduralPlanetObjects';

interface SnowyPlanetObjectsProps {
  physics?: boolean;
}

// Placeholder set of decorative/test objects (a sphere, a box, and a tree) fixed to points on the snowy planet surface
export default function SnowyPlanetObjects({ physics = true }: SnowyPlanetObjectsProps) {
  return <ProceduralPlanetObjects physics={physics} />;
}
