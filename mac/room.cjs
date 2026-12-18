'use strict';
const {spawn}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {join}=require('node:path');
const {createInterface}=require('node:readline');
const {setTimeout:wait}=require('node:timers/promises');
const files=join(__dirname,'..','fleet');
const runtime=join(files,'runtime');
const cloud=join(files,'cloudflared');

function startRoom(direct,notify){
  let stopped=false, announced=false, port=0;
  const code=randomBytes(8).toString('hex').toUpperCase();
  const children=new Set();
  const deadline=setTimeout(fail,48500);
  function close(){
    if(stopped)return;
    stopped=true;
    clearTimeout(deadline);
    for(const p of children){
      p.stdin.end();
      p.kill('SIGTERM');
      const timeout=setTimeout(()=>{if(p.exitCode===null && !p.signalCode)p.kill('SIGKILL')},2000);
      timeout.unref();
      p.once('exit',()=>clearTimeout(timeout));
    }
    children.clear();
  }
  function fail(){
    if(stopped)return;
    close();
    notify(announced?'disconnected':'failed');
  }
  function ready(origin){
    if(stopped||announced)return;
    clearTimeout(deadline);
    announced=true;
    notify('ready|'+port+'|'+code+'|'+origin);
  }
  function start(cmd,args,read){
    const p=spawn(cmd,args,{cwd:files,stdio:['pipe','pipe','pipe'],env:{
      HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,LANG:process.env.LANG||'en_US.UTF-8',
      PATH:'/usr/bin:/bin:/usr/sbin:/sbin',DOTNET_ROOT:runtime,
      DOTNET_MULTILEVEL_LOOKUP:'0',DOTNET_EnableDiagnostics:'0',DOTNET_NOLOGO:'1'
    }});
    children.add(p); p.once('error',fail);p.stdin.on('error',fail);
    p.once('exit',()=>{children.delete(p);fail()});
    for(const stream of [p.stdout,p.stderr]){
      stream.on('error',fail);
      const lines=createInterface({input:stream});
      lines.on('error',fail);
      lines.on('line',line=>{if(!stopped)read(line)});
    }
    return p;
  }
  function tunnel(){
    let url,linked,checking;
    start(cloud,['tunnel','--no-autoupdate','--protocol','http2','--edge-ip-version','4','--url','http://127.0.0.1:'+port],line=>{
      const found=line.match(/https:\/\/[a-z0-9-]{3,63}\.trycloudflare\.com\b/);
      if(found)url=found[0];
      if(line.includes('Registered tunnel connection'))linked=true;
      if(!checking&&url&&linked){
        checking=true;
        check(url).catch(fail);
      }
    });
  }
  async function check(url){
    for(let i=0;i<15&&!stopped;i++){
      await wait(1200);
      if(stopped)return;
      try{
        const res=await fetch(url+'/',{redirect:'error',signal:AbortSignal.timeout(3800)});
        const reader=res.body.getReader();
        const {value}=await reader.read();
        await reader.cancel();
        if(res.status===200&&Buffer.from(value||[]).toString('utf8').toLowerCase().includes('<!doctype html'))return ready(url);
      }catch{}
    }
    fail();
  }
  const server=start(join(runtime,'dotnet'),[join(files,'Harbor.dll'),'--online','0'],line=>{
    const address=line.trim().match(/^http:\/\/127\.0\.0\.1:(\d{1,5})\/$/);
    if(!address||port)return;
    port=Number(address[1]);
    if(port<1024||port>65535)return fail();
    if(direct)ready('direct');
    else tunnel();
  });
  server.stdin.write(code+'\n');
  return close;
}
module.exports={startRoom};

