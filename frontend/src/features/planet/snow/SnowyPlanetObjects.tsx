import ProceduralPlanetObjects from '@/features/planet/objects/ProceduralPlanetObjects';

interface SnowyPlanetObjectsProps {
  physics?: boolean;
}

export default function SnowyPlanetObjects({ physics = true }: SnowyPlanetObjectsProps) {
  return <ProceduralPlanetObjects physics={physics} />;
}
