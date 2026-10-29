import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const origin = process.env.AUDIT_ORIGIN ?? 'http://127.0.0.1:3011';
const backend = process.argv.includes('--webgpu') ? 'webgpu' : 'webgl';
const playerCount = Number(process.env.AUDIT_PLAYERS ?? 4);
const invulnerable = process.env.AUDIT_INVULNERABLE === '1';
const artifactName = `ember-multiplayer-spawn-${backend}${invulnerable ? '-invulnerable' : ''}`;
const reportPath = resolve('../docs/performance', `${artifactName}.json`);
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
 await page.send('Emulation.setDeviceMetricsOverride',{width:640,height:360,deviceScaleFactor:1,mobile:false});
 await page.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await page.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__auditConsole=[];const original=console.error;console.error=(...args)=>{window.__auditConsole.push({expected:!!window.__auditInjectingFailure&&args.some(a=>String(a).includes('[PlayerRenderer] Player collider was not ready')),text:args.map(a=>a?.stack??String(a)).join(' ')});original(...args)};`});
 await page.send('Page.navigate',{url:`${origin}/?renderer=${backend}`});
 await wait(page,`!!document.querySelector('.es__guest button')`,'entry guest button');
 await page.evaluate(`(async()=>{const [{createDefaultSettings},{GRAPHICS_SNAPSHOTS},{useGraphicsSettingsStore}]=await Promise.all([
  import('/src/features/accounts/settings/constants.ts'),import('/src/features/graphic/settings/snapshots.ts'),
  import('/src/features/graphic/settings/useGraphicsSettingsStore.ts')]);
  const settings=createDefaultSettings();settings.graphics={preset:'low',values:structuredClone(GRAPHICS_SNAPSHOTS.low.values)};
  localStorage.setItem('planet.user-settings.v2:guest',JSON.stringify({cacheVersion:2,serverSnapshot:settings,pending:{}}));
  useGraphicsSettingsStore.getState().hydratePreferences(settings.graphics,true);
 })()`);
 await click(page,'.es__guest button');
 await wait(page,`!!document.querySelector('input[type="text"]')`,'nickname form');
 await page.evaluate(`(()=>{const i=document.querySelector('input[type="text"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(name)});i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await page.evaluate(`document.querySelector('form').requestSubmit()`);
 await waitState(page,`s.scene==='PLANET_SELECT'&&s.preview&&s.network==='connected'&&!!s.room&&s.initialSync`,'online selection',240000);
 console.log(`${name}: actual server connected, selection ready`);
 if(!invulnerable){
  await page.evaluate(`import('/src/features/network/stores/useNetworkStore.ts').then(m=>{m.useNetworkStore.getState().saveBalance({maxPerPlayer:{base:0,perLevel:0,min:0,max:0}});})`);
  await wait(page,`import('/src/features/enemy/stores/useEnemyBalanceStore.ts').then(m=>m.useEnemyBalanceStore.getState().enemy?.maxPerPlayer?.max===0)`,'isolated server enemy spawn cap');
 }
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
  report.passed.push('cold landing deadline shows a retryable error; retry enters the live planet');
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
async function screenshot(page,name){const result=await page.send('Page.captureScreenshot',{format:'png'});const file=resolve('../docs/performance',`${artifactName}-${name}.png`);await writeFile(file,Buffer.from(result.data,'base64'));report.screenshots.push(file.split(/[\\/]/).at(-1));}
async function measure(page) {
 return page.evaluate(`(async()=>{
  const [{snapshot},{useNetworkStore},{useRemotePlayerStore},{getEmberTerrainChunks},{getSharedTerrainSurfaceIndex}]=await Promise.all([
   import(${JSON.stringify(bridge)}),import('/src/features/network/stores/useNetworkStore.ts'),
   import('/src/features/player/stores/useRemotePlayerStore.ts'),import('/src/features/planet/ember/emberTerrain.ts'),
   import('/src/features/planet/terrainSurfaceIndex.ts')]);
  const [{isLocalPlayerSpawnProtected},{usePlayerStatsStore},{useSettingsStore},{useEnemySpawnStore}]=await Promise.all([
   import('/src/features/spawn/stores/useSpawnProtectionStore.ts'),import('/src/features/player/stores/usePlayerStatsStore.ts'),
   import('/src/features/accounts/settings/stores/useSettingsStore.ts'),import('/src/features/enemy/stores/useEnemySpawnStore.ts')]);
  const s=snapshot(),p=s.position;
  const surface=p?getSharedTerrainSurfaceIndex(getEmberTerrainChunks()).sample(p.x,p.y,p.z,650):null;
  return {...s,playerId:useNetworkStore.getState().playerId,health:usePlayerStatsStore.getState().health,spawnProtected:isLocalPlayerSpawnProtected(),
   rearViewEnabled:useSettingsStore.getState().settings.hud.rearView.enabled,enemyCount:useEnemySpawnStore.getState().enemies.length,
   terrainGap:p&&surface?Math.hypot(p.x,p.y,p.z)-Math.hypot(...surface.position):null,
   remotePlayers:useRemotePlayerStore.getState().remotePlayers};
 })()`);
}
function distances(samples) {
 const pairs=[];
 for(let a=0;a<samples.length;a++)for(let b=a+1;b<samples.length;b++){
  const p=samples[a].position,q=samples[b].position;
  const rp=Math.hypot(p.x,p.y,p.z),rq=Math.hypot(q.x,q.y,q.z);
  const angle=Math.acos(Math.max(-1,Math.min(1,(p.x*q.x+p.y*q.y+p.z*q.z)/(rp*rq))));
  pairs.push({players:[a+1,b+1],straightDistance:Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z),
   surfaceArcAtRadius500:500*angle,angleDegrees:angle*180/Math.PI});
 }
 return pairs;
}
try {
 await mkdir(resolve('../docs/performance'),{recursive:true});
 let version;for(let i=0;i<100;i++){try{version=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();break;}catch{await sleep(200);}}
 assert(version,'Chrome failed to start');report.browser=version.Browser;
 browser=await CDP.connect(version.webSocketDebuggerUrl);
 report.test='Independent guest identities in isolated browser contexts, one tab each, same real dedicated session';
 report.viewport=[640,360];
 report.configuration={graphics:'low',enemyMaxPerPlayer:invulnerable?'default':0,spawnProtectionMs:invulnerable?1800000:3000,apiPort:18080,socketPort:19092,
  rtdbNamespace:'dev/donghyeok-ember-spawn-audit',balanceFirestoreEnabled:false};
 report.limitations.push(invulnerable?'Temporary server-only 30-minute spawn protection; source restored after compiling the audit backend.':'Enemies disabled in this isolated server memory to measure spawn positions without combat deaths during multi-tab shader compilation.');
 report.limitations.push('Surface arc uses reference radius 500, not a terrain pathfinding distance.');
 report.entries=[];
 for(let i=0;i<playerCount;i++){
  const page=await newPlayer(`SpawnAudit${i+1}`);
  const entry=await enter(page);
  const sample=await measure(page);
  assert(sample.position&&sample.death==='alive',`Player ${i+1} must spawn alive`);
  if(i>0)assert.equal(sample.room,report.entries[0].sample.room,'All players must share the same session');
  report.entries.push({player:i+1,entryMs:entry.ms,sample});
  console.log(`Player ${i+1}: entered, position=${JSON.stringify(sample.position)}, terrainGap=${sample.terrainGap}`);
 }
 await Promise.all(pages.map(page=>waitState(page,`s.remoteCount===${playerCount-1}&&s.activityAllowed`,'all remote peers and active network',30000)));
 report.spawnDistances=distances(report.entries.map(entry=>entry.sample));
 report.observations=[];
 for(let tick=0;tick<4;tick++){
  const samples=await Promise.all(pages.map(measure));
  for(const s of samples){
   assert.equal(s.scene,'EMBER_PLANET');assert.equal(s.network,'connected');assert.equal(s.controllers,1);
   assert.equal(s.remoteCount,playerCount-1);assert.equal(s.death,'alive');
   if(invulnerable){assert(s.spawnProtected,'Server-granted protection must remain active');assert.equal(s.health,100);}
   assert(s.terrainGap!==null&&s.terrainGap>0,'Player center must stay above actual terrain');
  }
  const syncErrors=[];
  for(let observer=0;observer<samples.length;observer++)for(let peer=0;peer<samples.length;peer++){
   if(observer===peer)continue;
   const remote=samples[observer].remotePlayers[samples[peer].playerId];
   assert(remote,'Each observer must receive every peer transform');
   const p=remote.position,q=samples[peer].position;
   const error=Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
   assert(error<2,'Stationary remote coordinates must agree within 2 world units');
   syncErrors.push({observer:observer+1,peer:peer+1,error});
  }
  report.observations.push({elapsedSeconds:tick*5,samples,distances:distances(samples),syncErrors});
  console.log(`Observation ${tick}: ${JSON.stringify(samples.map(s=>({gap:s.terrainGap,remotes:s.remoteCount,alive:s.death})))}`);
  if(tick<3)await sleep(5000);
 }
 for(let i=0;i<pages.length;i++)await screenshot(pages[i],`player-${i+1}`);
 report.consoleErrors=await Promise.all(pages.map(page=>page.evaluate('window.__auditConsole??[]')));
 report.exceptions=pages.map(page=>page.exceptions);
 assert(report.exceptions.every(errors=>errors.length===0),'No unhandled browser exceptions');
 assert(report.consoleErrors.every(errors=>errors.length===0),'No browser console errors');
 report.passed.push('same session, unique guest identities, real Ember entry, all remote peers, 15-second terrain stability');
 report.success=true;
 console.log('Pair distances:',JSON.stringify(report.observations.at(-1).distances));
}catch(error){
 report.success=false;report.failure=error.stack;console.error(error.stack);process.exitCode=1;
 for(const [i,page]of pages.entries())try{report.errors.push({page:i,snapshot:await measure(page),console:await page.evaluate('window.__auditConsole??[]'),exceptions:page.exceptions});await screenshot(page,`failure-${i}`);}catch{}
}finally{
 for(const page of pages){try{await page.evaluate(`(async()=>{const {auth}=await import('/src/db/firebase/config.ts');const {deleteUser}=await import('/node_modules/.vite/deps/firebase_auth.js');const {useNetworkStore}=await import('/src/features/network/stores/useNetworkStore.ts');await useNetworkStore.getState().disconnectAll?.();if(auth.currentUser?.isAnonymous)await deleteUser(auth.currentUser)})()`);}catch(error){report.cleanupWarning=String(error);}page.close();}
 await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');console.log(`Report: ${reportPath}`);
 try{await browser?.send('Browser.close');}catch{}browser?.close();chrome.kill();
}

