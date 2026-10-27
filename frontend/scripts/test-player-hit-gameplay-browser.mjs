import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const origin = process.env.AUDIT_ORIGIN ?? 'http://127.0.0.1:3011';
const backend = process.argv.includes('--webgpu') ? 'webgpu' : 'webgl';

const artifactName = `tps-player-hit-gameplay-${backend}`;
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
const report = { capturedAt: new Date().toISOString(), actualGameplay: true, server: 'local isolated RTDB namespace', backend, viewport: [960, 640], passed: [], errors: [], screenshots: [], limitations: ['Development build and headless browser; timings are not a production/device performance baseline.'] };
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
async function returnToSelectionForHit(page) {
 await invoke(page,'die'); await wait(page,`!!document.querySelector('.player-death-overlay__leave')`,'death controls');
 await click(page,'.player-death-overlay__leave');
 await waitState(page,`s.scene==='PLANET_SELECT'&&s.preview&&s.returnPhase==='idle'`,'planet return');
}
async function screenshot(page,name){const result=await page.send('Page.captureScreenshot',{format:'png'});const file=resolve('../docs/performance',`${artifactName}-${name}.png`);await writeFile(file,Buffer.from(result.data,'base64'));report.screenshots.push(file.split(/[\\/]/).at(-1));}
try{
 await mkdir(resolve('../docs/performance'),{recursive:true});
 let version;for(let i=0;i<100;i++){try{version=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();break;}catch{await sleep(200);}}
 if(!version)throw new Error('Chrome failed to start');report.browser=version.Browser;browser=await CDP.connect(version.webSocketDebuggerUrl);
 const primary=await newPlayer('AuditPrimary');
 const first=await enter(primary);report.initialEntryMs=first.ms;report.passed.push('real guest authentication, automatic room join and TPS entry');


 await sleep(4000);
 report.damageSource = 'injected authoritative payloads through the live game queue; actual server membership';
 for (const kind of ['MELEE', 'PROJECTILE', 'HITSCAN', 'EXPLOSION', 'BLEED', 'ENVIRONMENT']) {
  const sample = await primary.evaluate(`(async () => {
   const [{queuePlayerDamage}, {usePlayerStatsStore}, {useNetworkStore}, {_roots}, {snapshot}] = await Promise.all([
    import('/src/features/network/networkEventQueue.ts'), import('/src/features/player/stores/usePlayerStatsStore.ts'),
    import('/src/features/network/stores/useNetworkStore.ts'), import('/node_modules/.vite/deps/@react-three_fiber.js'),
    import(${JSON.stringify(bridge)})]);
   const scene = [..._roots.values()].at(-1).store.getState().scene;
   const model = scene.getObjectByName('local-player-visual');
   const reaction = model.getObjectByName('player-hit-reaction');
   const before = snapshot();
   const {usePlayerHitStore} = await import('/src/features/player/damage/usePlayerHitStore.ts');
   const observations=[];
   let peak = 0, bent = false, frames = 0;
   const start = performance.now();
   const observe = new Promise(resolve => {
    function frame() {
     frames++;
     const currentHit=usePlayerHitStore.getState().hits[useNetworkStore.getState().playerId];
     if(frames<=8)observations.push({elapsed:performance.now()-start,age:currentHit?performance.now()-currentHit.createdAt:null});
     model.traverse(object => {const state=object.material?.userData?.blink;if(state)peak=Math.max(peak,state.hitFlash??0)});
     bent ||= Math.abs(reaction.rotation.x)+Math.abs(reaction.rotation.z)>0.0001;
     if(performance.now()-start<900||frames<12)requestAnimationFrame(frame);
     else requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({peak,bent,frames,observations,health:usePlayerStatsStore.getState().health,restored:reaction.scale.y===1&&reaction.rotation.x===0&&reaction.rotation.z===0,
      alive:snapshot().death==='alive'})));
    } requestAnimationFrame(frame);
   });
   const p = before.position;
   const source = {x:p.x+10,y:p.y,z:p.z+10};
   queuePlayerDamage({playerId:useNetworkStore.getState().playerId,hp:95,maxHealth:100,damage:5,
    healthRevision:usePlayerStatsStore.getState().serverHealthRevision+1,sourcePosition:source,damageKind:${JSON.stringify(kind)}});
   return observe;
  })()`);
  assert(sample.restored && sample.alive, `${kind}: must restore and remain alive ${JSON.stringify(sample)}`);
  if (kind==='BLEED'||kind==='ENVIRONMENT') assert.equal(sample.peak,0,kind);
  else assert(sample.peak>0 && sample.bent,`${kind}: missing live model reaction ${JSON.stringify(sample)}`);
  report.passed.push({kind,...sample});
 }
 await screenshot(primary,'after-reactions');
 await returnToSelectionForHit(primary);
 assert.equal(await primary.evaluate("import('/src/features/player/damage/usePlayerHitStore.ts').then(m=>Object.keys(m.usePlayerHitStore.getState().hits).length)"),0);
 report.passed.push('live death and planet return clear model hit state');
 for (const page of pages) {
  const errors=await page.evaluate('window.__auditConsole??[]');
  assert.equal(errors.length,0,JSON.stringify(errors)); assert.equal(page.exceptions.length,0);
 }
 report.success=true;
}catch(error){report.success=false;report.failure=error.stack;console.error(error.stack);process.exitCode=1;
 for(const [i,page]of pages.entries())try{report.errors.push({page:i,snapshot:await snapshot(page),console:await page.evaluate('window.__auditConsole??[]'),exceptions:page.exceptions});await screenshot(page,`failure-${i}`);}catch{ /* Preserve the primary failure if the page is already gone. */ }
}finally{
 for(const page of pages){try{await page.evaluate(`(async()=>{const {auth}=await import('/src/db/firebase/config.ts');const {deleteUser}=await import('/node_modules/.vite/deps/firebase_auth.js');const {useNetworkStore}=await import('/src/features/network/stores/useNetworkStore.ts');await useNetworkStore.getState().disconnectAll?.();if(auth.currentUser?.isAnonymous)await deleteUser(auth.currentUser)})()`);}catch(error){report.cleanupWarning=String(error);}page.close();}
 await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');console.log(`Report: ${reportPath}`);
 try{await browser?.send('Browser.close');}catch{ /* Preserve the primary failure if the page is already gone. */ }browser?.close();chrome.kill();
}
