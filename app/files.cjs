const fs=require('node:fs'), f=fs.promises, p=require('node:path')
const {pipeline}=require('node:stream/promises'),yazl=require('yazl')
const win=process.platform==='win32'
function valid(name){
 if(!name||name==='.'||name==='..'||!name.trim()||/[\\/\x00-\x1f]/.test(name)||win&&(/[<>:"|?*]|[. ]$/.test(name)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)))throw Error('Choose a valid file name without slashes.')
 return name
}
function inside(base,path){
 const rel=p.relative(base,path)
 return rel===''||(!p.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+p.sep))
}
const groups={
 image:'jpg jpeg jfif png gif webp bmp avif ico svg apng',
 audio:'mp3 ogg wav flac m4a opus aac oga',
 video:'mp4 webm mkv mov m4v ogv',
 pdf:'pdf',zip:'zip cbz',
 text:'txt md log ini cfg conf json xml csv tsv vdf acf yaml yml toml lua js ts css html htm sh bat cmd c cpp h cs rs py java sql glsl mjs cjs desktop srt ass nfo env properties gitignore',
 archive:'7z rar cbr tar tgz tbz tbz2 txz tzst taz gz gzip z bz2 xz zst lz4 iso cpio cab',document:'doc docx odt xls xlsx ppt pptx rtf'
}
const types=new Map(Object.entries(groups).flatMap(([k,v])=>v.split(' ').map(ext=>[ext,k])))
function kind(name){
 if(win?/\.lnk$/i.test(name):/ - Shortcut( \(\d+\))?\.desktop$/.test(name))return 'shortcut'
 const type=types.get(name.toLowerCase().split('.').pop())
 return type||(/^(readme|license|makefile|changelog|authors)$/i.test(name)?'text':'file')
}
async function entries(root,query,hidden,alive=()=>true){
 const queue=[root],rows=[]
 let skipped=0,partial=false
 const term=query.toLowerCase()
 for(let i=0;i<queue.length;i++){
  if(!alive())return
  if(i>=3000){partial=true;break}
  const dir=queue[i]
  let list
  try{list=await f.readdir(dir,{withFileTypes:true})}catch(e){if(!i)throw e;skipped++;continue}
  for(let j=0;j<list.length;j+=32){
   if(!alive())return
   await Promise.all(list.slice(j,j+32).map(async d=>{
    if(!hidden&&d.name.startsWith('.'))return
    const path=p.join(dir,d.name)
    if(term&&d.isDirectory()&&!['/proc','/sys','/dev'].includes(path))queue.push(path)
    if(term&&!d.name.toLowerCase().includes(term))return
    const s=await f.stat(path).catch(()=>null)
    if(s&&!s.isDirectory()&&!s.isFile())return
    rows.push({path,name:d.name,link:d.isSymbolicLink(),kind:(s?.isDirectory()??d.isDirectory())?'folder':kind(d.name),size:s?.size,time:s?.mtimeMs,sub:i?p.relative(root,dir):''})
   }))
   if(term&&rows.length>=2000){partial=true;break}
  }
  if(partial)break
 }
 return {root,parent:p.dirname(root),rows,partial,skipped}
}
async function absent(path){
 try{await f.lstat(path)}catch(e){if(e.code==='ENOENT')return;throw e}
 throw Error('Already exists — '+p.basename(path)+'. Choose another name.')
}
async function plan(items,dest,move=false){
 const real=await f.realpath(dest),out=[],seen=new Set()
 for(const path of items){
  if(path===p.parse(path).root)throw Error('Select a folder inside the drive.')
  const s=await f.lstat(path)
  if(!s.isFile()&&!s.isDirectory())throw Error('Links and special files cannot be transferred.')
  if(s.isDirectory()&&inside(await f.realpath(path),real))throw Error('Cannot put a folder inside itself.')
  const target=p.join(dest,p.basename(path)),key=win?target.toLowerCase():target
  if(seen.has(key))throw Error('Two selections have the same name.')
  seen.add(key)
  await absent(target)
  out.push({path,target,move})
 }
 return out
}
async function transfer(items,dest,move,trash,progress){
 const jobs=await plan(items,dest,move)
 for(const [i,{path,target}] of jobs.entries()){
  progress((i+1)+' / '+jobs.length+'   '+p.basename(path))
  if(move){
   try{await f.rename(path,target);continue}catch(e){if(e.code!=='EXDEV')throw e}
  }
  await f.cp(path,target,{recursive:true,errorOnExist:true,force:false,preserveTimestamps:true,verbatimSymlinks:true,filter:async src=>{
   const s=await f.lstat(src)
   if(!s.isDirectory()&&!s.isFile())throw Error('Skipped link or special file. Check for a partial copy.')
   return true
  }})
  if(move)await trash(path)
 }
 return jobs[0].target
}
async function archive(items,target,progress){
 await absent(target)
 for(const path of items)if(inside(await f.realpath(path),p.join(await f.realpath(p.dirname(target)),p.basename(target))))throw Error('Save outside the selected folder.')
 const z=new yazl.ZipFile(),names=new Set()
 const output=fs.createWriteStream(target,{flags:'wx'})
 const done=pipeline(z.outputStream,output)
 done.catch(()=>{})
 z.on('error',e=>output.destroy(e))
 async function add(path,name){
  if(names.has(name))throw Error('Duplicate name in archive')
  names.add(name)
  if(output.destroyed)throw Error('Unable to write ZIP')
  const stat=await f.lstat(path)
  if(stat.isDirectory()){
   z.addEmptyDirectory(name)
   for(const child of await f.readdir(path))await add(p.join(path,child),name+'/'+child)
  }else if(stat.isFile())z.addFile(path,name)
  else throw Error('Links and special files cannot be archived.')
 }
 try{
  for(const path of items){progress(p.basename(path));await add(path,p.basename(path))}
  z.end();await done
 }catch(e){output.destroy();throw e}
 return target
}
function archiveStem(path){
 const stem=p.basename(path).replace(/(?:\.tar)?\.[^.]+$/i,'').trim().replace(/[. ]+$/,'')
 return stem||'Extracted'
}
async function extract(path,progress,password){
 if(!['zip','archive'].includes(kind(path)))throw Error('Select a supported archive.')
 const base=p.join(p.dirname(path),valid(archiveStem(path)))
 for(let i=0;;i++){
  const dest=i?base+' ('+i+')':base
  try{await f.mkdir(dest,{mode:0o700})}
  catch(e){if(e.code==='EEXIST')continue;throw e}
  try{return await readArchive(path,dest,progress,password)}
  catch(e){await f.rm(dest,{recursive:true,force:true});throw e}
 }
}
async function encryptedReader(path,password,preview){
 if((await f.stat(path)).size>256*1024**2)throw Error('Encrypted 7z and RAR archives are limited to 256 MiB.')
 const {Worker}=require('node:worker_threads')
 const items=await new Promise((resolve,reject)=>{
  const w=new Worker(p.join(__dirname,'encrypted.cjs'),{workerData:{path,password,preview}})
  w.once('message',m=>m.error?reject(Error(m.error)):resolve(m.items))
  w.once('error',()=>reject(Error('Unable to open encrypted archive.')))
  w.once('exit',()=>reject(Error('Archive reader stopped.')))
 })
 let index=0,data
 return {
  nextEntry(){const e=items[index++];data=e?.data;return e},
  readChunk(){const chunk=data;data=null;return chunk},
  formatName(){return 'encrypted'},
  close(){}
 }
}
async function readArchive(path,dest,progress=()=>{},password){
 const {ArchiveSession}=await import('streamarchive')
 const fallback=/\.(rar|cbr|7z)$/i.test(path)
 try{
  const reader=password&&fallback?await encryptedReader(path,password,!dest):await ArchiveSession.open(path,{password})
  return await unpack(reader,path,dest,progress,password,fallback)
 }catch(e){
  if(/passphrase|encrypted|encryption/i.test(e.message)&&!/^Encrypted 7z/.test(e.message))throw Error('PASSWORD')
  throw e
 }
}
async function unpack(reader,path,dest,progress,password,fallback){
 const limit=8*1024**3,lines=[]
 let count=0,bytes=0,last=0
 try{
  for(let e;(e=await reader.nextEntry());){
   const raw=reader.formatName()==='raw'
   if(raw&&!reader.filterNames().length)throw Error('Unsupported or damaged archive.')
   const name=raw?archiveStem(path):e.path
   if(++count>50000)throw Error('Archive exceeds 50,000 entries.')
   if(e.isEncrypted){
    if(!password||fallback)throw Error('PASSWORD')
    if(!dest&&e.isFile)await reader.readChunk()
   }
   if(!dest){if(count<=3000)lines.push(name.slice(0,1024));continue}
   if(e.isSymlink||e.hardlinkTarget!=null||(!e.isFile&&!e.isDirectory))
    throw Error('Links and special files are unsupported.')
   if(/^[\\/]|^[a-z]:/i.test(name))throw Error('Invalid archive path.')
   const parts=name.split(/[\\/]/).filter(x=>x&&x!=='.').map(valid)
   if(!parts.length&&e.isDirectory)continue
   const target=p.join(dest,...parts)
   if(!parts.length||!inside(dest,target))throw Error('Invalid archive path.')
   if(Date.now()-last>150){progress(name);last=Date.now()}
   await f.mkdir(e.isDirectory?target:p.dirname(target),{recursive:true})
   if(e.isDirectory)continue
   if(bytes+e.size>limit)throw Error('Archive exceeds the 8 GiB extraction limit.')
   async function* chunks(){
    let size=0
    for(let chunk;(chunk=await reader.readChunk())!==null;){
     size+=chunk.length
     bytes+=chunk.length
     if(bytes>limit)throw Error('Archive exceeds the 8 GiB extraction limit.')
     yield chunk
    }
    if(e.size!=null&&size!==e.size)throw Error('Incomplete archive entry: '+name)
   }
   await pipeline(chunks(),fs.createWriteStream(target,{flags:'wx'}))
  }
  return dest||count+' entries'+(count>3000?' (first 3,000 shown)':'')+'\n\n'+lines.join('\n')
 }finally{await reader.close()}
}
module.exports={kind,valid,entries,absent,transfer,archive,readArchive,extract}
