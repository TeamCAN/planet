import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const origin = process.env.AUDIT_ORIGIN ?? 'http://127.0.0.1:3011';
const backend = process.argv.includes('--webgpu') ? 'webgpu' : 'webgl';
const snowStutter = process.argv.includes('--snow');
const respawns = Number(process.env.AUDIT_RESPAWNS ?? (backend === 'webgpu' ? 3 : 20));
const artifactName = `tps-gameplay-${backend}${process.env.AUDIT_REPORT_TAG ? '-' + process.env.AUDIT_REPORT_TAG : ''}`;
const artifactDirectory = resolve(process.env.AUDIT_ARTIFACT_DIRECTORY ?? '../docs/performance');
const reportPath = resolve(artifactDirectory, `${artifactName}.json`);
const profile = await mkdtemp(join(tmpdir(), 'planet-gameplay-audit-'));
const server = createServer(); await new Promise(yes => server.listen(0, '127.0.0.1', yes));
const port = server.address().port; await new Promise(yes => server.close(yes));
const chrome = spawn(process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
 '--headless=new', '--enable-unsafe-webgpu', '--no-first-run', '--no-default-browser-check',
 '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(yes => setTimeout(yes, ms));
const bridge = '/src/scripts/_test-tps-gameplay-bridge.ts';
const report = { capturedAt: new Date().toISOString(), actualGameplay: true, server: 'local isolated RTDB namespace', backend, viewport: [960, 640], passed: [], respawns: [], cycles: [], errors: [], screenshots: [], limitations: ['Development build and headless browser; timings are not a production/device performance baseline.'] };
class CDP {
 constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = new Map(); ws.onclose = () => { for (const task of this.pending.values()) { clearTimeout(task.timer); task.no(new Error('CDP connection closed')); } this.pending.clear(); }; ws.onmessage = event => {
  const message = JSON.parse(event.data); if (message.id) { const task = this.pending.get(message.id); if (!task) return; this.pending.delete(message.id); clearTimeout(task.timer); message.error ? task.no(new Error(JSON.stringify(message.error))) : task.yes(message.result); }
  else this.handlers.get(message.method)?.(message.params);
 }; }
 static async connect(url) { const ws = new WebSocket(url); await new Promise((yes,no)=>{ws.onopen=yes;ws.onerror=no;}); return new CDP(ws); }
 send(method, params = {}, timeoutMs = 150000) { return new Promise((yes,no)=>{const id=++this.id;const timer=setTimeout(()=>{this.pending.delete(id);no(new Error(`CDP timeout: ${method}`));},timeoutMs);this.pending.set(id,{yes,no,timer});this.ws.send(JSON.stringify({id,method,params}));}); }
 async evaluate(expression) { const result=await this.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,timeout:120000});if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description??JSON.stringify(result.exceptionDetails));return result.result.value; }
 close(){this.ws.close();}
}
let browser; const pages=[];
async function invoke(page, name, ...args) { return page.evaluate(`import(${JSON.stringify(bridge)}).then(m=>m[${JSON.stringify(name)}](...${JSON.stringify(args)}))`); }
async function wait(page, expression, label, timeout = 120000) {
 const started=performance.now();let last;
 while(performance.now()-started<timeout){last=await page.evaluate(expression);if(last)return performance.now()-started;await sleep(400);}
 throw new Error(`Timed out waiting for ${label}: ${JSON.stringify(await invoke(page,'snapshot'))}`);
}
async function snapshot(page){return invoke(page,'snapshot');}
const snapshotExpression = `import(${JSON.stringify(bridge)}).then(m=>m.snapshot())`;
async function waitState(page, condition, label, timeout){return wait(page,`${snapshotExpression}.then(s=>${condition})`,label,timeout);}
async function click(page, selector){
 await wait(page,`(()=>{const b=document.querySelector(${JSON.stringify(selector)});return !!b&&!b.disabled&&!b.closest('[inert]')})()`,`button ${selector}`);
 await page.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`);
 await wait(page,`(()=>{const b=document.querySelector(${JSON.stringify(selector)});const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`,`uncovered button ${selector}`);
 const point=await page.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await page.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
 await page.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
}
async function newPlayer(name){
 const {browserContextId}=await browser.send('Target.createBrowserContext');
 const {targetId}=await browser.send('Target.createTarget',{url:'about:blank',browserContextId,newWindow:true});
 const wsURL=`ws://127.0.0.1:${port}/devtools/page/${targetId}`;
 const page=await CDP.connect(wsURL);page.contextId=browserContextId;page.targetId=targetId;page.exceptions=[];page.rtts=[];pages.push(page);
 const probes=new Map();
 page.handlers.set('Network.webSocketFrameSent',p=>{const text=p.response.payloadData;const match=/^42(\d+)\[/.exec(text);if(match&&text.includes('network:activityProbe'))probes.set(`${p.requestId}:${match[1]}`,p.timestamp);});
 page.handlers.set('Network.webSocketFrameReceived',p=>{const match=/^43(\d+)\[/.exec(p.response.payloadData);if(!match)return;const key=`${p.requestId}:${match[1]}`;const sent=probes.get(key);if(sent!==undefined){page.rtts.push((p.timestamp-sent)*1000);probes.delete(key);}});
 page.handlers.set('Runtime.exceptionThrown',p=>page.exceptions.push(p.exceptionDetails.exception?.description??p.exceptionDetails.text));
 await page.send('Runtime.enable');await page.send('Page.enable');await page.send('Network.enable');
 await page.send('Emulation.setDeviceMetricsOverride',{width:960,height:640,deviceScaleFactor:1,mobile:false});
 await page.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await page.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__auditConsole=[];const original=console.error;console.error=(...args)=>{window.__auditConsole.push({expected:!!window.__auditInjectingFailure&&args.some(a=>String(a).includes('[PlayerRenderer] Player collider was not ready')),text:args.map(a=>a?.stack??String(a)).join(' ')});original(...args)};`});
 await page.send('Page.navigate',{url:`${origin}/?renderer=${backend}${process.argv.includes('--no-skidmarks')?'&skidmarks=off':''}`});
 await wait(page,`!!document.querySelector('.es__guest button')`,'entry guest button');
 await click(page,'.es__guest button');
 await wait(page,`!!document.querySelector('input[type="text"]')`,'nickname form');
 await page.evaluate(`(()=>{const i=document.querySelector('input[type="text"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(name)});i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await page.evaluate(`document.querySelector('form').requestSubmit()`);
 await waitState(page,`s.scene==='PLANET_SELECT'&&s.preview&&s.network==='connected'`,'online selection');
 console.log(`${name}: actual server connected, selection ready`);
 return page;
}
async function enter(page, index=1){
 await waitState(page,`s.scene==='PLANET_SELECT'&&s.preview&&s.returnPhase==='idle'`,'selection interactive');
 const before=await snapshot(page);if(before.selected!==index){await click(page,index===1?'[aria-label="Next planet"]':'[aria-label="Previous planet"]');await waitState(page,`s.selected===${index}`,'planet preview');}
 const start=performance.now();await click(page,'.ps .ui-btn--primary');
 const ready=`s.scene==='${index===1?'EMBER_PLANET':'PLANET'}'&&s.spawn==='ready'&&s.revealed&&!s.frozen`;
 await wait(page,`${snapshotExpression}.then(s=>(${ready})||document.body.innerText.includes('Planet entry failed. Please try again.'))`,'live planet or recoverable landing failure');
 if(await page.evaluate(`document.body.innerText.includes('Planet entry failed. Please try again.')`)){
  const errors=await page.evaluate('window.__auditConsole??[]');
  assert(errors.some(e=>e.text.includes('Landing preparation timed out')),'Only the bounded landing timeout is recoverable here');
  console.log('Cold landing deadline reached; waiting for real resources before retry');
  await wait(page,`Promise.all([import('/src/scenes/stores/useEntryUiStore.ts'),import('/src/features/spawn/stores/useSpawnStore.ts')]).then(([e,s])=>e.useEntryUiStore.getState().resourcesReady&&!!s.useSpawnStore.getState().landingCamera)`,'late landing resources',120000);
  await click(page,'.ps .ui-btn--primary');
  await waitState(page,ready,'landing retry ready');
  report.recoveredLandingTimeouts=(report.recoveredLandingTimeouts??0)+1;
  report.passed.push('cold Snow landing deadline shows a retryable error; retry enters the live planet');
 }
 const state=await snapshot(page);assert.equal(state.renderer,backend==='webgl'?'webgl2':'webgpu');assert.equal(state.controllers,1);
 return {ms:performance.now()-start,state};
}
async function joinLiveRoom(page, room){
  if((await snapshot(page)).room!==room){
   await page.evaluate(`import(${JSON.stringify(bridge)}).then(m=>m.actions().scene.getState().setCurrentScene('SESSION_SELECT'))`);
   await wait(page,`!!document.querySelector('#session-id')`,'explicit room join');
   await page.evaluate(`(()=>{const i=document.querySelector('#session-id');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(room)});i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
   await sleep(150);await page.evaluate(`document.querySelector('#session-id').parentElement.querySelector('button').click()`);
   await waitState(page,`s.room===${JSON.stringify(room)}&&s.initialSync`,'same live room membership');
   await page.evaluate(`import(${JSON.stringify(bridge)}).then(m=>m.actions().scene.getState().setCurrentScene('PLANET_SELECT'))`);
  }
}
async function die(page){await invoke(page,'die');await waitState(page,`s.death==='dead'`,'death');await wait(page,`!!document.querySelector('.player-death-overlay__respawn')&&!document.querySelector('.player-death-overlay__respawn').disabled`,'death controls');}
async function returnToSelection(page){await die(page);await click(page,'.player-death-overlay__leave');await waitState(page,`s.scene==='PLANET_SELECT'&&s.preview&&s.returnPhase==='idle'`,'return to selection');assert.equal(await page.evaluate(`document.querySelector('.ps .ui-btn--primary').disabled`),false);}
async function wasmMemory(page, label){
 const prototype=await page.send('Runtime.evaluate',{expression:'WebAssembly.Memory.prototype',returnByValue:false});
 const queried=await page.send('Runtime.queryObjects',{prototypeObjectId:prototype.result.objectId,objectGroup:'audit-wasm'});
 const result=await page.send('Runtime.callFunctionOn',{objectId:queried.objects.objectId,functionDeclaration:'function(){return this.map(memory=>memory.buffer.byteLength)}',returnByValue:true});
 await page.send('Runtime.releaseObjectGroup',{objectGroup:'audit-wasm'});
 await page.send('Runtime.releaseObject',{objectId:prototype.result.objectId});
 return {label,bytes:result.result.value,totalBytes:result.result.value.reduce((sum,n)=>sum+n,0)};
}
async function screenshot(page,name){const result=await page.send('Page.captureScreenshot',{format:'png'});const file=resolve(artifactDirectory,`${artifactName}-${name}.png`);await writeFile(file,Buffer.from(result.data,'base64'));report.screenshots.push(file.split(/[\\/]/).at(-1));}
async function measure(page,label,seconds=5){
 const values=await page.evaluate(`new Promise(resolve=>{const values=[];let previous=performance.now(),end=previous+${seconds*1000};function sample(now){values.push(now-previous);previous=now;if(now<end)requestAnimationFrame(sample);else resolve(values)}requestAnimationFrame(sample)})`);
 const sorted=values.filter(n=>n>0).sort((a,b)=>a-b),pick=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))];
 return {label,frames:sorted.length,medianMs:pick(.5),p95Ms:pick(.95),p99Ms:pick(.99),context:await snapshot(page)};
}
async function profileStutter(page) {
 report.server='Existing local development backend; temporary guest';
 await page.evaluate(`(async()=>{
  const [bridge,profiler,renderer,browser,fiber,weapon,loading]=await Promise.all([
   import('${bridge}'),import('/src/global/utils/cpuFrameProfiler.ts'),import('/src/global/utils/rendererCpuProfiler.ts'),
   import('/src/global/utils/browserCpuObserver.ts'),import('/node_modules/.vite/deps/@react-three_fiber.js'),
   import('/src/features/weapon/stores/useWeaponInputStore.ts'),import('/src/features/ui/stores/useLoadingStore.ts')]);
  const state=bridge.getGameplayRenderState();
  profiler.setCpuFrameProfilerActive(true);
  const cleanups=[renderer.installRendererCpuProfiler(state.gl,state.scene,()=>state.get().camera),browser.observeBrowserCpu(),
   fiber.addEffect(()=>profiler.beginCpuFrame()),fiber.addAfterEffect(()=>profiler.finishCpuFrame())];
  const samples=[],markers=[],slowDraws=[],pipelines=[],gpuFences=[],longFrames=[],longTasks=[],gpuCalls=[],reactMeasures=[];let previous=performance.now(),running=true;
  const originalMeasure=performance.measure;
  performance.measure=function(...args){const at=performance.now();try{return originalMeasure.apply(this,args)}finally{
   const ms=performance.now()-at,detail=args[1]?.detail?.devtools,properties=detail?.properties;
   if((ms>=2||properties?.length>1000||detail?.tooltipText==='IcePlateResidency')&&reactMeasures.length<2000)reactMeasures.push({at,ms,name:args[0],component:detail?.tooltipText,properties:properties?.length,head:properties?.slice(0,6),tail:properties?.slice(-2)});
  }};cleanups.push(()=>{performance.measure=originalMeasure});
  for(const type of ['longtask','long-animation-frame'])if(PerformanceObserver.supportedEntryTypes.includes(type)){
   const observer=new PerformanceObserver(list=>{for(const entry of list.getEntries()){
    const target=type==='longtask'?longTasks:longFrames;if(target.length>=10000)continue;
    target.push({at:entry.startTime,ms:entry.duration,blockingMs:entry.blockingDuration,
     scripts:entry.scripts?.map(script=>({at:script.startTime,ms:script.duration,invoker:script.invoker,url:script.sourceURL,fn:script.sourceFunctionName,position:script.sourceCharPosition}))});
   }});observer.observe({type,buffered:false});cleanups.push(()=>observer.disconnect());
  }
  const queue=state.gl.backend.device?.queue;
  if(queue)for(const name of ['writeBuffer','submit']){
   const original=queue[name];queue[name]=function(...args){const at=performance.now();try{return original.apply(this,args)}finally{
    const ms=performance.now()-at;if(ms>=2&&gpuCalls.length<10000)gpuCalls.push({at,ms,name,bytes:name==='writeBuffer'?(args[4]??args[2]?.byteLength):undefined});
   }};cleanups.push(()=>{queue[name]=original});
  }
  cleanups.push(loading.useLoadingStore.subscribe((state,previous)=>{
   if(state.isWorldRevealActive&&!previous.isWorldRevealActive)markers.push({label:'world reveal started',at:performance.now()});
   if(state.isTransitionComplete&&!previous.isTransitionComplete)markers.push({label:'gameplay visibility released',at:performance.now()});
  }));
  const originalDraw=state.gl.renderObject;
  state.gl.renderObject=function(...args){const at=performance.now();try{return originalDraw.apply(this,args)}finally{
   const ms=performance.now()-at;if(ms>=3&&slowDraws.length<10000&&bridge.actions().scene.getState().currentScene!=='PLANET_SELECT'){const [object,,camera,,material]=args;const path=[];for(let node=object;node&&path.length<9;node=node.parent)path.unshift(node.name||node.type);
   slowDraws.push({at,ms,object:path.join('/'),uuid:object.uuid,camera:camera.name||camera.type,material:material.type,materialUuid:material.uuid,version:material.version})}}};
  const backend=state.gl.backend,originalPipeline=backend.createRenderPipeline;
  const identities=new WeakMap();let nextIdentity=0;const identity=object=>{if(!object)return null;if(!identities.has(object))identities.set(object,++nextIdentity);return identities.get(object)};
  const sourceIds=new Map(),shaderSources=[];const shader=code=>{if(!sourceIds.has(code)){sourceIds.set(code,shaderSources.length);shaderSources.push(code)}return sourceIds.get(code)};
  backend.createRenderPipeline=function(draw,...args){const at=performance.now();try{return originalPipeline.call(this,draw,...args)}finally{
   if(pipelines.length<3000)pipelines.push({at,ms:performance.now()-at,object:draw.object.name||draw.object.type,path:(()=>{const path=[];for(let node=draw.object;node;node=node.parent)path.unshift(node.name||node.type);return path.join('/')})(),uuid:draw.object.uuid,camera:draw.camera.name||draw.camera.type,cameraId:draw.camera.id,material:draw.material.type,materialUuid:draw.material.uuid,
    scenePhase:bridge.actions().scene.getState().currentScene,context:draw.context?.id,fog:identity(draw.scene.fog),environment:draw.scene.environment?.uuid,
    materialKey:draw.getMaterialCacheKey(),dynamicKey:draw.getDynamicCacheKey(),lightsKey:draw.lightsNode.getCacheKey(true),
    fogNode:draw._nodes.getFogNode(draw.scene)?.id,environmentNode:draw._nodes.getEnvironmentNode(draw.scene)?.id,
    vertexShader:shader(draw.pipeline.vertexProgram.code),fragmentShader:shader(draw.pipeline.fragmentProgram.code),backendKey:backend.getRenderCacheKey(draw),
    lights:draw.lightsNode.getLights().map(light=>({id:light.id,name:light.name||light.type,shadow:light.castShadow}))})}};
  const fenceTimer=setInterval(()=>{const device=backend.device;if(!device)return;const at=performance.now();device.queue.onSubmittedWorkDone().then(()=>{if(running)gpuFences.push({at,ms:performance.now()-at})})},500);
  function sample(now){samples.push({at:now,deltaMs:now-previous});previous=now;if(running)requestAnimationFrame(sample)}requestAnimationFrame(sample);
  window.__stutter={mark(label){const snapshot=bridge.snapshot();markers.push({label,at:performance.now(),death:snapshot.death,position:snapshot.position})},weapon:weapon.useWeaponInputStore,
   finish(){running=false;clearInterval(fenceTimer);state.gl.renderObject=originalDraw;backend.createRenderPipeline=originalPipeline;const capture=profiler.readCpuProfileCapture({snapshot:bridge.snapshot(),markers});cleanups.forEach(fn=>fn());profiler.setCpuFrameProfilerActive(false);return {capture,samples,markers,slowDraws,pipelines,gpuFences,shaderSources,longFrames,longTasks,gpuCalls,reactMeasures}}};
 })()`);
 report.v8CpuProfiler=!process.argv.includes('--no-js-profiler');
 if(report.v8CpuProfiler){await page.send('Profiler.enable'); await page.send('Profiler.setSamplingInterval',{interval:1000}); await page.send('Profiler.start');}
 await page.send('Performance.enable');
 const clockBefore=await page.evaluate('performance.now()');
 const clockMetrics=await page.send('Performance.getMetrics');
 const clockAfter=await page.evaluate('performance.now()');
 report.cpuClockSync={pageBeforeMs:clockBefore,pageAfterMs:clockAfter,monotonicMs:clockMetrics.metrics.find(metric=>metric.name==='Timestamp').value*1000};
 const first=await enter(page,snowStutter?0:1);report.initialEntryMs=first.ms;
 report.planet=snowStutter?'Snow':'Ember';
 if(snowStutter) report.skidmarks=!process.argv.includes('--no-skidmarks');
 await page.evaluate(`window.__stutter.mark('gameplay revealed')`);
 console.log(`Stutter profile: live ${report.planet} entered; sampling first use`);
 await sleep(3500);
 if((await snapshot(page)).death==='dead'){
  await click(page,'.player-death-overlay__respawn');
  await waitState(page,`s.death==='alive'&&s.spawn==='ready'&&!s.frozen`,'live respawn for weapon inputs');
  await page.evaluate(`window.__stutter.mark('respawn ready before weapon inputs')`);
 }
 if(snowStutter&&process.argv.includes('--snow-soak')){
  const cycles=Number(process.env.AUDIT_SOAK_CYCLES??8);
  report.scenario='Snow recurring movement/dash/idle; '+cycles+' cycles';
  await page.evaluate(`import('/src/features/player/stores/useCharacterInputStore.ts').then(m=>{window.__snowInputs=m.useCharacterInputStore})`);
  for(let cycle=0;cycle<cycles;cycle++){
   if((await snapshot(page)).death==='dead'){
    await page.evaluate(`window.__stutter.mark('soak respawn requested')`);await click(page,'.player-death-overlay__respawn');
    await waitState(page,`s.death==='alive'&&s.spawn==='ready'&&!s.frozen`,'Snow soak respawn');
    await page.evaluate(`window.__stutter.mark('soak respawn ready')`);
   }
   for(const [label,inputs,duration] of [['forward',{forward:true,right:false,boost:false},4000],['dash',{boost:true},350],['strafe',{forward:false,right:true,boost:false},4000],['idle',{forward:false,right:false,boost:false},3000]]){
    await page.evaluate(`window.__stutter.mark(${JSON.stringify('cycle '+cycle+' '+label)});window.__snowInputs.getState().setInputs(${JSON.stringify(inputs)})`);
    await sleep(duration);
   }
   console.log('Snow soak cycle '+(cycle+1)+'/'+cycles+' completed');
  }
 }else if(snowStutter){
  await page.evaluate(`import('/src/features/player/stores/useCharacterInputStore.ts').then(m=>{window.__snowInputs=m.useCharacterInputStore;window.__stutter.mark('first movement');m.useCharacterInputStore.getState().setInputs({forward:true})})`);
  await sleep(5000);
  await page.evaluate(`window.__stutter.mark('first boost');window.__snowInputs.getState().setInputs({boost:true})`);await sleep(1800);
  await page.evaluate(`window.__stutter.mark('first jump');window.__snowInputs.getState().setInputs({boost:false,up:true})`);await sleep(300);
  await page.evaluate(`window.__snowInputs.getState().setInputs({forward:false,up:false});window.__stutter.mark('movement stopped')`);
  report.snowVisuals={beforeRespawn:await invoke(page,'snowVisualSnapshot'),playerBefore:await snapshot(page)};
  if(process.argv.includes('--snow-weather')){
   await page.evaluate(`import('/src/features/weather/useGroundWeatherStore.ts').then(m=>{window.__snowWeather=m.useGroundWeatherStore;window.__snowWeatherBefore={...m.useGroundWeatherStore.getState()};window.__stutter.mark('first blizzard');m.useGroundWeatherStore.getState().setControls('blizzard',false,false)})`);
   await sleep(25000);
   await page.evaluate(`window.__stutter.mark('weather restored');const before=window.__snowWeatherBefore;window.__snowWeather.getState().setControls(before.manualWeather,before.groundWeather,before.showWeatherAreas)`);
  }
  await sleep(15000);
  await page.evaluate(`window.__stutter.mark('respawn requested')`);await die(page);
  await click(page,'.player-death-overlay__respawn');
  await waitState(page,`s.death==='alive'&&s.spawn==='ready'&&!s.frozen`,'Snow respawn');
  report.snowVisuals.afterRespawn=await invoke(page,'snowVisualSnapshot');
  report.snowVisuals.playerAfter=await snapshot(page);
  if(process.argv.includes('--assert-snow-retained')){
   const {beforeRespawn:before,afterRespawn:after,playerBefore,playerAfter}=report.snowVisuals;
   assert.equal(playerAfter.model,playerBefore.model,'Snow respawn retains player model');
   assert.deepEqual(playerAfter.materials,playerBefore.materials,'Snow respawn retains player materials');
   assert.equal(playerAfter.controllers,1,'Snow respawn has exactly one controller');
   assert.equal(playerAfter.bodyColliderEnabled,true,'Snow respawn enables player collision');
   assert.equal(after.snowballs.length,1,'Snow respawn has exactly one local snowball');
   assert.equal(after.snowballs[0].body,before.snowballs[0].body,'Snow respawn retains snowball rigid body');
   assert.notEqual(after.snowballs[0].id,before.snowballs[0].id,'Snow respawn starts a new snowball life');
   assert.equal(after.snowballs[0].enabled,true,'Snow respawn enables snowball body');
   const initialScore=await page.evaluate(`import('/src/features/snowball/score.ts').then(m=>m.INITIAL_SNOWBALL_SCORE)`);
   assert.equal(after.snowballs[0].score,initialScore,'Snow respawn resets initial score');
   if(before.trail){
    assert.equal(after.trail.mesh,before.trail.mesh,'Snow respawn retains trail mesh');
    assert.equal(after.trail.geometry,before.trail.geometry,'Snow respawn retains trail buffers');
    assert.equal(after.trail.material,before.trail.material,'Snow respawn retains trail material');
    assert.equal(after.trail.count,0,'Snow respawn clears old tracks');
   }
  }
  await page.evaluate(`window.__stutter.mark('respawn ready')`);
  await sleep(8000);
 }else for(const id of ['GRENADE','RIFLE','GRENADE']) {
  await page.evaluate(`window.__stutter.mark(${JSON.stringify(id+' selected')});window.__stutter.weapon.getState().requestWeaponSwitch(${JSON.stringify(id)})`);
  await sleep(500);
  await page.evaluate(`window.__stutter.mark('aim down');window.__stutter.weapon.getState().setAimHeld(true)`);await sleep(1000);
  await page.evaluate(`window.__stutter.mark('trigger down');window.__stutter.weapon.getState().pressTrigger()`);await sleep(700);
  await page.evaluate(`window.__stutter.weapon.getState().release();window.__stutter.mark('trigger released')`);await sleep(1800);
 }
 await sleep(5000);
 await page.evaluate(`window.__stutter.mark('gameplay sampling complete')`);
 const capture=await page.evaluate(`window.__stutter.finish()`);
 const {profile}=report.v8CpuProfiler?await page.send('Profiler.stop'):{profile:null};
 const revealed=capture.markers.find(marker=>marker.label==='gameplay visibility released')?.at
  ??capture.markers.find(marker=>marker.label==='gameplay revealed')?.at??Infinity;
 const frames=capture.capture.frames.filter(frame=>frame.startedAt>=revealed);
 const events=capture.capture.events.filter(event=>event.startedAt>=revealed);
 report.stutter={markers:capture.markers,final:await snapshot(page),
  slowDraws:capture.slowDraws.sort((a,b)=>b.ms-a.ms).slice(0,30),
  pipelines:capture.pipelines.filter(event=>event.at>=revealed-5000).sort((a,b)=>b.ms-a.ms).slice(0,30),
  gpuFences:capture.gpuFences.sort((a,b)=>b.ms-a.ms).slice(0,15),
  slowFrames:capture.samples.filter(frame=>frame.at>=revealed&&frame.deltaMs>=50).sort((a,b)=>b.deltaMs-a.deltaMs).slice(0,30),
  slowCpuFrames:frames.sort((a,b)=>b.cpuMs-a.cpuMs).slice(0,15),
  slowTasks:events.filter(event=>event.elapsedMs>=10).sort((a,b)=>b.elapsedMs-a.elapsedMs).slice(0,40)};
 if(profile)await writeFile(resolve(artifactDirectory,`${artifactName}-cpu.cpuprofile`),JSON.stringify(profile));
 await writeFile(resolve(artifactDirectory,`${artifactName}-capture.json`),JSON.stringify(capture));
 report.errors.push(...page.exceptions.map(text=>({text})));
 report.success=report.errors.length===0;
 console.log(JSON.stringify({entryMs:report.initialEntryMs,markers:report.stutter.markers,slowFrames:report.stutter.slowFrames.slice(0,8),livePipelines:capture.pipelines.filter(event=>event.at>=revealed).length,final:report.stutter.final.death},null,2));
}
try{
 await mkdir(artifactDirectory,{recursive:true});
 let version;for(let i=0;i<100;i++){try{version=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();break;}catch{await sleep(200);}}
 if(!version)throw new Error('Chrome failed to start');report.browser=version.Browser;browser=await CDP.connect(version.webSocketDebuggerUrl);
 const primary=await newPlayer('AuditPrimary');
 if(process.argv.includes('--stutter')) {
  await profileStutter(primary);
 } else {
 const first=await enter(primary);report.initialEntryMs=first.ms;report.passed.push('real guest authentication, automatic room join and TPS entry');

 if(process.argv.includes('--extended')){
  if((await snapshot(primary)).death==='dead'){
   await die(primary);await click(primary,'.player-death-overlay__respawn');
   await waitState(primary,`s.death==='alive'&&s.spawn==='ready'&&!s.frozen`,'fresh life before menu');
  }
  await primary.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await primary.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await wait(primary,`!!document.querySelector('[aria-label="게임 메뉴"]')`,'actual ESC menu',15000);console.log('Native ESC menu opened');
  primary.handlers.set('Page.javascriptDialogOpening',()=>{void primary.send('Page.handleJavaScriptDialog',{accept:true});});
  await primary.evaluate(`[...document.querySelectorAll('[aria-label="게임 메뉴"] button')].find(b=>b.textContent==='리스폰하기').click()`);
  await die(primary);await click(primary,'.player-death-overlay__respawn');
  await waitState(primary,`s.death==='alive'&&s.spawn==='ready'&&!s.frozen`,'settings respawn');console.log('Settings respawn completed');
  assert.equal(await primary.evaluate(`!!document.querySelector('[aria-label="게임 메뉴"]')`),false,'Settings must not reopen after respawn');
  await click(primary,'.settings-resume');
  const pointerLocked=await primary.evaluate(`!!document.pointerLockElement`);
  report.pointerLock={granted:pointerLocked};
  if(pointerLocked){
   await waitState(primary,`s.captureMovement&&!s.menuOpen&&s.activityAllowed&&s.colliderReady`,'input ownership after resume',15000);
   await primary.send('Page.bringToFront');
   await sleep(300);
   const beforeMove=await snapshot(primary);
   await primary.send('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87});await sleep(150);
   report.pointerLock.heldInput=await snapshot(primary);
   console.log('Held movement:',JSON.stringify(report.pointerLock.heldInput));
   await sleep(500);
   await primary.send('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
   const afterMove=await snapshot(primary);
   const moved=Math.hypot(afterMove.position.x-beforeMove.position.x,afterMove.position.y-beforeMove.position.y,afterMove.position.z-beforeMove.position.z);
   report.pointerLock.movementDistance=moved;assert.equal(report.pointerLock.heldInput.forwardInput,true,'Trusted W must reach the character input store');assert(moved>.01,'Native keyboard movement must work after menu respawn');
   report.passed.push('trusted ESC opens real settings, settings respawn clears menu, trusted resume grants pointer lock and keyboard movement works');
  }else report.limitations.push('Headless Pointer Lock was not granted; physical desktop permission flow still needs checking.');
 }

 await screenshot(primary,'initial');report.wasmMemory=[await wasmMemory(primary,'initial entry')];
 await primary.send('Runtime.addBinding',{name:'__tpsAuditCheckpoint'});
 primary.handlers.set('Runtime.bindingCalled',event=>{
  if(event.name!=='__tpsAuditCheckpoint')return;
  const checkpoint=JSON.parse(event.payload);report.respawns.push(checkpoint);
  if(checkpoint.iteration%5===0)console.log(`Respawn ${checkpoint.iteration}/${respawns}: one controller, model/materials preserved`);
 });
 const soak=await primary.send('Runtime.evaluate',{expression:`(async()=>{
  const m=await import(${JSON.stringify(bridge)});const items=[];
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const until=async(check,label)=>{const started=performance.now();while(!check()){if(performance.now()-started>30000)throw new Error('Timed out: '+label);await pause(50)}};
  for(let i=0;i<${respawns};i++){
   m.die();
   await until(()=>{const b=document.querySelector('.player-death-overlay__respawn');return b&&!b.disabled},'death controls');
   const before=m.snapshot(),start=performance.now();document.querySelector('.player-death-overlay__respawn').click();
   await until(()=>{const s=m.snapshot();return s.death==='alive'&&!s.pendingRespawn&&s.spawn==='ready'&&!s.frozen},'server-approved respawn');
   const after=m.snapshot();
   if(after.model!==before.model||JSON.stringify(after.materials)!==JSON.stringify(before.materials))throw new Error('Model/material remounted');
   if(after.controllers!==1||after.bodyColliderEnabled!==true)throw new Error('Character collider/controller state invalid');
   await pause(300);const grounded=m.snapshot();
   if(grounded.death==='alive'&&Math.hypot(grounded.position.x,grounded.position.y,grounded.position.z)<450)throw new Error('Respawn fell inside terrain');
   const item={iteration:i+1,readyMs:performance.now()-start,controllers:after.controllers,bodies:after.bodies,colliders:after.colliders,heapBytes:after.heapBytes};
   items.push(item);window.__tpsAuditCheckpoint(JSON.stringify(item));
  }
  return items;
 })()`,awaitPromise:true,returnByValue:true,timeout:900000},930000);
 if(soak.exceptionDetails)throw new Error(soak.exceptionDetails.exception?.description??JSON.stringify(soak.exceptionDetails));
 report.respawns=soak.result.value;
 report.respawnClock='Browser performance.now(); death button DOM click; real server approval';
 report.wasmMemory.push(await wasmMemory(primary,`after ${respawns} respawns`));
 report.passed.push(`${respawns} real server-approved respawns; persistent model/materials; one live character controller`);
 for(let cycle=0;cycle<2;cycle++){
  await returnToSelection(primary);const returned=await snapshot(primary);const again=await enter(primary);report.cycles.push({cycle:cycle+1,selectionInteractive:true,reentryMs:again.ms,controllers:again.state.controllers});
  assert.equal(returned.returnPhase,'idle');console.log(`Return/reentry ${cycle+1}: passed`);
 }
 report.passed.push('death screen -> selection -> TPS reentry twice, with interactive selector');
 await primary.evaluate(`window.__auditInjectingFailure=true`);await invoke(primary,'failControllerSetup');
 await waitState(primary,`s.spawn==='failed'`,'real controller retry exhaustion',40000);await invoke(primary,'restoreControllerSetup');
 await click(primary,'[aria-label="스폰 준비 실패"] button');
 await waitState(primary,`s.spawn==='ready'&&!s.frozen`,'retry after real setup failure');await primary.evaluate(`window.__auditInjectingFailure=false`);
 report.passed.push('actual controller setup retry exhaustion, failure dialog and successful retry');
 await primary.send('HeapProfiler.collectGarbage');report.wasmMemory.push(await wasmMemory(primary,'after return/reentry and setup recovery, collected garbage'));
 await screenshot(primary,'recovered');report.frameSamples=[await measure(primary,'post-reentry idle')];
 const settled=report.frameSamples[0].context;
 assert(Math.hypot(settled.position.x,settled.position.y,settled.position.z)>450,'Recovered player must remain on the surface');
 if(process.argv.includes('--extended')){
  for(const enabled of [false,true]){
   await primary.evaluate(`import('/src/features/accounts/settings/stores/useSettingsStore.ts').then(m=>m.useSettingsStore.getState().updateSettings({hud:{rearView:{enabled:${enabled}}}}))`);
   report.frameSamples.push(await measure(primary,`rear-view-${enabled?'on':'off'}`,5));
  }
 }
 if(backend==='webgl'&&!process.argv.includes('--soak-only')){
  const secondary=await newPlayer('AuditSecondary');
  const primaryRoom=(await snapshot(primary)).room;
  await joinLiveRoom(secondary,primaryRoom);
  const joined=await enter(secondary);
  await waitState(primary,`s.remoteCount>=1`,'remote player snapshot');
  const one=await snapshot(primary),two=await snapshot(secondary);assert.equal(one.room,two.room,'Both real clients must share the server room');
  report.passed.push('two authenticated browsers enter the same live room and receive remote player snapshots');
  report.multiplayer={secondEntryMs:joined.ms,primary:one,secondary:two};
  report.frameSamples.push(await measure(primary,'second client present'));
  await returnToSelection(secondary);await joinLiveRoom(secondary,one.room);await enter(secondary,0);
  await waitState(primary,`s.remoteCount>=1`,'cross-planet peer retained');
  await waitState(primary,`s.remoteBodies===0`,'cross-planet physics body filtering');
  report.passed.push('second client can leave TPS and enter Snow; the primary retains peer state but removes the other planet body');
  await secondary.evaluate(`import(${JSON.stringify(bridge)}).then(m=>m.actions().scene.getState().setCurrentScene('SESSION_SELECT'))`);
  await wait(secondary,`!!document.querySelector('#session-name')`,'session management screen');
  await secondary.evaluate(`(()=>{const i=document.querySelector('#session-name');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Audit separate room');i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(100);
  await secondary.evaluate(`document.querySelector('#session-name').parentElement.querySelector('button').click()`);
  await waitState(secondary,`!!s.room&&s.room!==${JSON.stringify(one.room)}&&s.initialSync`,'separate live room');
  await waitState(primary,`s.remoteCount===0&&s.network==='connected'&&s.room===${JSON.stringify(one.room)}`,'other room isolation');
  report.passed.push('real second-room creation and initial sync do not move or disconnect the first-room client');
  console.log('Two real browsers: same room, cross-planet filter and separate-room entry passed');
 }
 for(const [i,page] of pages.entries()){
  const errors=await page.evaluate(`window.__auditConsole??[]`);
  report.expectedErrors??=[];report.expectedErrors.push(...errors.filter(e=>e.expected));
  const rtts=[...page.rtts].sort((a,b)=>a-b);report.activityRtt??=[];report.activityRtt.push({page:i,samples:rtts.length,medianMs:rtts[Math.floor(rtts.length*.5)]??null,p95Ms:rtts[Math.floor(rtts.length*.95)]??null,maxMs:rtts.at(-1)??null});
  const recovered=errors.filter(e=>!e.expected&&report.recoveredLandingTimeouts&&e.text.includes('Landing preparation timed out'));
  report.recoveredErrors??=[];report.recoveredErrors.push(...recovered.map(e=>({page:i,text:e.text})));
  report.errors.push(...errors.filter(e=>!e.expected&&!recovered.includes(e)).map(e=>({page:i,text:e.text})),...page.exceptions.map(text=>({page:i,text})));
 }
 assert.equal(report.errors.length,0,JSON.stringify(report.errors,null,2));
 report.success=true;console.log('Actual gameplay audit passed');
 }
}catch(error){report.success=false;report.failure=error.stack;console.error(error.stack);process.exitCode=1;
 for(const [i,page]of pages.entries())try{report.errors.push({page:i,snapshot:await snapshot(page),console:await page.evaluate('window.__auditConsole??[]'),exceptions:page.exceptions});await screenshot(page,`failure-${i}`);}catch{ /* Preserve the primary failure if the page is already gone. */ }
}finally{
 for(const page of pages){try{await page.evaluate(`(async()=>{const {auth}=await import('/src/db/firebase/config.ts');const {deleteUser}=await import('/node_modules/.vite/deps/firebase_auth.js');const {useNetworkStore}=await import('/src/features/network/stores/useNetworkStore.ts');await useNetworkStore.getState().disconnectAll?.();if(auth.currentUser?.isAnonymous)await deleteUser(auth.currentUser)})()`);}catch(error){report.cleanupWarning=String(error);}page.close();}
 await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');console.log(`Report: ${reportPath}`);
 try{await browser?.send('Browser.close');}catch{ /* Preserve the primary failure if the page is already gone. */ }browser?.close();chrome.kill();
}
