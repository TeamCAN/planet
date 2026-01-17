import BoxRenderer from "@/common/components/BoxRenderer";
import GroundRenderer from "@/common/components/GroundRenderer";
import { Physics } from '@react-three/rapier';

export default function Game() {
  return <>
    <Physics gravity={[0, -9.81, 0]}>
      <BoxRenderer />
      <GroundRenderer />
    </Physics>
    <mesh position={[0, -1, -10]} receiveShadow>
      <planeGeometry args={[10, 10]}/>
      <meshStandardMaterial color={"#ddd"} side={2}/>
    </mesh>
    <ambientLight color={"white"} intensity={3}/>
  </>
}