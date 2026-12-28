const fs=require('node:fs'),f=fs.promises,p=require('node:path'),os=require('node:os')
const {pathToFileURL,fileURLToPath}=require('node:url')
const {kind}=require('./files.cjs')
const windows=process.platform==='win32'
function desktopLink(target){
 const label=p.basename(target).replace(/[\\\x00-\x1f]/g,'_')
 return '[Desktop Entry]\nType=Link\nName='+label+' - Shortcut\nIcon=emblem-symbolic-link\nURL='+pathToFileURL(target).href+'\n'
}
function desktopTarget(text){
 const match=/^\[Desktop Entry\]\r?\nType=Link\r?\nName=[^\r\n]*\r?\nIcon=emblem-symbolic-link\r?\nURL=(file:\/\/\/[^\r\n]+)\r?\n?$/.exec(text)
 if(!match)throw Error('Unsupported shortcut.')
 return fileURLToPath(match[1])
}
async function makeShortcut(target,shell){
 const stat=await f.stat(target)
 if(!stat.isDirectory()&&!stat.isFile())throw Error('Select a file or folder.')
 const ext=windows?'.lnk':'.desktop'
 let tmp,bytes
 if(windows){
  tmp=await f.mkdtemp(p.join(os.tmpdir(),'bp-link-'))
  try{
   const file=p.join(tmp,'shortcut.lnk')
   if(!shell.writeShortcutLink(file,'create',{target,cwd:p.dirname(target)}))throw Error('Could not make a Windows shortcut.')
   bytes=await f.readFile(file)
  }finally{await f.rm(tmp,{recursive:true,force:true})}
 }else bytes=desktopLink(target)
 for(let i=0;i<10000;i++){
  const path=target+' - Shortcut'+(i?' ('+i+')':'')+ext
  try{await f.writeFile(path,bytes,{flag:'wx'});return path}
  catch(e){if(e.code!=='EEXIST')throw e}
 }
 throw Error('Too many shortcuts with this name.')
}
async function resolveShortcut(path,shell){
 let target
 if(windows&&/\.lnk$/i.test(path)){
  const link=shell.readShortcutLink(path)
  if(link.args)throw Error('Shortcuts with command arguments must be opened in Windows.')
  target=link.target
 }else if(!windows&&/ - Shortcut( \(\d+\))?\.desktop$/.test(path)){
  const s=await f.lstat(path)
  if(!s.isFile()||s.size>65536)throw Error('Invalid shortcut.')
  target=desktopTarget(await f.readFile(path,'utf8'))
 }
 if(!target||!p.isAbsolute(target)||/^[/\\]{2}/.test(target))throw Error('Choose a shortcut to a local file or folder.')
 const stat=await f.stat(target).catch(()=>null)
 if(!stat||(!stat.isFile()&&!stat.isDirectory()))throw Error('The shortcut target is missing or unavailable.')
 return {path:target,name:p.basename(target),kind:stat.isDirectory()?'folder':kind(target),size:stat.size,time:stat.mtimeMs}
}
module.exports={makeShortcut,resolveShortcut,desktopLink,desktopTarget}
