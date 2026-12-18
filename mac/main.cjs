'use strict';
const {app,BrowserWindow,Menu,dialog,ipcMain,session,net,systemPreferences}=require('electron');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {startRoom}=require('./room.cjs');
const site='https://digmeanocean.example', page=site+'/game.html';
const validInvite=/^digmeanocean:\/\/(?:join\/[a-z0-9-]{3,63}|direct\/[a-f0-9]{32})\/[a-f0-9]{16}\/?$/i;
let window,closeRoom,pending;
function stop(){closeRoom?.();closeRoom=null}
function local(url){return typeof url==='string'&&url.split('#')[0]===page}
app.setName('Dig Me an Ocean');
app.on('will-finish-launching',()=>{
  app.on('open-url',(event,url)=>{
    event.preventDefault();
    if(!validInvite.test(url))return;
    if(!window){pending=url;return}
    window.show();window.focus();
    if(!window.webContents.isLoadingMainFrame())window.webContents.send('ocean-invite',url);
    else pending=url;
  });
});
app.on('before-quit',stop);
app.on('window-all-closed',()=>app.quit());
ipcMain.on('ocean-room',(event,command)=>{
  if(!window||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||!local(event.senderFrame.url))return;
  if(command==='close-room')return stop();
  if(command!=='open-room'&&command!=='open-direct')return;
  stop();
  const sender=event.sender;
  try{
    closeRoom=startRoom(command==='open-direct',msg=>{
      if(!sender.isDestroyed()&&local(sender.getURL()))sender.send('ocean-status',msg);
    });
  }catch{sender.send('ocean-status','failed')}
});
app.whenReady().then(async()=>{
  const ses=session.defaultSession;
  // Keep the browser client served to guests unmodified. Only the local app gets the bridge.
  const input=readFileSync(join(__dirname,'..','fleet','game.html'),'utf8');
  const key='window.chrome?.webview';
  if(input.split(key).length!==2)throw Error('Game bridge does not match');
  const html=input.replace(key,'window.oceanMac')
      .replaceAll('Windows paketinin','Mac paketinin').replaceAll('Windows package','Mac package')
      .replaceAll('Ctrl + C','⌘ + C');
  ses.protocol.handle('https',request=>{
    if(new URL(request.url).origin!==site)return net.fetch(request,{bypassCustomProtocolHandlers:true});
    if(!local(request.url)||request.method!=='GET')return new Response('',{status:404});
    return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','permissions-policy':'microphone=(self),camera=()','x-frame-options':'DENY','referrer-policy':'no-referrer'}});
  });
  const localPermission=(permission,details)=>['local-network-access','local-network','loopback-network','clipboard-sanitized-write','fullscreen','pointerLock'].includes(permission)
    || (permission==='media'&&(!details?.mediaType||details.mediaType==='audio')&&!details?.mediaTypes?.includes('video'));
  ses.setPermissionCheckHandler((wc,perm,origin,details)=>
    wc===window?.webContents&&local(wc?.getURL())&&(origin===site||origin===site+'/'||local(origin))&&localPermission(perm,details));
  ses.setPermissionRequestHandler((wc,perm,respond,details)=>{
    if(wc!==window?.webContents||!local(wc?.getURL())||!localPermission(perm,details))return respond(false);
    if(perm==='media'){
      if(!details?.mediaTypes?.includes('audio'))return respond(false);
      return systemPreferences.askForMediaAccess('microphone').then(respond,()=>respond(false));
    }
    respond(true);
  });
  ses.on('will-download',(event,item,wc)=>{
    if(wc!==window?.webContents||!local(wc.getURL())||!/^Dig-Me-an-Ocean-\d{4}-\d{2}-\d{2}\.png$/.test(item.getFilename()))event.preventDefault();
  });
  window=new BrowserWindow({
    width:1376,height:860,minWidth:900,minHeight:580,backgroundColor:'#09283f',
    title:app.name,show:false,fullscreenable:true,
    webPreferences:{preload:join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,
      nodeIntegration:false,webSecurity:true,webviewTag:false,backgroundThrottling:false}
  });
  const wc=window.webContents;
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  wc.on('will-navigate',event=>event.preventDefault());
  wc.on('will-attach-webview',event=>event.preventDefault());
  wc.on('render-process-gone',stop);
  wc.on('did-start-navigation',(_,url,inPage,main)=>{if(main&&!inPage)stop()});
  window.on('closed',()=>{stop();window=null});
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {role:'appMenu'},{role:'editMenu'},{role:'viewMenu',submenu:[{role:'togglefullscreen'}]},{role:'windowMenu'}
  ]));
  const invite=pending;
  pending=null;
  await window.loadURL(page+(invite?'#invite='+encodeURIComponent(invite):''));
  if(!window)return;
  window.show();
  if(pending){wc.send('ocean-invite',pending);pending=null}
}).catch(error=>{
  console.error('Launch failed',error.message);
  dialog.showErrorBox('Dig Me an Ocean','The game could not start. Please extract the complete app and reopen it.');
  app.quit();
});

