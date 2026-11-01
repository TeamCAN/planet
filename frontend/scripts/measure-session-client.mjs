import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const origin = process.env.AUDIT_ORIGIN ?? 'http://127.0.0.1:3000';
const backend = process.argv.includes('--webgl') ? 'webgl' : 'webgpu';

const artifactName = `${process.argv.includes('--culling') ? 'session-20-client-culling' : process.argv.includes('--focused') ? 'session-20-client-shadow-ab' : 'session-20-client'}-${backend}`;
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
const report = { capturedAt: new Date().toISOString(), actualGameplay: true, server: 'existing local backend; separate temporary session', backend, viewport: [960, 640], passed: [], errors: [], screenshots: [], limitations: ['Development build and headless browser; timings are not a production/device performance baseline.'] };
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
 await waitState(page,`s.scene==='PLANET_SELECT'&&s.preview&&s.network==='connected'`,'authenticated selection');
 // Planet selection intentionally releases membership; entry requests a room itself.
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

const fixture = '/src/scripts/_measure-session-client.ts';
const invokeFixture = (page, name, ...args) => page.evaluate(`import(${JSON.stringify(fixture)}).then(m=>m[${JSON.stringify(name)}](...${JSON.stringify(args)}))`);
const scenarios = process.argv.includes('--culling') ? [
 ['baseline', {count:0}],
 ['near-before', {count:19,culling:false}],
 ['near-after', {count:19,culling:true}],
 ['far-150-before', {count:19,distance:150,culling:false}],
 ['far-150-after', {count:19,distance:150,culling:true}],
 ['far-350-before', {count:19,distance:350,culling:false}],
 ['far-350-after', {count:19,distance:350,culling:true}],
 ['camera-away-before', {count:19,rearCamera:true,culling:false}],
 ['camera-away-after', {count:19,rearCamera:true,culling:true}],
 ['near-return-after', {count:19,culling:true}],
 ['baseline-repeat', {count:0}],
] : process.argv.includes('--focused') ? [
 ['baseline', {count:0}],
 ['static-shadow-a1', {count:19,moving:false}],
 ['static-no-shadow-b1', {count:19,moving:false,noShadows:true}],
 ['static-shadow-a2', {count:19,moving:false}],
 ['static-no-shadow-b2', {count:19,moving:false,noShadows:true}],
 ['static-hidden', {count:19,moving:false,hidden:true}],
 ['baseline-repeat', {count:0}],
] : [
 ['baseline', {count:0}],
 ['seven-moving', {count:7}],
 ['eleven-moving', {count:11}],
 ['near-moving', {count:19}],
 ['near-hidden', {count:19,hidden:true}],
 ['near-hidden-no-physics', {count:19,hidden:true,physicsDisabled:true}],
 ['near-static', {count:19,moving:false}],
 ['near-no-shadows', {count:19,noShadows:true}],
 ['far-150m', {count:19,distance:150}],
 ['far-350m', {count:19,distance:350}],
 ['near-camera-away', {count:19,rearCamera:true}],
 ['near-moving-repeat', {count:19}],
 ['baseline-repeat', {count:0}],
];
try {
 await mkdir(resolve('../docs/performance'),{recursive:true});
 let version;
 for(let i=0;i<100;i++){try{version=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();break;}catch{await sleep(200);}}
 if(!version)throw new Error('Chrome failed to start');
 report.browser=version.Browser;
 report.limitations=['Headless Chrome, 960x640, development build, shared GPU with the user browser; FPS is not comparable to the user measurement.',
  'Synthetic peers exercise the real event drainer, remote models, labels and physics. Socket transport, JSON decoding, snowballs and combat are excluded.',
  'GPU query scopes are not validated whole-frame GPU timings; use CPU section comparisons for attribution.',
  'Hidden-model runs also hide labels but keep frame callbacks. Physics-disabled runs retain body objects. Camera-away changes the world view as well.'];
 browser=await CDP.connect(version.webSocketDebuggerUrl);
 const primary=await newPlayer('MeasureClient');
 report.initialEntry=await enter(primary,0);
 await sleep(6000);
 report.startupExceptions=primary.exceptions.splice(0);
 report.startupClean=report.startupExceptions.length===0;
 // Record the existing canvas event-source mount race separately from gameplay fixture errors.
 assert(report.startupExceptions.every(text=>text.includes("reading 'addEventListener'")&&text.includes('at Object.connect')&&text.includes('at onCreated')),
  'unexpected startup exception');
 report.setup=await invokeFixture(primary,'setup');
 report.scenarios=[];
 for(const [name,options] of scenarios){
  const configured=await invokeFixture(primary,'configure',{...options,culling:options.culling??!process.argv.includes('--focused')});
  assert.equal(configured.fixtureBodies,options.count,`${name}: fixture body count`);
  assert(configured.remoteGroupFound,`${name}: missing remote visual group`);
  if(process.argv.includes('--culling')) {
   assert.equal(configured.enabledBodies,options.count,`${name}: gameplay bodies must remain enabled`);
   assert.equal(configured.avatars.length,options.count,`${name}: avatars must remain mounted`);
   if(name==='far-150-after'||name==='far-350-after') assert(configured.avatars.every(a=>a.details===0&&a.shadows===0),`${name}: far LOD flags`);
   if(name==='near-return-after') assert(configured.avatars.every(a=>a.visible&&a.details>0&&a.shadows>0),`${name}: re-entry restores details/shadows`);
  }
  const sample=await invokeFixture(primary,'measure',8000);
  const rawDirectory=resolve('node_modules/.cache/planet-session-measure',artifactName);
  await mkdir(rawDirectory,{recursive:true});
  await writeFile(resolve(rawDirectory,`${name}.json`),JSON.stringify(sample.capture));
  const {capture,...summary}=sample;
  const cpuFrames=capture.frames.length;
  report.scenarios.push({name,options,configured,...summary,cpuFrames,
    cpuMeanMs:capture.frames.reduce((sum,frame)=>sum+frame.cpuMs,0)/cpuFrames,
    rawCapture:`frontend/node_modules/.cache/planet-session-measure/${artifactName}/${name}.json`});
  await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({name,frames:sample.frames,meanMs:sample.meanMs,p95:sample.frameP95,gpu:sample.gpuRenderP50,remoteCount:configured.snapshot.remoteCount,remoteBodies:configured.snapshot.remoteBodies}));
 }
 const image=await primary.send('Page.captureScreenshot',{format:'png'});
 await writeFile(resolve('../docs/performance',`${artifactName}.png`),Buffer.from(image.data,'base64'));
 await invokeFixture(primary,'finish');
 report.runtimeExceptions=primary.exceptions;
 report.consoleErrors=await primary.evaluate('window.__auditConsole??[]');
 assert.equal(report.runtimeExceptions.length,0,'unexpected browser exceptions');
 assert.equal(report.consoleErrors.length,0,'unexpected console errors');
 report.success=true;
}catch(error){report.success=false;report.failure=error.stack;console.error(error.stack);process.exitCode=1;
 for(const page of pages)try{report.errors.push({snapshot:await snapshot(page),console:await page.evaluate('window.__auditConsole??[]'),exceptions:page.exceptions});}catch{}
}finally{
 for(const page of pages){try{await page.evaluate(`(async()=>{const {auth}=await import('/src/db/firebase/config.ts');const {deleteUser}=await import('/node_modules/.vite/deps/firebase_auth.js');const {useNetworkStore}=await import('/src/features/network/stores/useNetworkStore.ts');await useNetworkStore.getState().disconnectAll?.();if(auth.currentUser?.isAnonymous)await deleteUser(auth.currentUser)})()`);}catch(error){report.cleanupWarning=String(error);}page.close();}
 await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');console.log(`Report: ${reportPath}`);
 try{await browser?.send('Browser.close');}catch{}browser?.close();chrome.kill();
}
