import { useLoader } from '@react-three/fiber';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { TextureLoader } from 'three';
import * as THREE from 'three';
import { PlanetObject, type PlanetProps } from '@/global/components/canvas/helpers/PlanetObject';
import { ShadowCaster } from '@/features/shadow/ShadowCaster';

interface TreeProps{
  type: string
}

const Tree = ({type}: {type: string}) => {
  const fbx = useLoader(FBXLoader, `/assets/models/tree/Tree_Winter_${type}.fbx`);
  const texture = useLoader(TextureLoader, '/assets/textures/tree/T_Tree_winter.png');

  const meshes = fbx.children.filter((child) => child instanceof THREE.Mesh) as THREE.Mesh[];

  return(
    <group scale={ 0.04 }>
      {meshes.map((mesh, index) => (
        <>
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
          <ShadowCaster
            type='static'
            lightPosition={[0, 550, 0]}
          />
        </>
      ))}
    </group>
  )
};

export function TreeRenderer({position, altitude=-1, type} : TreeProps & PlanetProps){

  return (
    <PlanetObject position={position} altitude={altitude}>
      <Tree type={type}/>
    </PlanetObject>
  );
}