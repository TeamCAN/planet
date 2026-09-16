import type * as THREE from "three";

export type TimeOfDay = "night" | "dawn" | "day" | "dusk";

export interface TimeSystemConfig {
  dayDuration: number;
  orbitRadius: number;
  orbitAxis: THREE.Vector3Tuple;
  initialAngle: number;
  moonOrbitAxis: THREE.Vector3Tuple;
  moonInitialAngle: number;
  dawnStartAngle: number;
  dayStartAngle: number;
}

export interface TimeState {
  phase: TimeOfDay;
  solarElevation: number;
  orbitProgress: number;
  isRising: boolean;
}

export interface TimeLightState {
  position: THREE.Vector3;
  target: THREE.Vector3;
  direction: THREE.Vector3;
  sunPosition: THREE.Vector3;
  moonPosition: THREE.Vector3;
  sunVisibility: number;
  moonVisibility: number;
  starVisibility: number;
  moonElevation: number;
  color: THREE.Color;
  intensity: number;
}
