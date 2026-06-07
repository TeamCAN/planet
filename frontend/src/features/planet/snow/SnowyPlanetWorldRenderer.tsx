import SnowyPlanetObjects from "./SnowyPlanetObjects";
import SnowyPlanetRenderer from "./SnowyPlanetRenderer";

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
