'use strict';
const {_electron}=require('../mac/node_modules/playwright-core');
const {resolve}=require('node:path');
const {publicEncrypt,randomBytes}=require('node:crypto');
const {readFileSync,writeFileSync}=require('node:fs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function test(){
  const electron=await _electron.launch({
    executablePath:resolve('build/Dig Me an Ocean.app/Contents/MacOS/Dig Me an Ocean'),
    args:['--mute-audio','--force-device-scale-factor=1','--user-data-dir='+resolve('test-cross')],timeout:135000});
  try{
    const a=await electron.firstWindow({timeout:105000});
    await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(960,600));
    a.on('pageerror',e=>console.log('Script error',e.name));
    a.setDefaultTimeout(100000); await a.waitForSelector('.edition',{timeout:255000});console.log('PASS Intel app menu');
    await a.locator('[data-a=crew]').first().click();
    const password=randomBytes(12).toString('hex');
    await a.selectOption('#routeType',process.env.TEST_ROUTE||'tunnel');
    await a.fill('#hostPass',password);
    await a.selectOption('#capacity89','3');
    await a.click('[data-a=createRoom]');
    await a.waitForSelector('#shareRoom',{timeout:58000});
    const invite=await a.inputValue('#shareRoom');
    if(!/^digmeanocean:\/\/(?:join|direct)\/[a-z0-9-]{3,100}\/[A-F0-9]{16}$/.test(invite))throw Error('Missing desktop invitation');
    await a.fill('#playerName','MacHost');
    await a.click('[data-a=ready]');
    const key=readFileSync('cross/qa-recipient.pub');
    writeFileSync('room.bin',publicEncrypt({key,oaepHash:'sha256'},Buffer.from(invite+'\n'+password)));
    console.log('PASS Mac app hosts password-protected session');
    await a.waitForFunction(()=>document.getElementById('crewList')?.innerText.includes('WinGuest')&&document.querySelector('[data-a=startGame]')?.disabled===false,null,{timeout:165000});
    console.log('PASS Windows guest joined, both ready');
    const fired=await a.evaluate(()=>{
      const button=document.querySelector('[data-a=startGame]');
      if(!button||button.disabled||button.hidden)return false;
      button.click();return true;
    });
    if(!fired)throw new Error('Not ready to sail');
    console.log('PASS enabled start button activated');
    await a.waitForFunction(()=>document.querySelector('#party')?.textContent.includes('2/3')&&!!document.querySelector('#loadout'),null,{polling:500,timeout:160000});
    console.log('PASS cross-platform voyage 2/3');
    await sleep(18000);
  }finally{await electron.close()}
}
test().then(()=>writeFileSync('qa-end','PASS')).catch(e=>{console.error(e.name+' '+e.message.split('\n')[0].replace(/[\da-f]{12,}/gi,'***'));writeFileSync('qa-end','FAIL');process.exitCode=1});

