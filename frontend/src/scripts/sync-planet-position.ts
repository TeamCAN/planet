import fs from 'fs';
import path from 'path';
import { planetSettings } from '@/features/planet/constants';
import { fileURLToPath } from 'url';
import { glob } from 'glob';
import * as THREE from "three";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SCENES_PATTERN = path.join(__dirname, '../scenes/**/*.tsx').replace(/\\/g, '/');
const PLANET_RADIUS = planetSettings.radius;
const ALTITUDE_OFFSET = 50;

// Convert a Cartesian vector to spherical coordinates (lat, lon, radius).
function toSpherical(vec: THREE.Vector3) {
  const radius = vec.length();
  const lat = Math.asin(vec.y / radius);
  const lon = Math.atan2(vec.x, vec.z);
  return { lat, lon, radius };
}

// Convert spherical coordinates back to a Cartesian vector.
function toCartesian(lat: number, lon: number, radius: number): THREE.Vector3 {
  const y = Math.sin(lat) * radius;
  const r = Math.cos(lat) * radius;
  const x = Math.sin(lon) * r;
  const z = Math.cos(lon) * r;
  return new THREE.Vector3(x, y, z);
}

// Scans scene files for hardcoded object positions and snaps them onto the
// planet surface (at PLANET_RADIUS + ALTITUDE_OFFSET) using spherical conversion.
async function syncFile() {
  const files = await glob(SCENES_PATTERN);

  if (files.length === 0) {
    console.error("대상 파일을 찾을 수 없습니다. 경로를 확인하세요:", SCENES_PATTERN);
    return;
  }

  console.log(`총 ${files.length}개의 파일을 검사합니다...`);

  files.forEach(filePath => {
    let content = fs.readFileSync(filePath, 'utf-8');
    let hasChanges = false;
    
    // Handle RigidBody positions inside PlanetObject
    const rigidBodyRegex = /(<PlanetObject[^>]*>[\s\S]*?<RigidBody[^>]*)(position=\{)\[([-.\d\s,]+)\]([\s\S]*?<\/RigidBody>[\s\S]*?<\/PlanetObject>)/g;
    
    content = content.replace(rigidBodyRegex, (_match, before, positionProp, posStr, after) => {
      hasChanges = true;
      const coords = posStr.split(',').map(Number) as [number, number, number];
      
      const [x, y, z] = coords;
      const result = toSpherical(new THREE.Vector3(x, y, z));
      
      const radius = PLANET_RADIUS + ALTITUDE_OFFSET;
      const [nx, ny, nz] = toCartesian(result.lat, result.lon, radius).toArray();

      console.log(`📍 RigidBody Snapping: [${x}, ${y}, ${z}] -> [${nx}, ${ny}, ${nz}]`);

      return `${before}${positionProp}[${nx}, ${ny}, ${nz}]${after}`;
    });

    // Handle regular PlanetObject positions
    const planetObjectRegex = /(<PlanetObject[^>]*>[\s\S]*?position=\{)\[([-.\d\s,]+)\]([\s\S]*?<\/PlanetObject>)/g;
    
    content = content.replace(planetObjectRegex, (_match, prefix, posStr, suffix) => {
      hasChanges = true;
      const coords = posStr.split(',').map(Number) as [number, number, number];
      
      const [x, y, z] = coords;
      const result = toSpherical(new THREE.Vector3(x, y, z));
      
      const radius = PLANET_RADIUS + ALTITUDE_OFFSET;
      const [nx, ny, nz] = toCartesian(result.lat, result.lon, radius).toArray();

      console.log(`📍 PlanetObject Snapping: [${x}, ${y}, ${z}] -> [${nx}, ${ny}, ${nz}]`);

      return `${prefix}[${nx}, ${ny}, ${nz}]${suffix}`;
    });

    if (hasChanges) {
      fs.writeFileSync(filePath, content);
      console.log(`✅ Updated ${filePath}`);
    } else {
      console.log(`ℹ️  No changes needed for ${filePath}`);
    }
  });

  
}

syncFile();