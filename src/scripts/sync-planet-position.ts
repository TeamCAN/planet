import fs from 'fs';
import path from 'path';
import { planetSettings } from '@/global/constants';
import { GeoMathService } from "@/global/utils/GeoMathService";
import { fileURLToPath } from 'url';
import { glob } from 'glob';
import * as THREE from "three";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SCENES_PATTERN = path.join(__dirname, '../scenes/**/*.tsx').replace(/\\/g, '/');
const PLANET_RADIUS = planetSettings.radius;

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
    
    // Handle RigidBody positions inside PlanetObject with altitude support
    const rigidBodyRegex = /(<PlanetObject[^>]*>[\s\S]*?<RigidBody[^>]*)(position=\{)\[([-.\d\s,]+)\]([\s\S]*?<\/RigidBody>[\s\S]*?<\/PlanetObject>)/g;
    
    content = content.replace(rigidBodyRegex, (_match, before, positionProp, posStr, after) => {
      hasChanges = true;
      const coords = posStr.split(',').map(Number) as [number, number, number];
      
      const [x, y, z] = coords;
      const result = GeoMathService.toSpherical(new THREE.Vector3(x, y, z));
      
      // Extract altitude from PlanetObject
      const altitudeMatch = before.match(/altitude(?:=\{(\d+)\}|[^\s>]*)/);
      const altitude = altitudeMatch ? (altitudeMatch[1] ? parseInt(altitudeMatch[1]) : 0) : 0;
      const radius = PLANET_RADIUS + altitude;

      const [nx, ny, nz] = GeoMathService.toCartesian(result.lat, result.lon, radius).toArray();

      console.log(`📍 RigidBody Snapping (altitude=${altitude}): [${x}, ${y}, ${z}] -> [${nx}, ${ny}, ${nz}]`);

      return `${before}${positionProp}[${nx}, ${ny}, ${nz}]${after}`;
    });

    // Handle regular PlanetObject positions with altitude support
    const planetObjectRegex = /(<PlanetObject[^>]*>[\s\S]*?position=\{)\[([-.\d\s,]+)\]([\s\S]*?<\/PlanetObject>)/g;
    
    content = content.replace(planetObjectRegex, (_match, prefix, posStr, suffix) => {
      hasChanges = true;
      const coords = posStr.split(',').map(Number) as [number, number, number];
      
      const [x, y, z] = coords;
      const result = GeoMathService.toSpherical(new THREE.Vector3(x, y, z));
      
      // Extract altitude from PlanetObject
      const altitudeMatch = prefix.match(/altitude(?:=\{(\d+)\}|[^\s>]*)/);
      const altitude = altitudeMatch ? (altitudeMatch[1] ? parseInt(altitudeMatch[1]) : 0) : 0;
      const radius = PLANET_RADIUS + altitude;

      const [nx, ny, nz] = GeoMathService.toCartesian(result.lat, result.lon, radius).toArray();

      console.log(`📍 PlanetObject Snapping (altitude=${altitude}): [${x}, ${y}, ${z}] -> [${nx}, ${ny}, ${nz}]`);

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