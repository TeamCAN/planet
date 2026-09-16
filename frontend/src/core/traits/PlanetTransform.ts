import { trait } from "koota";

// Marks an entity to be snapped to a planet's surface at the given altitude (see updatePlanetSnapSystem)
export const PlanetTransform = trait({
  altitude: 10,
});