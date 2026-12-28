const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[k]||icons.File).map(([tag,attr])=>'<'+tag+' '+Object.entries(attr).map(([a,b])=>a+'="'+esc(b)+'"').join(' ')+'/>').join('')+'</svg>'
const format=n=>{if(n==null)return 'Unknown';let i=0;while(n>=1024&&i<5){n/=1024;i++}return +n.toFixed(i?1:0)+' '+['B','KB','MB','GB','TB','PB'][i]}
const types={shortcut:['ExternalLink','#79ddff','Shortcut'],folder:['Folder','#efa93d','Folder'],text:['FileText','#8acafa','Text'],image:['FileImage','#c5a3ff','Image'],audio:['FileAudio','#56e1b1','Audio'],video:['FileVideo','#ff9bab','Video'],zip:['FileArchive','#ffbf66','ZIP archive'],archive:['FileArchive','#ffbf66','Archive'],document:['FileText','#69bcff','Document'],pdf:['FileText','#ff998a','PDF'],file:['File','#adc6df','File']}
const shorten=path=>path.split(/[\\/]/).filter(Boolean).pop()||path
const time=t=>t?new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'Unknown'
let cfg,places,dirs=[],side=0,pane='files',data,rows=[],at=0,back=[],forward=[],selected=new Set(),clip,query='',dialog,serial=0,delay,previewId=0,message,controller=false
const current=()=>rows[at]
async function call(op,args){const result=await disk.call(op,args);if(result.error)throw Object.assign(Error(result.error),{prompt:result.prompt,canSave:result.canSave});return result.value}
function toast(text){clearTimeout(message);$('toast').textContent=text;message=setTimeout(()=>$('toast').textContent='',3600)}
function save(fields){Object.assign(cfg,fields);call('settings',fields).catch(e=>toast(e.message))}
function scale(){
 const base=Math.min(innerWidth/64,innerHeight/38)
 document.documentElement.style.fontSize=Math.max(13,Math.min(30,base)*cfg.scale)+'px'
 document.body.classList.toggle('large',cfg.scale>1.16||innerWidth<950)
 document.body.classList.toggle('contrast',cfg.contrast)
}
function clock(){$('clock').textContent=new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}
function btn(key,label,action,cls=''){return '<button class="'+cls+'" data-do="'+action+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+icon(key)+(cls.includes('square')?'':'<span class="cut">'+esc(label)+'</span>')+'</button>'}
function drawerHints(){
 const el=document.querySelector('.drawerHints')
 if(el)el.innerHTML='<kbd>'+(controller?'A':'Enter')+'</kbd> Select <kbd>'+(controller?'B':'Esc')+'</kbd> Back'
}
function hints(){
 drawerHints()
 const hint=(key,text,extra='')=>'<span class="hint '+extra+'"><kbd class="'+(key.length===1?'round '+key:'')+'">'+key+'</kbd>'+text+'</span>'
 $('bar').innerHTML='<button class="menuKey" data-do="menu" aria-label="Folder menu">'+hint(controller?'☰':'Esc','Menu')+'</button>'+(controller?hint('LB','Back','optional')+hint('RB','Forward','optional'):hint('Ctrl F','Search','optional'))+'<div class="grow"></div>'+hint(controller?'X':'Space','Select')+hint(controller?'Y':'F2','Actions')+hint(controller?'B':'Backspace','Up')+hint(controller?'A':'Enter','Open')
 if(places.picker)$('bar').innerHTML='<button class="menuKey" data-do="quit">'+hint(controller?'B':'Esc','Cancel')+'</button><div class="grow"></div>'+hint(controller?'Y':'Backspace','Up')+hint(controller?'A':'Enter',current()?.kind==='folder'?'Open folder':'Select file')
 $('pad').innerHTML=controller?icon('Gamepad2'):''
}
function drawHeader(){
 $('platform').innerHTML=icon('Monitor')+esc(places.platform)
 $('tools').innerHTML=btn('Search','Search','search','square')+btn('Settings','Settings','settings','square')+btn('Power','Quit','quit','square')
 if(places.picker){
  document.querySelector('h1').textContent='Select file'+(places.picker.extension?' · .'+places.picker.extension:'')
  $('tools').innerHTML=btn('Search','Search','search','square')+btn('X','Cancel','quit')
 }
 clock();hints()
}
function nav(){
 dirs=[]
 let html=''
 const section=(name,arr)=>{
  if(!arr.length)return
  html+='<div class="label">'+name+'</div>'
  for(const [label,path,k] of arr){
   const index=dirs.length
   dirs.push(path)
   html+=btn(k,label,'side:'+index,(pane==='side'&&side===index?'focus':path===data?.root?'active':''))
  }
 }
 section('Places',places.shortcuts)
 section('Pinned',cfg.pins.map(p=>[shorten(p),p,'Star']))
 section('Devices',places.drives)
 $('places').innerHTML=html
 if(pane==='side')$('places').querySelector('.focus')?.scrollIntoView({block:'nearest'})
 const [free,total]=data?.space||[]
 $('capacity').innerHTML=total?'<div class="flex">'+icon('HardDrive')+' Storage</div><div class="track"><i style="width:'+Math.round(100-100*free/total)+'%"></i></div>'+format(free)+' free of '+format(total):''
}

function sort(){
 const coll=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'})
 rows=data.rows.sort((a,b)=>{
  const diff=Number(b.kind==='folder')-Number(a.kind==='folder')
  const key=cfg.sort==='Size'?b.size-a.size:cfg.sort==='Modified'?b.time-a.time:cfg.sort==='Type'?coll.compare(a.kind,b.kind):0
  return diff||(cfg.reverse?-1:1)*(key||coll.compare(a.name,b.name))
 })
}
async function load(path,term='',focus,history=true){
 const id=++serial
 clearTimeout(delay)
 delay=setTimeout(()=>{if(id===serial&&!dialog)popup('loading','Reading files…',term?'Searching subfolders. Press B or Escape to cancel.':'Press B or Escape to cancel.')},300)
 try{
  const next=await call('read',{path,query:term,hidden:cfg.hidden})
  if(!next||serial!==id)return false
  if(data&&history&&(next.root!==data.root||term!==query)){
   back.push({path:data.root,term:query,focus:current()?.path});forward=[];if(back.length>120)back.shift()
  }
  if(data&&next.root!==data.root&&!term)save({recent:[data.root,...cfg.recent.filter(x=>x!==data.root)].slice(0,14)})
  $('toast').textContent='';data=next;query=term;selected.clear();sort();at=Math.max(0,rows.findIndex(r=>r.path===focus))
  pane='files';$('list').scrollTop=0;refresh();return true
 }catch(e){if(id===serial)failure(e)}
 finally{if(id===serial){clearTimeout(delay);if(dialog?.type==='loading')closeDialog()}}
}
function reload(){return load(data.root,query,current()?.path,false)}
async function historyMove(from,to){
 if(!from.length)return toast('No more history')
 const old={path:data.root,term:query,focus:current()?.path},next=from.at(-1)
 if(await load(next.path,next.term,next.focus,false)){from.pop();to.push(old)}
}
function up(){
 if(query)return load(data.root)
 if(data.parent===data.root)return menu()
 return load(data.parent,'',data.root)
}
function refresh(){
 nav()
 const crumbs=data.root===places.home?[['Home',places.home]]:data.crumbs.slice(-3)
 $('crumbs').innerHTML=btn('ArrowUp','Parent folder','up','square')+crumbs.map(([name],i)=>'<button data-do="crumb:'+i+'" class="'+(i===crumbs.length-1?'current':'')+'"><span class="cut">'+esc(name)+'</span></button>').join(icon('ChevronRight'))
 $('crumbs').title=data.root
 $('summary').innerHTML='<span class="grow cut">'+(query?'Results · '+esc(query):'Name')+'</span>'+btn('ArrowDownWideNarrow','Sort · '+cfg.sort+(cfg.reverse?' (reverse)':''),'sort')+btn('MoreHorizontal','Folder menu','menu','square')
 draw(true);detail()
}
function draw(follow=false){
 const el=$('list'),h=parseFloat(getComputedStyle(document.documentElement).fontSize)*3.06
 if(!rows.length&&places.picker)el.innerHTML='<div class="empty">No matching files'+btn('ArrowUp','Up','up','btn')+'</div>'
 else if(!rows.length)el.innerHTML='<div class="empty">'+icon(query?'FolderSearch':'FolderOpen')+(query?'No matching files':'This folder is empty')+btn(query?'ArrowLeft':'FilePlus',query?'Clear search':'New File →',query?'up':'newFile','btn')+'</div>'
 else{
  let y=el.scrollTop
  if(follow){if(at*h<y)y=at*h;if((at+1)*h>y+el.clientHeight)y=(at+1)*h-el.clientHeight}
  const first=Math.max(0,Math.floor(y/h)-3),end=Math.min(rows.length,first+Math.ceil(el.clientHeight/h)+7)
  let html='<div style="height:'+rows.length*h+'px;position:relative">'
  for(let i=first;i<end;i++){
   const r=rows[i],marked=selected.has(r.path),[k,color]=types[r.kind]
   html+='<button class="row '+(pane==='files'&&at===i?'focus ':at===i?'active ':'')+(marked?'selected':'')+'" data-row="'+i+'" style="top:'+i*h+'px" title="'+esc(r.path)+'">'+(selected.size?icon(marked?'CheckSquare':'Square'):'')+'<span class="fileicon '+r.kind+'" style="--ink:'+color+'">'+icon(k)+'</span><span class="name cut grow">'+esc(r.name)+(r.sub?'<small class="cut">'+esc(r.sub)+'</small>':'')+'</span>'+(r.link?icon('Link2'):'')+(cfg.pins.includes(r.path)?icon('Star'):'')+(r.kind==='folder'?icon('ChevronRight'):'<small>'+format(r.size)+'</small>')+'</button>'
  }
  el.innerHTML=html+'</div>'
  if(follow)el.scrollTop=y
 }
 $('footnote').innerHTML='<span class="cut">'+(selected.size?selected.size+' selected':rows.length+' item'+(rows.length===1?'':'s'))+(data.partial?' · Limited results':'')+(data.skipped?' · '+data.skipped+' unreadable':'')+'</span><div class="grow"></div>'+(clip?btn('ClipboardPaste','Paste '+clip.paths.length,'paste'):cfg.hidden?'Hidden files shown':'')+(query?btn('X','Clear','up'):'')
}
function detail(){
 const r=current(),el=$('detail'),id=++previewId
 if(places.picker){
  hints()
  if(!r){el.innerHTML=btn('ArrowUp','Up','up','btn')+btn('X','Cancel','quit','btn');return}
 }
 if(!r){el.innerHTML='<div class="label">Folder</div><h2>'+esc(shorten(data.root))+'</h2>'+btn('FilePlus','New File →','newFile','btn')+(clip?btn('ClipboardPaste','Paste here','paste','btn'):'');return}
 const [k,color,label]=types[r.kind]
 const folder=r.kind==='folder'
 el.innerHTML='<div class="hero" style="color:'+color+';--hue:'+color+'55">'+(folder?'<div class="bigfolder"><i></i></div>':icon(k))+'</div><div><div class="tag">'+label+(r.link?' · Link':'')+'</div><h2>'+esc(r.name)+'</h2></div><dl>'+(folder?'':'<div><dt>Size</dt><dd>'+format(r.size)+'</dd></div>')+'<div><dt>Modified</dt><dd>'+time(r.time)+'</dd></div></dl><div class="grow"></div>'+btn(folder?'FolderOpen':'Eye',folder?'Open folder':r.kind==='shortcut'?'Open shortcut':'View file','open','btn primary')+btn('MoreHorizontal','Actions','actions','btn')
 if(places.picker){
  el.querySelector('[data-do="actions"]').outerHTML=btn('X','Cancel','quit','btn')
  if(!folder)el.querySelector('[data-do="open"]').outerHTML=btn('Check','Select file','open','btn primary')
 }
 el.scrollTop=0
 if(r.kind==='image'&&r.size<25000000)setTimeout(async()=>{
  if(id!==previewId)return
  try{const {url}=await call('preview',r);if(id===previewId&&url){const img=new Image();img.alt=r.name;img.onload=()=>{if(id===previewId)el.querySelector('.hero').append(img)};img.src=url}}catch{}
 },155)
}
function focusRow(i,change=true){
 pane='files';at=Math.max(0,Math.min(rows.length-1,i));nav();draw(change);detail()
}
function mark(){if(places.picker)return;const r=current();if(!r)return;selected.has(r.path)?selected.delete(r.path):selected.add(r.path);draw()}
async function openRow(){
 if(pane==='side')return load(dirs[side]||places.home)
 const r=current()
 if(!r)return menu()
 if(r.kind==='folder')return load(r.path)
 if(places.picker)return call('pick',{path:r.path}).catch(failure)
 if(r.kind==='shortcut'){
  const ticket=++serial
  try{
   const item=await call('resolveShortcut',{path:r.path})
   if(ticket!==serial||dialog||current()!==r)return
   return item.kind==='folder'?load(item.path):view(item)
  }catch(e){if(ticket===serial)failure(e)}
  return
 }
 view(r)
}
function closeDialog(){
 dialog?.closeSteam?.()
 if(dialog?.type==='view'){dialog.doc?.loadingTask.destroy();$('surface')?.querySelectorAll('video,audio').forEach(m=>{m.pause();m.removeAttribute('src');m.load()})}
 if(dialog?.type==='loading'){serial++;call('cancel')}
 dialog=null;$('modal').innerHTML=''
}
function popup(type,title,desc='',options=[]){
 $('toast').textContent=''
 if(dialog?.type==='view')closeDialog()
 dialog={type,options,index:0}
 $('modal').innerHTML='<div class="dialog" role="dialog"><h2>'+esc(title)+'</h2>'+(desc?'<div class="description">'+esc(desc)+'</div>':'')+(options.length?'<div class="scroll">'+options.map(([k,label,,danger],i)=>btn(k,label,'pick:'+i,danger?'danger':'')).join('')+'</div>':'')+'</div>'
 highlight()
}
function highlight(){
 const buttons=$('modal').querySelectorAll('[data-do^="pick:"]')
 buttons.forEach((b,i)=>b.classList.toggle('focus',i===dialog.index))
 buttons[dialog.index]?.scrollIntoView({block:'nearest'})
}
function choose(i){
 const fn=dialog?.options[i]?.[2]
 if(!fn)return
 if(dialog.type!=='keyboard')closeDialog()
 fn()
}
const cancel=['X','Cancel',()=>{}]
function confirm(title,desc,label,fn){popup('menu',title,desc,[cancel,['Check',label,fn,true]])}
function failure(e){popup('menu','Couldn’t complete that',e.message||String(e),[['ArrowLeft','Back',()=>{if(!data)load(places.home)}]])}
function pin(path){
 const has=cfg.pins.includes(path)
 save({pins:has?cfg.pins.filter(x=>x!==path):[path,...cfg.pins]});refresh();toast(has?'Unpinned':'Pinned to Places')
}
const newOption=backTo=>['FilePlus','New File →',()=>newMenu(backTo)]
function newMenu(backTo){
 const formats=[['Text file','txt'],['Markdown','md'],['CSV table','csv'],['JSON','json'],['INI settings','ini'],['Empty file','']]
 popup('new','New File',data.root,[
  ['FolderPlus','Folder',folder],
  ...formats.map(([label,ext])=>['FileText',label+(ext?' (.'+ext+')':''),()=>keyboard(label,'',name=>{
   if(ext&&!name.toLowerCase().endsWith('.'+ext))name+='.'+ext
   work('touch',{name,template:ext})
  })]),
  ['ArrowLeft','Back',backTo]
 ])
 dialog.backTo=backTo
}
function menu(){
 if(places.picker)return popup('drawer','Select file',data.root,[
  ['Search','Search folder',search],['ArrowUp','Parent folder',up],['FolderInput','Go to path',()=>keyboard('Go to path',data.root,path=>load(path))],['Clock3','Recent folders',recent],['RefreshCw','Refresh',reload],['X','Cancel selection',quit]])
 const p=data.root
 popup('drawer','Folder menu',p,[
 ...(clip?[['ClipboardPaste','Paste here ('+clip.paths.length+')',paste],['X','Clear clipboard',()=>{clip=null;draw()}]]:[]),
 ['Search','Search folder',search],newOption(menu),
 ['FolderInput','Copy folder path',()=>copyPaths([p])],
 ['Star',cfg.pins.includes(p)?'Unpin this folder':'Pin this folder',()=>pin(p)],
 ['Clock3','Recent folders',recent],['FolderInput','Go to path',()=>keyboard('Go to path',p,path=>load(path))],
 ['ArrowDownWideNarrow','Sort files',sortMenu],['RefreshCw','Refresh',rescan],['Settings','Settings',settings],
 ['Power','Quit',quit]])
 const box=$('modal').firstElementChild
 box.classList.add('drawer')
 box.setAttribute('aria-label','Folder menu')
 box.querySelector('.description').title=p
 box.insertAdjacentHTML('beforeend','<div class="drawerHints"></div>')
 drawerHints()
}
async function rescan(){places=await call('places');side=0;await reload()}
function recent(){
 popup('menu','Recent folders',cfg.recent.length?'':'Folders you leave will appear here.',[
 ...cfg.recent.map(p=>['Folder',p,()=>load(p)]),...(cfg.recent.length?[['X','Clear history',()=>save({recent:[]})]]:[]),cancel])
}
function sortMenu(){popup('menu','Sort by','Folders stay first.',[...['Name','Type','Size','Modified'].map(k=>[cfg.sort===k?'Check':'ArrowDownWideNarrow',k,()=>{const r=current();save({sort:k,reverse:false});sort();at=Math.max(0,rows.indexOf(r));refresh()}]),['RefreshCw','Reverse order',()=>{save({reverse:!cfg.reverse});sort();refresh()}],cancel])}
function settings(){
 const toggle=(k,v)=>{save({[k]:v});scale();refresh();settings()}
 popup('menu','Settings','Changes are saved on this device.',[
 ['Type','Text size · '+Math.round(cfg.scale*100)+'%',()=>toggle('scale',cfg.scale===1?1.15:cfg.scale===1.15?1.32:1)],
 ['Contrast','High contrast · '+(cfg.contrast?'On':'Off'),()=>toggle('contrast',!cfg.contrast)],
 ['Eye','Hidden files · '+(cfg.hidden?'On':'Off'),()=>{save({hidden:!cfg.hidden});reload()}],
 ['Maximize','Toggle full screen',()=>call('full')],
 ['Trash2','Forget saved archive passwords',()=>confirm('Forget saved passwords?','All archive passwords saved by this browser will be removed.','Forget all',()=>call('forgetPasswords').then(()=>toast('Passwords removed')).catch(failure))],
 ['Gamepad2','Controls',()=>popup('menu','Controls','D-pad or left stick to browse. Left opens Places. Right returns to the list. Click the right stick to cycle text sizes. A opens, B goes up, X selects and Y shows actions. LB and RB go back and forward. Menu opens folder tools. View searches. Use the right stick to scroll previews. F11 toggles full screen. Ctrl + and − change text size.',[['Check','Done',()=>{}]])],
 ['Power','Quit',quit],['Check','Done',()=>{}]])
}
function quit(){return call('quit')}
const folder=()=>keyboard('New folder','',name=>work('mkdir',{name}))
const search=()=>keyboard('Search subfolders',query,term=>load(data.root,term.trim()))
async function copyPaths(items){
 try{
  await call('copyPaths',{items})
  toast(items.length===1?'Path copied to clipboard':items.length+' paths copied to clipboard')
 }catch(e){failure(e)}
}
function copy(move){
 if(!current())return
 clip={paths:selected.size?[...selected]:[current().path],move}
 selected.clear();draw();toast((move?'Moving ':'Copied ')+clip.paths.length+' · Open a destination and choose Paste')
}
function paste(){
 if(!clip)return
 const args={items:clip.paths,move:clip.move}
 if(clip.move)confirm('Move '+clip.paths.length+' here?',data.root+' — Across drives, the originals go to Trash after copying.','Move here',()=>work('paste',args))
 else work('paste',args)
}
function actions(){
 if(places.picker)return menu()
 const r=current()
 if(pane==='side')return pin(dirs[side]||places.home)
 if(!r)return menu()
 const items=selected.size?[...selected]:[r.path],one=!selected.size
 const options=[
 ...(items.length===1&&rows.some(row=>row.path===items[0]&&['zip','archive'].includes(row.kind))?[['PackageOpen','Extract into new folder',()=>work('extract',{items})]]:[]),
 ...(clip?[['ClipboardPaste','Paste into current folder',paste]]:[]),
 ...(one?[['CheckSquare','Select',mark]]:[['X','Clear selection',()=>{selected.clear();draw()}]]),
 ['Copy','Copy',()=>copy(false)],
 ['FolderInput',items.length===1?'Copy file path':'Copy file paths',()=>copyPaths(items)],
 ['Scissors','Cut to move',()=>copy(true)],
 ...(one?[['Pencil','Rename',()=>keyboard('Rename',r.name,name=>work('rename',{path:r.path,name}))]]:[]),
 ...(one&&r.kind==='folder'?[['Star',cfg.pins.includes(r.path)?'Unpin folder':'Pin folder',()=>pin(r.path)]]:[]),
 ['Archive','Create ZIP',()=>keyboard('ZIP name',one?r.name+'.zip':'Archive.zip',name=>work('archive',{items,name:/\.zip$/i.test(name)?name:name+'.zip'}))],
 newOption(actions),
 ...(items.length===1&&rows.some(row=>row.path===items[0]&&row.kind!=='shortcut')?[['ExternalLink','Make a shortcut',()=>work('shortcut',{source:items[0]})]]:[]),
 ...(one?[['Info','Properties',()=>popup('menu',r.name,r.path+' · '+types[r.kind][2]+(r.kind==='folder'?'':' · '+format(r.size))+' · '+time(r.time),[['Check','Done',()=>{}]])],
 ...(r.kind!=='folder'?[['ExternalLink','Open externally',()=>confirm('Open with another app?',r.path,'Open',()=>call('external',r).catch(failure))]]:[])]:[]),
 ['Trash2','Move to Trash',()=>confirm('Move to Trash?',items.slice(0,4).join(' • ')+(items.length>4?' and '+(items.length-4)+' more':''),'Trash '+items.length+' item(s)',()=>work('trash',{items})),true],cancel]
 popup('menu',one?r.name:items.length+' selected','',options)
}
async function work(op,args){
 popup('busy','Working…','Please wait')
 try{
  const target=await call(op,{path:data.root,...args})
  if(op==='extract')selected.clear()
  if(op==='paste'&&args.move)clip=null
  if(op==='shortcut'){
   closeDialog();if(await load(target.folder,'',target.link,!!query))toast('Shortcut created · Cut to move it');return
  }
  closeDialog();await load(data.root,op==='trash'||op==='extract'?query:'',target,false);toast(saveFailed?'Extracted, but password could not be saved':'Done');saveFailed=false
 }catch(e){closeDialog();if(e.prompt)return passwordPrompt(e,c=>work(op,{...args,...c}));await reload();failure(e)}
}
disk.progress(msg=>{if(dialog?.type==='busy')$('modal').querySelector('.description').textContent=msg})

let saveFailed=false
disk.passwordWarning(()=>{saveFailed=true})
function passwordPrompt(error,retry){
 keyboard('Enter Password','',(password,remember)=>retry({password,remember}),error)
}
function keyboard(title,value,submit,secret){
 popup('keyboard',title)
 const d=dialog,box=$('modal').firstElementChild
 box.classList.add('keyboard')
 box.insertAdjacentHTML('beforeend','<input id="entry" aria-label="'+esc(title)+'" spellcheck="false"><div class="keys scroll"></div><div class="muted">X erase · Y space · LB / RB cursor · Menu or Enter done · B cancel</div>')
 const input=$('entry')
 if(secret){
  input.type='password'
  input.autocomplete='off'
  input.placeholder=secret.message==='Enter Password'?'Password':secret.message
  input.insertAdjacentHTML('afterend','<label class="remember"><input type="checkbox" id="remember" '+(secret.canSave?'':'disabled')+'> Save Password? <small>'+(secret.canSave?'LT to toggle':'Secure storage unavailable')+'</small></label>')
  const check=$('remember')
  check.onchange=()=>input.focus()
  d.toggleSave=()=>{if(!check.disabled)check.checked=!check.checked}
 }
 input.value=value;input.focus();input.setSelectionRange(value.length,value.length)
 d.done=()=>{if(secret){if(!input.value)return toast('Enter a password');const pw=input.value,remember=$('remember').checked;input.value='';closeDialog();return submit(pw,remember)}if(!input.value.trim()&&title!=='Search subfolders')return toast('Enter a name');const v=input.value;closeDialog();submit(v)}
 d.insert=s=>{
  const a=input.selectionStart,b=input.selectionEnd
  input.setRangeText(s??'',s===null&&a===b?Math.max(0,a-1):a,b,'end');input.focus()
 }
 d.cursor=delta=>{let n=Math.max(0,input.selectionStart+delta);input.setSelectionRange(n,n);input.focus()}
 function keys(){
  const letters='1234567890qwertyuiopasdfghjkl-zxcvbnm._/'
  const symbols='!@#$%^&*()[]{}~+=,;:|?<>\\'+'"\''+'€'
  const chars=d.symbols?symbols.padEnd(40,' '):d.shift?letters.toUpperCase():letters
  d.options=[...[...chars].map(c=>[null,c,()=>d.insert(c)]),
   [null,'Shift',()=>{d.shift=!d.shift;d.symbols=false;keys()}],[null,d.symbols?'ABC':'#+=',()=>{d.symbols=!d.symbols;keys()}],
   [null,'Space',()=>d.insert(' ')],[null,'Erase',()=>d.insert(null)],[null,'Done',d.done]]
  box.querySelector('.keys').innerHTML=d.options.map(([,label],i)=>'<button tabindex="-1" style="grid-column:span '+(i>=40?2:1)+'" data-do="pick:'+i+'">'+esc(label)+'</button>').join('')
  highlight()
 }
 keys()
 if(!places.steamKeyboard)return
 const id=++keyboardId
 const grid=box.querySelector('.keys'),help=grid.nextElementSibling
 const switcher=document.createElement('button')
 switcher.className='localKeys'
 switcher.textContent='Use built-in keyboard (F2)'
 switcher.onclick=e=>{e.stopPropagation();d.localKeys?.()}
 box.append(switcher)
 box.classList.add('steamInput')
 grid.hidden=help.hidden=true
 const close=()=>{clearTimeout(timer);call('steamKeyboard',{close:true,id}).catch(()=>{})}
 d.closeSteam=close
 d.localKeys=()=>{
  if(dialog!==d||!d.closeSteam)return
  close()
  delete d.closeSteam
  delete d.localKeys
  switcher.remove()
  box.classList.remove('steamInput')
  grid.hidden=help.hidden=false
  input.focus()
  highlight()
 }
 const r=input.getBoundingClientRect(),px=n=>Math.max(0,Math.round(n*devicePixelRatio))
 const timer=setTimeout(()=>d.localKeys?.(),1800)
 call('steamKeyboard',{id,x:px(r.x),y:px(r.y),width:px(r.width),height:px(r.height)}).then(sent=>{
  clearTimeout(timer)
  if(!sent)d.localKeys?.()
 }).catch(()=>d.localKeys?.())
}
let keyboardId=0
let pdfModule
async function view(r,credentials={}){
 $('toast').textContent=''
 const d=dialog={type:'view',zoom:1,page:1,kind:r.kind}
 $('modal').innerHTML='<div class="viewer"><div class="flex">'+icon(types[r.kind][0])+'<span class="cut grow">'+esc(r.name)+'</span>'+btn('X','Close','close','square')+'</div><div id="surface"><div class="empty">Loading…</div></div><div id="vtools" class="flex"></div></div>'
 const s=$('surface'),tools=$('vtools')
 try{
  const result=await call('preview',{...r,...credentials})
  if(dialog!==d)return
  s.innerHTML=''
  tools.innerHTML='<span class="grow muted">↑ ↓ Scroll &nbsp; · &nbsp; LB / RB Zoom &nbsp; · &nbsp; B Back</span>'+btn('ZoomOut','Smaller','less','square')+btn('ZoomIn','Larger','more','square')
  if(result.pdf){
   pdfModule??=await import('./node_modules/pdfjs-dist/build/pdf.min.mjs')
   pdfModule.GlobalWorkerOptions.workerSrc=new URL('./node_modules/pdfjs-dist/build/pdf.worker.min.mjs',location.href).href
   const root=new URL('./node_modules/pdfjs-dist/',location.href).href
   const doc=await pdfModule.getDocument({data:new Uint8Array(result.pdf),isEvalSupported:false,wasmUrl:root+'wasm/',standardFontDataUrl:root+'standard_fonts/',cMapUrl:root+'cmaps/',cMapPacked:true}).promise
   if(dialog!==d){doc.loadingTask.destroy();return}
   d.doc=doc
   tools.insertAdjacentHTML('afterbegin',btn('ArrowLeft','Previous page','prev','square')+'<span id="page"></span>'+btn('ArrowRight','Next page','next','square'))
   d.render=async()=>{
    const token=d.renderId=Symbol()
    const page=await doc.getPage(d.page)
    if(dialog!==d||token!==d.renderId)return
    $('page').textContent=d.page+' / '+doc.numPages
    const base=page.getViewport({scale:1}),mult=Math.min(s.clientWidth*d.zoom/base.width,Math.sqrt(12000000/(base.width*base.height)))
    const vp=page.getViewport({scale:mult}),canvas=document.createElement('canvas')
    canvas.width=vp.width;canvas.height=vp.height
    await page.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise
    if(dialog===d&&token===d.renderId){s.replaceChildren(canvas);s.scrollTop=0}
   }
   await d.render()
  }else if(result.text!=null){
   if(['archive','zip'].includes(r.kind)){
    d.extract=()=>work('extract',{items:[r.path],password:credentials.password})
    tools.querySelector('span').textContent='Scroll  /  LB RB Zoom  /  B Back'
    tools.insertAdjacentHTML('afterbegin',btn('PackageOpen','Y Extract','extract'))
   }
   const pre=document.createElement('pre')
   pre.textContent=result.text+(result.partial?'\n\n[Preview limited to 1 MiB]':'')
   s.append(pre)
   d.render=()=>pre.style.fontSize=d.zoom*1.05+'rem'
  }else if(r.kind==='image'){
   tools.querySelector('span').textContent='← → Images  ·  LB / RB Zoom  ·  B Back'
   const img=new Image()
   img.alt=r.name
   img.onerror=()=>{if(dialog===d)failure(Error('Unsupported or damaged image.'))}
   img.src=result.url;s.append(img)
   d.render=()=>{img.style.width=img.style.height=d.zoom*100+'%'}
   d.render()
  }else{
   const m=d.media=document.createElement(r.kind)
   m.controls=true;m.style.maxHeight='100%'
   if(r.kind==='audio')s.innerHTML='<div class="audio">'+icon('Music')+'</div>'
   else m.style.width=m.style.height='100%'
   s.append(m)
   tools.innerHTML=btn('Play','Play / pause','toggle')+'<span class="muted">A Play / pause · ← → Seek · ↑ ↓ Volume · B Back</span>'
   m.onerror=()=>{if(dialog===d)failure(Error('This media format could not be decoded. Try Open externally.'))}
   m.src=result.url;m.play().catch(()=>{})
  }
  if(saveFailed){toast('Password could not be saved');saveFailed=false}
 }catch(e){if(dialog===d){if(e.prompt)return passwordPrompt(e,c=>view(r,c));failure(e)}}
}
function viewer(key){
 const d=dialog,s=$('surface'),m=d.media
 if(key==='b'||key==='menu')return closeDialog()
 if(key==='y'&&d.extract)return d.extract()
 if(d.kind==='image'&&(key==='left'||key==='right')){
  const step=key==='left'?-1:1
  for(let i=1;i<rows.length;i++){
   const n=(at+i*step+rows.length)%rows.length
   if(rows[n].kind!=='image')continue
   focusRow(n)
   return view(rows[n])
  }
  return
 }
 if(m){
  if(key==='a'||key==='x')m.paused?m.play().catch(()=>{}):m.pause()
  if(['left','right'].includes(key))m.currentTime=Math.max(0,m.currentTime+(key==='left'?-10:10))
  if(['up','down'].includes(key))m.volume=Math.max(0,Math.min(1,m.volume+(key==='up'?.05:-.05)))
 }else if(['rb','lb','x'].includes(key)){
  d.zoom=key==='x'?1:Math.min(4,Math.max(.6,d.zoom+(key==='rb'?.2:-.2)));d.render?.()?.catch?.(failure)
 }else if(d.doc&&(['left','right'].includes(key)&&d.zoom<=1.01||['rt','lt'].includes(key))){
  d.page=Math.min(d.doc.numPages,Math.max(1,d.page+(['left','lt'].includes(key)?-1:1)))
  d.render().catch(failure)
 }else s.scrollBy({top:key==='up'?-105:key==='down'?105:key==='a'?s.clientHeight*.85:0,left:key==='left'?-120:key==='right'?120:0})
}

function move(key){
 if(dialog){
  const d=dialog
  if(d.type==='busy')return
  if(d.type==='view')return viewer(key)
  if(d.type==='new'&&(key==='b'||key==='left')){closeDialog();return d.backTo()}
  if(key==='right'&&d.options[d.index]?.[1]==='New File →')return choose(d.index)
  if(key==='b'||d.type==='drawer'&&key==='menu')return closeDialog()
  if(d.localKeys&&['a','up','down','left','right','x','y'].includes(key))return d.localKeys()
  if(key==='a')return choose(d.index)
  if(!d.options.length)return
  const delta=key==='down'||key==='right'?1:-1
  if(d.type==='keyboard'){
   if(key==='lt')return d.toggleSave?.()
   if(key==='menu')return d.done()
   if(key==='x')return d.insert(null)
   if(key==='y')return d.insert(' ')
   if(key==='rb'||key==='lb')return d.cursor(key==='rb'?1:-1)
   if(!['up','down','right','left'].includes(key))return
   const row=Math.floor(d.index/10),col=d.index%10,n=row===4?5:10
   if(key==='left'||key==='right')d.index=row*10+(col+delta+n)%n
   else{
    const next=(row+delta+5)%5
    d.index=next*10+(next===4?Math.floor(col/2):row===4?col*2:col)
   }
  }else if(['up','down','left','right'].includes(key))d.index=(d.index+delta+d.options.length)%d.options.length
  highlight();return
 }
 if(!data)return
 if(places.picker&&key==='b')return quit()
 if(places.picker&&key==='y')return up()
 if(key==='size'){save({scale:cfg.scale===1?1.15:cfg.scale===1.15?1.32:1});scale();refresh();return toast('Text size · '+Math.round(cfg.scale*100)+'%')}
 if(key==='menu')return menu()
 if(key==='search')return search()
 if(key==='a')return openRow()
 if(key==='y')return actions()
 if(key==='lb')return historyMove(back,forward)
 if(key==='rb')return historyMove(forward,back)
 if(key==='b'){
  if(pane==='side')return focusRow(at)
  if(selected.size){selected.clear();draw();return}
  return up()
 }
 if(key==='left'&&pane!=='side'){pane='side';side=Math.max(0,dirs.indexOf(data.root));nav();draw();return}
 if(pane==='side'){
  if(key==='right')return focusRow(at)
  if(key==='down'||key==='up'){side=(side+(key==='up'?-1:1)+dirs.length)%dirs.length;nav()}
  return
 }
 if(key==='right')return actions()
 if(key==='x')return mark()
 if(key==='lt'||key==='rt')return focusRow(at+(key==='lt'?-7:7))
 if(rows.length&&(key==='up'||key==='down'))focusRow((at+(key==='up'?-1:1)+rows.length)%rows.length)
}
document.addEventListener('click',e=>{
 if(dialog?.type==='drawer'&&e.target===$('modal'))return closeDialog()
 const b=e.target.closest('button')
 if(!b||dialog&&!b.closest('#modal')||!data&&!dialog)return
 if(b.dataset.row!=null){
  focusRow(+b.dataset.row,false)
  return e.ctrlKey||selected.size?mark():openRow()
 }
 const [key,n]=b.dataset.do.split(':')
 const actionsMap={extract:()=>viewer('y'),side:()=>load(dirs[n]),crumb:()=>load(data.root===places.home?places.home:data.crumbs.slice(-3)[n][1]),pick:()=>choose(+n),open:openRow,actions,up,paste,newFile:()=>newMenu(menu),settings,search,menu,sort:sortMenu,quit,close:closeDialog,more:()=>viewer('rb'),less:()=>viewer('lb'),toggle:()=>viewer('a'),prev:()=>viewer('lt'),next:()=>viewer('rt')}
 actionsMap[key]?.()
})
document.addEventListener('contextmenu',e=>{
 e.preventDefault()
 if(dialog||!data)return
 const row=e.target.closest('[data-row]')
 if(row){focusRow(+row.dataset.row,false);actions()}else menu()
})
document.addEventListener('keydown',e=>{
 const key=e.key
 if(dialog?.type==='keyboard'){
  if(key==='F2'&&dialog.localKeys){e.preventDefault();return dialog.localKeys()}
  if(key==='Enter'&&!e.isComposing){e.preventDefault();dialog.done()}
  if(key==='Escape')closeDialog()
  return
 }
 if(!data&&!dialog)return
 if(key==='F11')return call('full')
 if(places?.picker&&!dialog&&key==='Escape')return quit()
 if(places?.picker&&!dialog&&e.ctrlKey&&!['f','r','+','=','-'].includes(key.toLowerCase()))return
 if(!dialog&&e.ctrlKey){
  const fn={c:()=>e.shiftKey?copyPaths(selected.size?[...selected]:[current()?.path||data.root]):copy(false),x:()=>copy(true),v:paste,f:search,r:rescan,a:()=>{selected=new Set(rows.map(r=>r.path));draw()},'+':()=>resize(1),'=':()=>resize(1),'-':()=>resize(-1)}[key.toLowerCase()]
  if(fn){e.preventDefault();fn()}return
 }
 const code={ArrowUp:'up',ArrowDown:'down',ArrowRight:'right',ArrowLeft:'left',Backspace:'b',Enter:'a',Escape:dialog?'b':'menu',F2:'y',' ':'x',PageDown:'rt',PageUp:'lt',BrowserBack:'lb',BrowserForward:'rb'}[key]
 if(code){e.preventDefault();if(!e.repeat||code.length>1)move(code)}
 else if(!dialog&&key==='F5')rescan()
 else if(!dialog&&key==='Home')focusRow(0)
 else if(!dialog&&key==='End')focusRow(rows.length-1)
})
function resize(dir){save({scale:[1,1.15,1.32][Math.min(2,Math.max(0,[1,1.15,1.32].indexOf(cfg.scale)+dir))]});scale();refresh()}
let held={},padTime=0
function poll(now){
 requestAnimationFrame(poll)
 const p=Array.from(navigator.getGamepads()).find(Boolean)
 if(!!p!==controller){controller=!!p;held={};hints()}
 if(!p||!document.hasFocus())return
 const pressed=i=>p.buttons[i]?.pressed
 const state={up:pressed(12)||p.axes[1]<-.55,down:pressed(13)||p.axes[1]>.55,left:pressed(14)||p.axes[0]<-.55,right:pressed(15)||p.axes[0]>.55,a:pressed(0),b:pressed(1),x:pressed(2),y:pressed(3),lb:pressed(4),rb:pressed(5),lt:pressed(6),rt:pressed(7),search:pressed(8),menu:pressed(9),size:pressed(11)}
 for(const [key,on] of Object.entries(state)){
  if(!on){delete held[key];continue}
  if(held[key]==null||now>=held[key]&&['up','down','left','right','lt','rt'].includes(key)&&!(key==='lt'&&dialog?.toggleSave)){
   held[key]=now+(held[key]==null?390:105);move(key)
  }
 }
 if(dialog?.type==='view'&&!dialog.media){
  const axis=i=>Math.abs(p.axes[i])>.2?p.axes[i]:0
  $('surface').scrollBy(axis(2)*Math.min(40,now-padTime),axis(3)*Math.min(40,now-padTime))
 }
 padTime=now
}
$('list').addEventListener('scroll',()=>{if(data)draw()})
window.addEventListener('resize',()=>{if(data){scale();refresh();dialog?.render?.()?.catch?.(()=>{})}})
window.addEventListener('focus',async()=>{if(data&&!dialog){places=await call('places');nav()}})
document.addEventListener('visibilitychange',()=>{held={}})
async function start(){
 places=await call('places');cfg=places.settings;scale();drawHeader()
 setInterval(clock,15000);requestAnimationFrame(poll)
 if(places.picker?.startDir&&await load(places.picker.startDir))return
 await load(places.home)
}
start().catch(failure)
