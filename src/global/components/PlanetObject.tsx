import { useEffect, useRef } from "react";
import { useWorld } from "koota/react";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { PlanetTransform } from "@/core/traits/PlanetTransform";
import * as THREE from "three";
import { planetSettings } from "@/global/constants";
import { GeoMathService } from "../utils/GeoMathService";

export function PlanetObject({ lat, lon, altitude = 5, children }: any) {
  const world = useWorld();
  const ref = useRef<THREE.Group>(null!);
  const entity = useRef<any>(null);
  
  const lastPropLat = useRef(lat);
  const lastPropLon = useRef(lon);

  useEffect(() => {
    const target = ref.current.children[0];
    if (!target || !world) return;

    let startLat = lat;
    let startLon = lon;

    if (startLat === undefined || startLon === undefined) {
      const result = GeoMathService.toSpherical(target.position);
      startLat = result.lat;
      startLon = result.lon;
    } else {
      const pos = GeoMathService.toCartesian(startLat, startLon, planetSettings.radius + altitude);
      target.position.copy(pos);
    }

    entity.current = world.spawn(
      ThreeRef(target),
      PlanetTransform({ lat: startLat, lon: startLon, altitude })
    );

    return () => { if (entity.current) world.remove(entity.current); };
  }, [world, children]);

  useEffect(() => {
    if (!entity.current || !world) return;

    const isLatChanged = lat !== undefined && lat !== lastPropLat.current;
    const isLonChanged = lon !== undefined && lon !== lastPropLon.current;

    if (isLatChanged || isLonChanged) {
      world.set(entity.current, PlanetTransform({ 
        lat: lat ?? 0, 
        lon: lon ?? 0, 
        altitude 
      }));
      
      lastPropLat.current = lat;
      lastPropLon.current = lon;
    }
  }, [lat, lon, altitude, world]);

  return <group ref={ref}>{children}</group>;
}