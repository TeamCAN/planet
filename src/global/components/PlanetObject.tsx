import { useEffect, useRef } from "react";
import { useWorld } from "koota/react";
import { ThreeRef } from "@/core/traits/ThreeRef";
import { PlanetTransform } from "@/core/traits/PlanetTransform";
import * as THREE from "three";
import { planetSettings } from "@/global/constants";
import { updatePlanetSnapSystem } from "@/core/systems/updatePlanetSnapSystem";
import { GeoMathService } from "../utils/GeoMathService";


export function PlanetObject({ lat, lon, altitude = 0, children}: any) {
  const world = useWorld();
  const ref = useRef<THREE.Group>(null!);
  const entity = useRef<any>(null);
  const rigidBodyRef = useRef<any>(null);
  
  useEffect(() => {
    const target = ref.current.children[0];
    if (!target || !world) return;
    
    let startLat = lat;
    let startLon = lon;

    if (startLat === undefined || startLon === undefined) {
      const result = GeoMathService.toSpherical(target.position);
      startLat = result.lat;
      startLon = result.lon;
    }

    entity.current = world.spawn(
      ThreeRef(target),
      PlanetTransform({ lat: startLat, lon: startLon, altitude })
    );


    return () => { if (entity.current) world.remove(entity.current); updatePlanetSnapSystem(world, planetSettings.radius);};
  }, [world, children]);

  const modifiedChildren = children.type && children.type.name === 'RigidBody' 
  ? { ...children, ref: rigidBodyRef }
  : children;

return <group ref={ref}>{modifiedChildren}</group>;
}