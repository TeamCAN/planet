import { useMemo } from 'react';
import * as THREE from 'three';
import { planetSettings } from '@/features/planet/constants';
import { GROUND_WEATHER_REGIONS, type GroundWeatherRegion } from './groundWeatherConfig';
import { WeatherType } from './types';
import { useGroundWeatherStore } from './useGroundWeatherStore';

const REGION_SURFACE_RADIUS = planetSettings.radius + 18;
const REGION_SEGMENTS = 32;
const positiveZ = new THREE.Vector3(0, 0, 1);

function createRegionGeometry(regionRadius: number) {
  const geometry = new THREE.CircleGeometry(regionRadius, REGION_SEGMENTS);
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const y = position.getY(index);
    const tangentDistance = Math.hypot(x, y);
    if (tangentDistance < 0.0001) {
      position.setXYZ(index, 0, 0, REGION_SURFACE_RADIUS);
      continue;
    }
    const angle = tangentDistance / planetSettings.radius;
    const curvedRadius = Math.sin(angle) * REGION_SURFACE_RADIUS;
    position.setXYZ(
      index,
      x / tangentDistance * curvedRadius,
      y / tangentDistance * curvedRadius,
      Math.cos(angle) * REGION_SURFACE_RADIUS,
    );
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function getRegionColor(weather: GroundWeatherRegion['weather']) {
  if (weather === WeatherType.Blizzard) return '#ef4fff';
  if (weather === WeatherType.HeavySnow) return '#ff9f43';
  return '#44d9ff';
}

function WeatherRegionMarker({ region }: { region: GroundWeatherRegion }) {
  const geometry = useMemo(() => createRegionGeometry(region.radius), [region.radius]);
  const quaternion = useMemo(() => new THREE.Quaternion().setFromUnitVectors(
    positiveZ,
    new THREE.Vector3().fromArray(region.direction).normalize(),
  ), [region.direction]);

  return (
    <mesh geometry={geometry} quaternion={quaternion} renderOrder={4}>
      <meshBasicMaterial
        color={getRegionColor(region.weather)}
        transparent
        opacity={0.28}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

export default function GroundWeatherRegions() {
  const testRegions = useGroundWeatherStore((state) => state.testRegions);
  const regions = [...GROUND_WEATHER_REGIONS, ...testRegions];
  return regions.map((region) => (
    <WeatherRegionMarker key={region.id} region={region} />
  ));
}
