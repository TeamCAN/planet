import { planetSettings } from './constants';

const Water = () => {

  return (
    <>
      <mesh receiveShadow>
        <sphereGeometry args={[planetSettings.radius - 15, 64, 64]} />
        <meshStandardMaterial transparent={true} opacity={0.5} color={"#05C3DD"} side={0} />
      </mesh>
    </>
  );
};

export default function WaterRenderer() {
  return <Water />;
}