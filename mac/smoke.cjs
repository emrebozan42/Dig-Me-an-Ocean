'use strict';
const {_electron}=require('playwright-core');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {randomBytes}=require('node:crypto');
const executablePath=resolve('build/Dig Me an Ocean.app/Contents/MacOS/Dig Me an Ocean');
const apps=[];
const rooms=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let backend;
async function open(label,mode=backend||'default'){
  const flags=mode==='default'?[]:mode==='gl'?['--use-gl=angle','--use-angle=gl','--ignore-gpu-blocklist']:['--use-gl=angle','--use-angle=swiftshader','--disable-gpu-compositing','--enable-unsafe-swiftshader'];
  console.log('Starting',label,mode);
  const e=await _electron.launch({executablePath,timeout:125000,
    args:['--user-data-dir='+resolve('test-'+label+'-'+mode),'--mute-audio',...flags]});
  apps.push(e);
  const page=await e.firstWindow({timeout:60000});
  page.setDefaultTimeout(24000);
  page.on('pageerror',err=>console.log('Renderer failure',err.name,String(err.message).slice(0,85).replace(/[a-f0-9]{12,}/gi,'***')));
  try{await page.waitForSelector('.edition',{timeout:40000})}
  catch(err){
    console.log('GPU status',await e.evaluate(({app})=>app.getGPUFeatureStatus()));
    console.log('WebGL2 status',await page.evaluate(()=>{
      const c=document.createElement('canvas');let status='';
      c.addEventListener('webglcontextcreationerror',e=>status=e.statusMessage);
      return [!!c.getContext('webgl2'),status]
    }));
    if(mode==='swift')throw err;
    apps.pop();
    await e.close();
    return open(label,mode==='default'?'gl':'swift');
  }
  backend=mode;
  assert.match(await page.locator('.edition').textContent(),/9\.0\.2/);
  const checks=await page.evaluate(()=>[!!window.oceanMac,typeof require,window.isSecureContext,!!crypto.subtle]);
  assert.deepEqual(checks,[true,'undefined',true,true]);
  console.log('PASS secure game window, desktop bridge and sandbox',label);
  await page.locator('[data-a=crew]').first().click();
  assert(await page.locator('#capacity89').isVisible());
  await page.evaluate(()=>{
    const W=window.WebSocket;
    window.WebSocket=class extends W{
      constructor(url,...args){
        super(url,...args);
        if(url.startsWith('ws://127.0.0.1:'))window.testHandle=new URL(url).port;
      }
    };
  });
  return page;
}
async function host(page,route,password){
  await page.selectOption('#routeType',route);
  await page.fill('#hostPass',password);
  await page.selectOption('#capacity89','3');
  await page.click('[data-a=createRoom]');
  await page.waitForFunction(()=>document.querySelector('#shareRoom')?.value||document.querySelector('#overlay [data-a=crew]'),null,{timeout:56000});
  if(!await page.locator('#shareRoom').count())throw Error('Unable to create '+route+' room');
  const link=await page.inputValue('#shareRoom');
  assert(link.startsWith(route==='direct'?'digmeanocean://direct/':'digmeanocean://join/'));
  const port=await page.evaluate(()=>window.testHandle);
  assert(port);rooms.push(port);
  console.log('PASS private room, loopback, invite and lobby',route);
  return link;
}
async function ready(page,name){
  await page.waitForSelector('#playerName');
  await page.fill('#playerName',name);
  await page.click('[data-a=ready]');
}
async function play(){
  const a=await open('captain');
  const secret=randomBytes(12).toString('hex');
  let invite;
  try{invite=await host(a,'direct',secret)}
  catch(err){
    console.log('Direct signaling unavailable. Trying tunnel');
    await a.reload();await a.locator('[data-a=crew]').first().click();
    invite=await host(a,'tunnel',secret);
  }
  const b=await open('crew');
  await b.fill('#inviteEntry',invite);
  await b.fill('#guestPass',secret);
  await b.click('#overlay [data-a=acceptRoom]');
  await b.waitForSelector('#playerName');
  await ready(a,'Captain');
  await ready(b,'Crew');
  await a.waitForFunction(()=>document.querySelector('[data-a=startGame]')?.disabled===false);
  await a.click('[data-a=startGame]');
  for(const p of [a,b]){
    await p.waitForFunction(()=>document.querySelector('#party')?.textContent.includes('2/3'));
    await p.waitForSelector('#loadout');
  }
  console.log('PASS two apps, password, 2/3 crew, ready, synchronized launch and gameplay');
}
(async()=>{
  try{await play()}
  finally{
    for(const a of apps.reverse()){try{await a.close({timeout:6000})}catch{a.process().kill()}}
    await delay(800);
    for(const port of rooms){
      const res=await fetch('http://127.0.0.1:'+port+'/',{signal:AbortSignal.timeout(1000)}).catch(()=>null);
      if(res)throw Error('Lingering room server');
    }
    console.log('PASS lifecycle');
  }
})().catch(err=>{console.error(String(err.stack).slice(0,1100).replace(/[\da-f]{12,}/gi,'***'));process.exitCode=1});

