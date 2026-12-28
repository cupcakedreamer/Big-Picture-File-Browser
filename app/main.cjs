const {app,BrowserWindow,ipcMain,clipboard,shell,protocol,net,session}=require('electron')
const fs=require('node:fs'),f=fs.promises,p=require('node:path'),os=require('node:os')
const {pathToFileURL}=require('node:url'),{randomUUID}=require('node:crypto')
const {kind,valid,entries,absent,transfer,archive,readArchive,extract}=require('./files.cjs')
const {makeShortcut,resolveShortcut}=require('./shortcuts.cjs')
const win=process.platform==='win32',test=process.argv.includes('--browser-smoke')
process.noAsar=true
const picking=process.argv.includes('--pick-file')
const extension=process.argv.find(x=>x.startsWith('--extension='))?.slice(12)?.toLowerCase()
const startDir=process.argv.find(x=>x.startsWith('--start-dir='))?.slice(12)
const matches=name=>!extension||name.toLowerCase().endsWith('.'+extension)
let picked=false
app.setName('Big Picture File Browser')
if(test)app.setPath('userData',fs.mkdtempSync(p.join(os.tmpdir(),'bp-smoke-')))
protocol.registerSchemesAsPrivileged([{scheme:'diskview',privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true}}])
let windowRef,settings,store,busy=false,generation=0
const {available,keyboardClient}=require('./steam-keyboard.cjs')
const steamKeyboard=!test&&available(process.env)
const requestKeyboard=keyboardClient(url=>shell.openExternal(url,{activate:false}))
const tokens=new Map()
const absolute=s=>{if(typeof s!=='string'||!p.isAbsolute(s)||s.includes('\0'))throw Error('Invalid path');return p.resolve(s)}
const allowed=new Set(['scale','contrast','hidden','sort','pins','recent','reverse'])
function save(changes){
 for(const [k,v] of Object.entries(changes))if(allowed.has(k))settings[k]=v
 fs.writeFileSync(store+'.tmp',JSON.stringify(settings))
 fs.renameSync(store+'.tmp',store)
}
async function places(){
 const home=test?process.env.BP_FIXTURE:app.getPath('home')
 const shortcuts=[['Home',home,'House']]
 if(test){for(const [name,k] of [['Downloads','Download'],['Desktop','Monitor'],['Documents','FileText'],['Pictures','Image'],['Music','Music'],['Videos','Film'],['Steam','Gamepad2']])shortcuts.push([name,p.join(home,name),k])}
 else{
  for(const [key,title,icon] of [['downloads','Downloads','Download'],['desktop','Desktop','Monitor'],['documents','Documents','FileText'],['pictures','Pictures','Image'],['music','Music','Music'],['videos','Videos','Film']]){
   try{shortcuts.push([title,app.getPath(key),icon])}catch{}
  }
  for(const path of [p.join(home,'.local/share/Steam/steamapps/common'),p.join(home,'.steam/steam/steamapps/common'),p.join(home,'.var/app/com.valvesoftware.Steam/data/Steam/steamapps/common'),p.join(process.env['ProgramFiles(x86)']||'/nonexistent','Steam/steamapps/common')]){
   if(fs.existsSync(path)){shortcuts.push(['Steam games',path,'Gamepad2']);break}
  }
 }
 const drives=new Set()
 if(test)drives.add(home)
 else if(win){
  await Promise.all(Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',async l=>{const r=l+':\\';if(await f.stat(r).then(s=>s.isDirectory(),()=>false))drives.add(r)}))
 }else{
  drives.add('/')
  for(const base of ['/run/media/'+os.userInfo().username,'/media/'+os.userInfo().username,'/media','/mnt']){
   for(const d of await f.readdir(base,{withFileTypes:true}).catch(()=>[]))if(d.isDirectory()&&d.name!==os.userInfo().username)drives.add(p.join(base,d.name))
  }
  const mounts=await f.readFile('/proc/self/mountinfo','utf8').catch(()=>'')
  for(const line of mounts.split('\n')){
   const mount=line.split(' ')[4]?.replace(/\\([0-7]{3})/g,(_,code)=>String.fromCharCode(parseInt(code,8)))
   if(/^\/(run\/media|media|mnt)\//.test(mount))drives.add(mount)
  }
 }
 if(!test)for(const drive of drives){
  const games=p.join(drive,'SteamLibrary','steamapps','common')
  const alt=p.join(drive,'steamapps','common')
  const found=await f.stat(games).then(()=>games,()=>f.stat(alt).then(()=>alt,()=>null))
  if(found&&!shortcuts.some(([,dir])=>dir===found))shortcuts.push(['Games · '+(p.basename(drive)||drive),found,'Gamepad2'])
 }
 return {home,picker:picking?{extension,startDir}:null,shortcuts,steamKeyboard,drives:[...drives].sort().map(d=>[test?'Test drive':d==='/'?'File system':win?d:p.basename(d),d,d==='/'||win?'HardDrive':'Usb']),platform:win?'Windows':/steamos/i.test(await f.readFile('/etc/os-release','utf8').catch(()=>''))?'SteamOS':'Linux',settings}
}
const {safeStorage}=require('electron')
function canSave(){
 try{return safeStorage.isEncryptionAvailable()&&(process.platform!=='linux'||['gnome_libsecret','kwallet','kwallet5','kwallet6'].includes(safeStorage.getSelectedStorageBackend()))}
 catch{return false}
}
const vault=()=>p.join(app.getPath('userData'),'archive-passwords')
async function withPassword(path,args,action){
 const stat=await f.stat(path)
 const id=require('node:crypto').createHash('sha256').update(JSON.stringify([path,stat.size,stat.mtimeMs])).digest('hex')
 const file=p.join(vault(),id+'.bin')
 let password=args.password
 if(!password&&canSave()){
  try{password=safeStorage.decryptString(await f.readFile(file))}catch{}
 }
 let value
 try{value=await action(password)}
 catch(e){
  if(e.message!=='PASSWORD')throw e
  const err=Error(password?'Incorrect password or damaged archive. Try again.':'Enter Password')
  err.prompt=true
  throw err
 }
 if(args.remember&&args.password){
  try{
   if(!canSave())throw Error()
   await f.mkdir(vault(),{recursive:true,mode:0o700})
   await f.writeFile(file,safeStorage.encryptString(args.password),{mode:0o600})
  }catch{windowRef.webContents.send('password-warning')}
 }
 return value
}
async function preview(path,args){
 const s=await f.stat(path)
 if(!s.isFile())throw Error('Select a regular file.')
 const type=kind(path)
 if(type==='zip'||type==='archive')return {text:await withPassword(path,args,pw=>readArchive(path,null,undefined,pw))}
 if(type==='pdf'){
  if(s.size>100*1024**2)throw Error('PDF over 100 MB. Use Open externally.')
  return {pdf:await f.readFile(path)}
 }
 if(['image','audio','video'].includes(type)){
  const id=randomUUID()
  tokens.set(id,path)
  if(tokens.size>24)tokens.delete(tokens.keys().next().value)
  return {url:'diskview://media/'+id}
 }
 const file=await f.open(path,'r')
 try{
  const b=Buffer.alloc(Math.min(s.size,1024**2)),{bytesRead}=await file.read(b,0,b.length,0)
  const data=b.subarray(0,bytesRead)
  if(data[0]===255&&data[1]===254)return {text:data.toString('utf16le'),partial:s.size>b.length}
  if(data.includes(0))throw Error('Binary file. No built-in preview.')
  return {text:data.toString(),partial:s.size>b.length}
 }finally{await file.close()}
}
async function execute(op,a){
 if(picking){
  if(op==='settings')return
  if(op==='pick'){
   const file=absolute(a.path)
   if(!matches(file)||!(await f.stat(file)).isFile())throw Error('Select a matching file.')
   if(!picked){
    picked=true
    process.stdout.write('BPFILE '+JSON.stringify(file)+'\n',()=>app.quit())
   }
   return
  }
  if(!['read','places','full','cancel','quit','steamKeyboard','preview'].includes(op))throw Error('Unavailable while choosing a file.')
 }
 if(op==='forgetPasswords'){
  for(const name of await f.readdir(vault()).catch(()=>[]))if(/^[a-f0-9]{64}\.bin$/.test(name))await f.unlink(p.join(vault(),name))
  return true
 }
 if(op==='steamKeyboard')return steamKeyboard&&(a.close||windowRef.isFocused())&&requestKeyboard(a)
 if(op==='places')return places()
 if(op==='settings')return save(a)
 if(op==='cancel'){generation++;return}
 if(op==='full')return windowRef.setFullScreen(!windowRef.isFullScreen())
 if(op==='quit'){if(!busy)app.quit();return}
 if(op==='copyPaths'){
  if(!Array.isArray(a.items)||!a.items.length)throw Error('Select a file or folder.')
  clipboard.writeText(a.items.map(absolute).join(os.EOL))
  return
 }
 const path=absolute(a.path)
 if(op==='read'){
  const token=++generation
  const result=await entries(path,a.query||'',a.hidden,()=>token===generation)
  if(!result)return null
  if(picking)result.rows=result.rows.filter(r=>r.kind==='folder'||matches(r.name))
  const stats=await f.statfs(path).catch(()=>null)
  const crumbs=[]
  for(let cur=path;;cur=p.dirname(cur)){
   crumbs.unshift([p.basename(cur)||cur,cur])
   if(p.dirname(cur)===cur)break
  }
  return {...result,crumbs,space:stats&&[stats.bavail*stats.bsize,stats.blocks*stats.bsize]}
 }
 if(op==='resolveShortcut')return resolveShortcut(path,shell)
 if(op==='preview')return preview(path,a)
 if(op==='external'){
  if(!['image','video','audio','pdf','document','text'].includes(kind(path))||/\.(desktop|bat|cmd|js|mjs|sh|py|cjs|html?|svg)$/i.test(path))throw Error('External launch disabled for this file type.')
  if(!(await f.stat(path)).isFile())throw Error('Select a file.')
  const msg=await shell.openPath(path)
  if(msg)throw Error(msg)
  return
 }
 if(busy)throw Error('Another operation is in progress.')
 busy=true
 try{
  const paths=(a.items||[]).map(absolute)
  const progress=msg=>windowRef.webContents.send('progress',msg)
  const target=a.name?p.join(op==='rename'?p.dirname(path):path,valid(a.name)):null
  if(op==='shortcut'){const link=await makeShortcut(absolute(a.source),shell);return {folder:p.dirname(link),link}}
  if(op==='mkdir'){await f.mkdir(target);return target}
  if(op==='touch'){await f.writeFile(target,a.template==='json'?'{}'+os.EOL:'',{flag:'wx'});return target}
  if(op==='rename'){await absent(target);await f.rename(path,target);return target}
  if(op==='paste')return await transfer(paths,path,a.move,x=>shell.trashItem(x),progress)
  if(op==='archive')return await archive(paths,target,progress)
  if(op==='extract')return await withPassword(paths[0],a,pw=>extract(paths[0],progress,pw))
  if(op==='trash'){
   for(const item of paths){
    if(item===p.parse(item).root)throw Error('Cannot trash a drive.')
    progress(p.basename(item))
    await shell.trashItem(item)
   }
   return
  }
  throw Error('Unknown operation.')
 }finally{busy=false}
}
app.whenReady().then(()=>{
 store=p.join(app.getPath('userData'),'preferences.json')
 settings={pins:[],recent:[],scale:1,sort:'Name',hidden:false,contrast:false,reverse:false}
 try{Object.assign(settings,JSON.parse(fs.readFileSync(store,'utf8')))}catch{}
 protocol.handle('diskview',req=>{
  const path=tokens.get(new URL(req.url).pathname.slice(1))
  if(!path)return new Response(null,{status:404})
  const range=req.headers.get('range')
  return net.fetch(pathToFileURL(path).href,{headers:range?{Range:range}:{}})
 })
 session.defaultSession.setPermissionRequestHandler((_wc,_perm,reply)=>reply(false))
 const w=windowRef=new BrowserWindow({width:1280,height:800,minWidth:800,minHeight:520,useContentSize:true,icon:p.join(__dirname,'icon.png'),show:false,fullscreen:!test,autoHideMenuBar:true,backgroundColor:'#0c1525',webPreferences:{preload:p.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}})
 w.setMenu(null)
 w.on('close',e=>{if(busy)e.preventDefault()})
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 w.webContents.on('will-navigate',e=>e.preventDefault())
 ipcMain.handle('browser',async(e,op,a={})=>{
  if(e.senderFrame!==w.webContents.mainFrame)throw Error('Unexpected frame')
  try{return {value:await execute(op,a)}}catch(err){return {error:err.message,prompt:err.prompt,canSave:err.prompt&&canSave()}}
 })
 w.once('ready-to-show',()=>{w.show();if(picking)process.stdout.write('BPREADY\n')})
 w.loadFile(p.join(__dirname,'index.html'))
})
app.on('window-all-closed',()=>app.quit())
