// Build an isolated browser fixture using the production snow/trail materials.
// Open the printed HTML path in a browser; data-result reports the pixel check.
import { build } from 'esbuild';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const source = `
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { SnowSurfaceMaterial } from '@/features/graphic/materials/SnowSurfaceMaterial';
import { createSnowTrailSurfaceMaterial } from '@/features/snowball/createSnowTrailSurfaceMaterial';
import { SnowDepthField } from '@/features/planet/snow/depth/SnowDepthField';
async function run() {
  const renderer = new WebGPURenderer({forceWebGL:true, antialias:true});
  await renderer.init(); renderer.setSize(720,480); renderer.setClearColor('#b7d6e5');
  document.body.appendChild(renderer.domElement);
  const size=128, bytes=new Uint8Array(size*size);
  bytes.fill(255);
  const depth=new THREE.DataTexture(bytes,size,size,THREE.RedFormat);
  depth.minFilter=depth.magFilter=THREE.LinearFilter;depth.needsUpdate=true;
  SnowDepthField.snowDepthNode.value=depth;
  SnowDepthField.snowCamVPUniform.value.makeScale(1/4,1/4,1/600);
  const scene=new THREE.Scene(); scene.add(new THREE.AmbientLight(0xffffff,.6));
  const sun=new THREE.DirectionalLight(0xffffff,1);sun.position.set(-4,-2,505);scene.add(sun);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  const camera=new THREE.PerspectiveCamera(43,720/480,.1,100);
  camera.position.set(7,-10,505);camera.lookAt(0,0,500.4);
  const geo=new THREE.PlaneGeometry(8,8,160,160);geo.translate(0,0,500);
  geo.setAttribute('aSnowable',new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(1),1));
  const snow=new THREE.Mesh(geo,new SnowSurfaceMaterial({snowColor:'#edf4f7'}));scene.add(snow);
  const strip=new THREE.PlaneGeometry(2.2,8,16,160);strip.translate(0,0,500.012);
  const n=strip.attributes.position.count;
  strip.setAttribute('aSnowable',new THREE.BufferAttribute(new Float32Array(n).fill(1),1));
  strip.setAttribute('color',new THREE.BufferAttribute(new Float32Array(n*4).fill(1),4));
  const ink=new Uint8Array(64*4);
  for(let x=0;x<64;x++) {const a=Math.abs(x/63*2-1);ink.set([214,227,239,Math.round(120*(1-THREE.MathUtils.smoothstep(a,.6,1)))],x*4);}
  const map=new THREE.DataTexture(ink,64,1);map.colorSpace=THREE.SRGBColorSpace;map.needsUpdate=true;
  const trail=new THREE.Mesh(strip,createSnowTrailSurfaceMaterial(map));trail.renderOrder=2;scene.add(trail);
  const target=new THREE.RenderTarget(128,128,{type:THREE.UnsignedByteType});
  async function sample(){renderer.setRenderTarget(target);renderer.render(scene,camera);
    const values=await renderer.readRenderTargetPixelsAsync(target,0,0,128,128);
    renderer.backend.state.bindFramebuffer(renderer.backend.gl.FRAMEBUFFER,null);
    return Array.from(values);}
  await renderer.compileAsync(scene,camera);await sample();
  const flat=await sample();
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const d=Math.abs((x+.5)/size*8-4)/1.25;
    bytes[y*size+x]=Math.round(255*THREE.MathUtils.smoothstep(d,.3,1));
  }
  depth.needsUpdate=true;const carved=await sample();
  const changed=carved.filter((v,i)=>v!==flat[i]).length;
  if(changed<100)throw new Error('Groove did not change the low-angle rendered surface: '+changed);
  if(renderer.backend.gl.getError()!==0)throw new Error('WebGL error');
  renderer.setRenderTarget(null);renderer.render(scene,camera);
  document.body.dataset.result='PASS low-angle groove and overlay; changed channels='+changed;
  document.body.dataset.ready='true';
}
run().catch(e=>{document.body.textContent='FAIL '+e.stack;});
`;
const result = await build({ stdin: { contents: source, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, format: 'esm', write: false });
const folder = await mkdtemp(join(tmpdir(), 'planet-snow-groove-'));
const file = join(folder, 'preview.html');
await writeFile(file, '<!doctype html><body style="margin:0"><script type="module">'
    + result.outputFiles[0].text + '</script></body>', 'utf8');
console.log(file);
