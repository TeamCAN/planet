import { planetSettings } from "@/features/planet/constants";

export default function EmberPlanetScene() {
  return (
    <>
      <color attach="background" args={["#120906"]} />
      <ambientLight intensity={0.7} color="#ffd1a1" />
      <directionalLight position={[700, 900, 500]} intensity={2.5} color="#ffb36b" />
      <pointLight position={[-280, 180, -320]} intensity={2} color="#ff5d2c" />
      <mesh>
        <sphereGeometry args={[planetSettings.radius, 96, 96]} />
        <meshStandardMaterial color="#8f3923" roughness={0.9} metalness={0.02} />
      </mesh>
      <mesh scale={1.018}>
        <sphereGeometry args={[planetSettings.radius, 96, 96]} />
        <meshStandardMaterial color="#ffd1a1" transparent opacity={0.08} depthWrite={false} />
      </mesh>
    </>
  );
}
