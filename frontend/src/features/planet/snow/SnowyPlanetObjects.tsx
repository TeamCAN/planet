import { PlanetObject } from "@/global/components/canvas/helpers/PlanetObject";
import { TreeRenderer } from "@/global/components/canvas/models/TreeRenderer";
import * as THREE from "three";

interface SnowyPlanetObjectsProps {
  physics?: boolean;
}

// Placeholder set of decorative/test objects (a sphere, a box, and a tree) fixed to points on the snowy planet surface
export default function SnowyPlanetObjects({ physics = true }: SnowyPlanetObjectsProps) {
  return (
    <group>
      {/* Test sphere object anchored above the planet surface */}
      <PlanetObject physics={physics} position={[13.19, 542.94, 17.15]} altitude={15}>
        <mesh castShadow receiveShadow visible>
          <sphereGeometry args={[5]} />
          <meshStandardMaterial color="red" />
        </mesh>
      </PlanetObject>

      {/* Test box object anchored close to the planet surface */}
      <PlanetObject physics={physics} altitude={0.5} position={[41.38, 531.87, -39.14]}>
        <mesh receiveShadow castShadow>
          <boxGeometry />
          <meshStandardMaterial color="#ddd" side={THREE.DoubleSide} />
        </mesh>
      </PlanetObject>

      <TreeRenderer physics={physics} type="005" position={[-9.09, 538.85, -1.27]} />
    </group>
  );
}
