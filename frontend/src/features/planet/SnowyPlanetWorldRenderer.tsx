import SnowyPlanetObjects from "@/features/planet/SnowyPlanetObjects";
import SnowyPlanetRenderer from "@/features/planet/SnowyPlanetRenderer";

interface SnowyPlanetWorldRendererProps {
  physics?: boolean;
  objects?: boolean;
}

export default function SnowyPlanetWorldRenderer({
  physics = true,
  objects = true,
}: SnowyPlanetWorldRendererProps) {
  return (
    <>
      <SnowyPlanetRenderer physics={physics} />
      {objects && <SnowyPlanetObjects physics={physics} />}
    </>
  );
}
