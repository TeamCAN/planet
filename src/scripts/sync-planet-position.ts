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
    const regex = /(<PlanetObject>[\s\S]*?position=\{)\[([-.\d\s,]+)\]([\s\S]*?<\/PlanetObject>)/g;

    const newContent = content.replace(regex, (_match, start, posStr, end) => {
      const coords = posStr.split(',').map(Number) as [number, number, number];
      
      const [x, y, z] = coords;
      const result = GeoMathService.toSpherical(new THREE.Vector3(x, y, z));

      const [nx, ny, nz] = GeoMathService.toCartesian(result.lat, result.lon, PLANET_RADIUS).toArray();

      console.log(`📍 Snapping: [${x}, ${y}, ${z}] -> [${nx}, ${ny}, ${nz}]`);

      return `${start}[${nx}, ${ny}, ${nz}]${end}`;
    });

    fs.writeFileSync(filePath, newContent);
    console.log('✅ All PlanetObjects have been snapped to the surface!');
  });

  
}

syncFile();