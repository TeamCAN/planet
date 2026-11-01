import * as THREE from 'three/webgpu';
import { harness } from './_audit-tps-performance';
import { DropItemInstances } from '../features/items/components/DropItemInstances';
import { useItemSpawnStore } from '../features/items/stores/useItemSpawnStore';
import type { SpawnedItem } from '../features/items/types';
import { SlimeFragmentRenderer } from '../features/enemy/SlimeFragmentRenderer';
import { queueSlimeFragments, clearSlimeFragments, fragmentBurst } from '../features/enemy/slimeFragmentEvents';
import { useVFXStore } from 'r3f-vfx';
import { useNetworkStore } from '../features/network/stores/useNetworkStore';
import { withViewVisualBatches } from '../features/graphic/viewVisualBatches';
import { registerSceneViewPreparation } from '../features/graphic/gpuPreparation/sceneViewPreparation';
import { prepareGameplayViews } from '../features/graphic/gpuPreparation/gameplayPreparation';

const wait = (ms:number) => new Promise(resolve=>setTimeout(resolve,ms));
export async function auditTpsEffects() {
  const drops = await harness(false); const dropResults = [];
  const viewChecks: string[] = [];
  try {
    drops.camera.position.set(0,0,0); drops.camera.lookAt(0,0,-1); drops.camera.updateMatrixWorld();
    const original = THREE.InstancedMesh.prototype.setMatrixAt;
    for (const scenario of [{name:'unmounted',count:0,z:-15,mount:false}, {name:'empty-mounted',count:0,z:-15,mount:true},
      {name:'near-64',count:64,z:-15,mount:true},{name:'far-64',count:64,z:-300,mount:true},
      {name:'near-256',count:256,z:-15,mount:true},{name:'far-256',count:256,z:-300,mount:true},
      {name:'behind-256',count:256,z:300,mount:true},{name:'hidden-256',count:256,z:-300,mount:true},{name:'empty-repeat',count:0,z:-15,mount:true}]) {
      const items:SpawnedItem[] = Array.from({length:scenario.count},(_,index)=>({id:`drop-${index}`,type:'DUMMY_DROP',
        position:[(index%16-7.5)*1.5,0,scenario.z-Math.floor(index/16)*1.5],up:[0,1,0],active:true,respawnAt:null,respawnable:false}));
      useItemSpawnStore.getState().setItems(items);
      drops.render(scenario.mount ? <group visible={scenario.name!=='hidden-256'}><DropItemInstances/></group> : null);
      await wait(200);
      let writes=0;
      THREE.InstancedMesh.prototype.setMatrixAt=function(...args){writes++; return original.apply(this,args);};
      try {
        const sample=await drops.measure('baseline',2500);
        const batches:{count:number;frustumCulled:boolean;vertices:number}[]=[];
        drops.current.scene.traverse(object=>{const mesh=object as THREE.InstancedMesh;if(mesh.isInstancedMesh)batches.push({count:mesh.count,frustumCulled:mesh.frustumCulled,vertices:mesh.geometry.getAttribute('position').count});});
        dropResults.push({scenario:scenario.name,count:scenario.count,matrixWrites:writes,batches,...sample});
        console.info('drop audit',scenario.name,sample.cpuMeanMs);
      } finally {THREE.InstancedMesh.prototype.setMatrixAt=original;}
    }
    const items: SpawnedItem[] = [
      {id:'front-xp',type:'DUMMY_DROP',position:[0,0,-20],up:[0,1,0],active:true,respawnAt:null,respawnable:false},
      {id:'rear-grenade',type:'GRENADE_PACK',position:[0,0,20],up:[0,1,0],active:true,respawnAt:null,respawnable:false},
    ];
    useItemSpawnStore.getState().setItems(items);
    drops.render(<DropItemInstances/>); await wait(200);
    drops.current.advance(await new Promise<number>(resolve=>requestAnimationFrame(resolve))/1000);
    const meshes: THREE.InstancedMesh[]=[];
    drops.current.scene.traverse(object=>{const mesh=object as THREE.InstancedMesh;if(mesh.isInstancedMesh)meshes.push(mesh);});
    const counts=()=>meshes.map(mesh=>mesh.count).join(',');
    if(counts()!=='1,1,0,0,0')throw new Error(`Unexpected main drop counts: ${counts()}`);
    const rear=new THREE.PerspectiveCamera(75,1.5,.1,2000);rear.rotation.y=Math.PI;
    for(const fail of [false,true]){
      try{withViewVisualBatches(rear,()=>{
        if(counts()!=='0,0,1,1,1')throw new Error(`Rear-only grenade missing: ${counts()}`);
        if(fail)throw new Error('expected mirror failure');
      });}catch(error){if(!(error instanceof Error)||error.message!=='expected mirror failure')throw error;}
      if(counts()!=='1,1,0,0,0')throw new Error('Main drop data not restored');
      const matrix=new THREE.Matrix4();meshes[0].getMatrixAt(0,matrix);
      if(Math.abs(matrix.elements[14]+20)>.01)throw new Error('Main matrix data not restored');
    }
    if(useItemSpawnStore.getState().items!==items)throw new Error('Visual culling changed authoritative items');
    viewChecks.push('main XP and rear-only grenade rendered independently; main matrices/counts restored on success/failure; authoritative state unchanged');
    for(const fail of [false,true]){
      let compiled=false;
      const unregister=registerSceneViewPreparation(drops.current.scene,async()=>{},async()=>{
        if(meshes.some(mesh=>mesh.count===0))throw new Error('Preparation skipped an empty item material');
        compiled=true;if(fail)throw new Error('expected compile failure');
      });
      try{await prepareGameplayViews(drops.current.scene,drops.camera,op=>op(),()=>false);}
      catch(error){if(!(error instanceof Error)||error.message!=='expected compile failure')throw error;}
      finally{unregister();}
      if(!compiled||counts()!=='1,1,0,0,0')throw new Error('Preparation failed to restore empty batch counts');
    }
    viewChecks.push('all five item materials prepared even with zero active instances; counts restored on success/failure');
  } finally {await drops.close();useItemSpawnStore.getState().reset();}
  const vfx=await harness(false);const fragmentResults=[];
  const oldNetwork=useNetworkStore.getState();
  useNetworkStore.setState({roomId:'audit-effects',connectionState:'connected'});
  try {
    vfx.camera.position.set(0,501,0);vfx.camera.lookAt(0,501,-1);vfx.camera.updateMatrixWorld();
    vfx.render(<SlimeFragmentRenderer/>);
    const started=performance.now();
    while ((!useVFXStore.getState().getParticles('slime-fragments-normal')||!useVFXStore.getState().getParticles('slime-fragments-elite'))&&performance.now()-started<15000){vfx.current.advance(await new Promise<number>(resolve=>requestAnimationFrame(resolve))/1000);await wait(20);}
    if(!useVFXStore.getState().getParticles('slime-fragments-normal')||!useVFXStore.getState().getParticles('slime-fragments-elite'))throw new Error('Slime systems not ready');
    for(const scenario of [{name:'idle',hits:0,far:false,filter:false},{name:'near-60-hits',hits:60,far:false,filter:false},
      {name:'far-60-hits',hits:60,far:true,filter:false},{name:'far-filtered',hits:60,far:true,filter:true},
      {name:'far-repeat',hits:60,far:true,filter:false},{name:'idle-repeat',hits:0,far:false,filter:false}]){
      clearSlimeFragments();for(const name of ['slime-fragments-normal','slime-fragments-elite'])useVFXStore.getState().clear(name);
      let queued=0,requestedParticles=0;
      const timer=setInterval(()=>{
        if(!scenario.hits)return;
        const event={position:{x:(queued%5-2)*2,y:scenario.far?-501:501,z:scenario.far?0:-15},direction:{x:0,y:1,z:0},elite:queued%5===0,weapon:'RIFLE',killed:queued%10===0};
        queued++;
        if(scenario.filter&&scenario.far)return;
        requestedParticles+=fragmentBurst({...event,receivedAt:performance.now()}).count;
        queueSlimeFragments(event);
      },1000/Math.max(1,scenario.hits));
      try {const sample=await vfx.measure('baseline',3000);fragmentResults.push({scenario:scenario.name,hitsQueued:queued,requestedParticles,...sample});console.info('fragment audit',scenario.name,sample.cpuMeanMs);}
      finally {clearInterval(timer);}
    }
  } finally {await vfx.close();clearSlimeFragments();useNetworkStore.setState({roomId:oldNetwork.roomId,connectionState:oldNetwork.connectionState});}
  return {capturedAt:new Date().toISOString(),backend:'webgpu',size:[960,640],drops:dropResults,viewChecks,fragments:fragmentResults,
    limitations:['Isolated production components, no accounts/transport/session changes; not full TPS FPS.',
      'Hit FX use a synthetic 60-hit/sec workload, not a measurement of the user session hit rate.',
      'Drop matrix counts include short warm-up; samples include normal frame callbacks and empty-scene rendering.']};
}
