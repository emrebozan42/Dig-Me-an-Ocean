'use strict';
const WS=require('ws');
const {resolve}=require('node:path'),{randomBytes}=require('node:crypto');
const {startRoom}=require(resolve('build/Dig Me an Ocean.app/Contents/Resources/app/room.cjs'));
const {setTimeout:wait}=require('node:timers/promises');
const clients=[];
async function poll(check){
  for(let j=0;j<110;j++){if(check())return;await wait(80)}
  throw Error('Expected room state was not received');
}
function connect(port,code,make,proof){
  const addr='ws://127.0.0.1:'+port+'/crew/'+(make?'create':'join')+'/'+code;
  const ws=new WS(addr,'dmo89.3.'+proof+'.'+randomBytes(16).toString('hex')+'.0',{origin:'https://digmeanocean.example'});
  const state={ws,send(type,x){ws.send(JSON.stringify({type,id:this.id,...x}))}};
  clients.push(state);
  ws.on('error',()=>state.failed=true);
  ws.on('message',data=>{
    const r=JSON.parse(data);
    if(r.type==='hello')state.id=r.id;
    if(r.members)state.members=r.members;
    if(r.started||r.type==='start')state.started=true;
  });
  return state;
}
let stop;
async function exercise(){
  const result=await new Promise((resolve,reject)=>{stop=startRoom(true,value=>value.startsWith('ready|')?resolve(value):reject(Error('Could not host')))});
  const [,port,code]=result.split('|'),proof=randomBytes(32).toString('hex');
  const captain=connect(port,code,true,proof);
  await poll(()=>captain.id);
  const crew=connect(port,code,false,proof);
  await poll(()=>crew.id&&captain.members.length===2);
  captain.send('profile',{name:'Captain'});crew.send('profile',{name:'Crew'});
  await poll(()=>captain.members.every(m=>m.name));
  captain.send('ready',{ready:true});crew.send('ready',{ready:true});
  await poll(()=>captain.members.every(m=>m.ready));
  captain.send('start');
  await poll(()=>captain.started&&crew.started);
  console.log('PASS native CPU, bundled app server, private two-client invitation, password, ready and start');
}
exercise().catch(err=>{console.error(err.message);process.exitCode=1}).finally(()=>{clients.forEach(c=>c.ws.terminate());stop?.()});
