import * as THREE from "three";

export const GeoMathService = {
  // 위경도 -> 3D 좌표
  toCartesian: (lat: number, lon: number, radius: number) => {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lon + 90) * (Math.PI / 180);
    return new THREE.Vector3(
      radius * Math.sin(phi) * Math.sin(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.cos(theta)
    );
  },

  // 3D 좌표 -> 위경도/반지름
  toSpherical: (pos: THREE.Vector3) => {
    const radius = pos.length();
    if (radius < 0.1) return { lat: 0, lon: 0, radius };
    
    const cosPhi = Math.max(-1, Math.min(1, pos.y / radius));
    const lat = 90 - (Math.acos(cosPhi) * 180) / Math.PI;
    const lon = (Math.atan2(pos.x, pos.z) * 180) / Math.PI - 90;
    
    return { lat, lon, radius };
  }
};