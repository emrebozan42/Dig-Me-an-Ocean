// Exercise the archived app's exact server and Cloudflare connector on macOS.
// Keep the random room invite, subprocess streams and tunnel address out of logs.
const cp=require('node:child_process');
const {basename,resolve}=require('node:path');
const spawn=cp.spawn;
cp.spawn=(bin,...args)=>{
  const p=spawn(bin,...args);
  const name=basename(bin);
  p.on('error',e=>console.log(name,'launch',e.code));
  p.on('exit',(code,signal)=>console.log(name,'exit',code,signal));
  const seen=new Set();
  const record=tag=>{if(!seen.has(tag)){seen.add(tag);console.log(name,tag)}};
  for(const stream of [p.stdout,p.stderr])stream.on('data',chunk=>{
    const line=chunk.toString();
    for (const tag of ['Registered tunnel connection','Requesting new quick Tunnel','ERR','trycloudflare.com','timeout','failed to','no such host','permission denied','TLS','invalid','Too Many Requests','429','502','dial tcp','no route to host','connection refused','origin certificate']) if(line.toLowerCase().includes(tag.toLowerCase())) record(tag)
  });
  return p;
};
const nativeFetch=global.fetch;
global.fetch=async(...args)=>{
  try{const r=await nativeFetch(...args);console.log('HTTPS probe',r.status);return r}
  catch(e){console.log('HTTPS',e.name,e.cause?.code);throw e}
};
const {startRoom}=require(resolve('build/Dig Me an Ocean.app/Contents/Resources/app/room.cjs'));
let attempt=0;
function run(){
  attempt++;
  const stop=startRoom(false,reply=>{
    const ok=reply.startsWith('ready|');
    console.log(ok?'PASS tunnel registered with verified HTML response':'Tunnel failed',attempt);
    stop();
    if(!ok){
      if(attempt<2)setTimeout(run,2500);
      else process.exitCode=1;
    }
  });
}
run();
