import BoxRenderer from "@/common/components/BoxRenderer";
import PhysicsLoop from "@/common/lifecycles/PhysicsLoop";

export default function Game() {
  return <>
    <PhysicsLoop />
    <BoxRenderer />
    <mesh position={[0, -1, 0]} receiveShadow>
      <planeGeometry args={[10, 10]}/>
      <meshStandardMaterial color={"#ddd"} side={2}/>
    </mesh>
    <ambientLight color={"white"} intensity={Math.PI / 3}/>
  </>
}