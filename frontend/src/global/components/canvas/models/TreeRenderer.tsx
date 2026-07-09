import { useLoader } from '@react-three/fiber';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { TextureLoader } from 'three';
import * as THREE from 'three';
import { PlanetObject, type PlanetProps } from '@/global/components/canvas/helpers/PlanetObject';


interface TreeProps{
  type: string
}

// Loads a winter tree FBX model of the given type along with its texture, and renders its meshes.
const Tree = ({type}: {type: string}) => {
  const fbx = useLoader(FBXLoader, `/assets/models/tree/Tree_Winter_${type}.fbx`);
  const texture = useLoader(TextureLoader, '/assets/textures/tree/T_Tree_winter.png');

  // Extract only mesh children from the loaded FBX scene graph.
  const meshes = fbx.children.filter((child) => child instanceof THREE.Mesh) as THREE.Mesh[];

  return(
    <group scale={ 0.04 }>
      {meshes.map((mesh, index) => (
        <mesh
          key={index}
          geometry={mesh.geometry}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={texture}
            map-flipY={true}
          />
        </mesh>
      ))}
    </group>
  )
};

// Places a Tree on a planet at the given position/altitude using PlanetObject for surface alignment.
export function TreeRenderer({position, altitude=-1, physics, type} : TreeProps & PlanetProps){

  return (
    <PlanetObject position={position} altitude={altitude} physics={physics}>
      <Tree type={type}/>
    </PlanetObject>
  );
}
