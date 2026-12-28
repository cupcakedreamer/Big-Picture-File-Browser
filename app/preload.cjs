const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('disk',{
 call:(op,args)=>ipcRenderer.invoke('browser',op,args),
 passwordWarning:fn=>ipcRenderer.on('password-warning',()=>fn()),
 progress:fn=>ipcRenderer.on('progress',(_,msg)=>fn(msg))
})
