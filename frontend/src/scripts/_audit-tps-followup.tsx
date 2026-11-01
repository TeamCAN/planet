import * as THREE from 'three/webgpu';
import { harness } from './_audit-tps-performance';
import { sampleEmberElevation } from '../features/planet/ember/emberTerrain';
import { DropItemInstances } from '../features/items/components/DropItemInstances';
import { useItemSpawnStore } from '../features/items/stores/useItemSpawnStore';
import { queueItemServerState, resetServerSnapshots } from '../features/network/networkEventQueue';
import { processItemServerStateSystem } from '../features/items/systems/processItemServerStateSystem';
import type { ItemServerState } from '../features/network/types';

export async function auditTpsFollowup() {
  const map=await harness(true);const focus=[];
  try {
    const up=new THREE.Vector3(504,94,34).normalize(), forward=new THREE.Vector3(0,0,-1).projectOnPlane(up).normalize();
    const terrain=up.clone().multiplyScalar(500+sampleEmberElevation(up.x,up.y,up.z));
    map.camera.position.copy(terrain).addScaledVector(up,5).addScaledVector(forward,-8);map.camera.up.copy(up);
    map.camera.lookAt(terrain.clone().addScaledVector(forward,28));map.camera.updateMatrixWorld();
    for(let n=0;n<300;n++)map.current.advance(await new Promise<number>(resolve=>requestAnimationFrame(resolve))/1000);
    for(const mode of ['baseline','no-vegetation','baseline','no-shadows','baseline']){
      const sample=await map.measure(mode,4000);focus.push(sample);console.info('map follow-up',mode,sample.cpuMeanMs);
    }
  }finally{await map.close();}
  const drops=await harness(false);const snapshots=[];
  try{
    drops.camera.lookAt(0,0,-1);drops.camera.updateMatrixWorld();
    drops.render(<DropItemInstances/>);
    const payload:ItemServerState[]=Array.from({length:256},(_,index)=>({id:`snapshot-${index}`,itemType:'DUMMY_DROP',
      position:{x:(index%16-7.5)*1.5,y:0,z:-300-Math.floor(index/16)*1.5},up:{x:0,y:1,z:0},active:true}));
    const original=THREE.InstancedMesh.prototype.setColorAt;
    for(const refresh of [false,true,false]){
      queueItemServerState(payload);processItemServerStateSystem();
      const first=useItemSpawnStore.getState().items[0];
      let calls=0,packets=0,dispatchMs=0;
      THREE.InstancedMesh.prototype.setColorAt=function(...args){calls++;return original.apply(this,args);};
      const timer=refresh?setInterval(()=>{const at=performance.now();queueItemServerState(payload);processItemServerStateSystem();dispatchMs+=performance.now()-at;packets++;},50):undefined;
      try{
        const sample=await drops.measure('baseline',3500);
        snapshots.push({refresh20Hz:refresh,packets,dispatchMs,colorWrites:calls,firstItemIdentityPreserved:first===useItemSpawnStore.getState().items[0],...sample});
        console.info('snapshot follow-up',refresh,sample.cpuMeanMs,calls);
      }finally{clearInterval(timer);THREE.InstancedMesh.prototype.setColorAt=original;}
    }
  }finally{await drops.close();useItemSpawnStore.getState().reset();resetServerSnapshots();}
  return{capturedAt:new Date().toISOString(),focus,snapshots,limitations:['High-settings isolated WebGPU fixtures; not full TPS FPS.',
    'Repeated map baselines address drift in the first audit. Render omissions are not equivalent to a complete feature optimization.',
    '256 unchanged item snapshots at 20 Hz is a synthetic upper-bound update stream; actual server item updates are dirty-state driven.']};
}
