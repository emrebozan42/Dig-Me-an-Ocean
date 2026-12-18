'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if (process.isMainFrame && location.origin==='https://digmeanocean.example' && location.pathname==='/game.html') {
  ipcRenderer.on('ocean-invite',(_,url)=>{
    // Do not interrupt a voyage, switch rooms or confirm an invite on the player's behalf.
    const home=document.getElementById('home');
    if(!home||home.hidden||document.getElementById('playerName'))return;
    home.querySelector('[data-a=crew]')?.click();
    const input=document.getElementById('inviteEntry');
    if(input){input.value=url;input.focus()}
  });
  contextBridge.exposeInMainWorld('oceanMac', {
    postMessage: cmd=>{
      if (['open-direct','open-room','close-room'].includes(cmd)) ipcRenderer.send('ocean-room',cmd);
    },
    addEventListener:(event,fn)=>{
      if(event==='message' && typeof fn==='function') ipcRenderer.on('ocean-status',(_,data)=>fn({data}));
    }
  });
}
