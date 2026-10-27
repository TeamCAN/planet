import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const origin = process.env.AUDIT_ORIGIN ?? 'http://127.0.0.1:3011';
const backend = process.argv.includes('--webgpu') ? 'webgpu' : 'webgl';
const respawns = Number(process.env.AUDIT_RESPAWNS ?? (backend === 'webgpu' ? 3 : 20));
const artifactName = `tps-gameplay-${backend}${process.env.AUDIT_REPORT_TAG ? '-' + process.env.AUDIT_REPORT_TAG : ''}`;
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
 await page.send('Emulation.setDeviceMetricsOverride',{width:960,height:640,deviceScaleFactor:1,mobile:false});
 await page.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await page.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__auditConsole=[];const original=console.error;console.error=(...args)=>{window.__auditConsole.push({expected:!!window.__auditInjectingFailure&&args.some(a=>String(a).includes('[PlayerRenderer] Player collider was not ready')),text:args.map(a=>a?.stack??String(a)).join(' ')});original(...args)};`});
 await page.send('Page.navigate',{url:`${origin}/?renderer=${backend}`});
 await wait(page,`!!document.querySelector('.es__guest button')`,'entry guest button');
 await click(page,'.es__guest button');
 await wait(page,`!!document.querySelector('input[type="text"]')`,'nickname form');
 await page.evaluate(`(()=>{const i=document.querySelector('input[type="text"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(name)});i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await page.evaluate(`document.querySelector('form').requestSubmit()`);
 await waitState(page,`s.scene==='PLANET_SELECT'&&s.preview&&s.network==='connected'&&!!s.room&&s.initialSync`,'online selection');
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
async function screenshot(page,name){const result=await page.send('Page.captureScreenshot',{format:'png'});const file=resolve('../docs/performance',`${artifactName}-${name}.png`);await writeFile(file,Buffer.from(result.data,'base64'));report.screenshots.push(file.split(/[\\/]/).at(-1));}
async function measure(page,label,seconds=5){
 const values=await page.evaluate(`new Promise(resolve=>{const values=[];let previous=performance.now(),end=previous+${seconds*1000};function sample(now){values.push(now-previous);previous=now;if(now<end)requestAnimationFrame(sample);else resolve(values)}requestAnimationFrame(sample)})`);
 const sorted=values.filter(n=>n>0).sort((a,b)=>a-b),pick=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))];
 return {label,frames:sorted.length,medianMs:pick(.5),p95Ms:pick(.95),p99Ms:pick(.99),context:await snapshot(page)};
}
try{
 await mkdir(resolve('../docs/performance'),{recursive:true});
 let version;for(let i=0;i<100;i++){try{version=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();break;}catch{await sleep(200);}}
 if(!version)throw new Error('Chrome failed to start');report.browser=version.Browser;browser=await CDP.connect(version.webSocketDebuggerUrl);
 const primary=await newPlayer('AuditPrimary');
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
}catch(error){report.success=false;report.failure=error.stack;console.error(error.stack);process.exitCode=1;
 for(const [i,page]of pages.entries())try{report.errors.push({page:i,snapshot:await snapshot(page),console:await page.evaluate('window.__auditConsole??[]'),exceptions:page.exceptions});await screenshot(page,`failure-${i}`);}catch{ /* Preserve the primary failure if the page is already gone. */ }
}finally{
 for(const page of pages){try{await page.evaluate(`(async()=>{const {auth}=await import('/src/db/firebase/config.ts');const {deleteUser}=await import('/node_modules/.vite/deps/firebase_auth.js');const {useNetworkStore}=await import('/src/features/network/stores/useNetworkStore.ts');await useNetworkStore.getState().disconnectAll?.();if(auth.currentUser?.isAnonymous)await deleteUser(auth.currentUser)})()`);}catch(error){report.cleanupWarning=String(error);}page.close();}
 await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');console.log(`Report: ${reportPath}`);
 try{await browser?.send('Browser.close');}catch{ /* Preserve the primary failure if the page is already gone. */ }browser?.close();chrome.kill();
}
