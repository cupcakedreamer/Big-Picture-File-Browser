// Isolated in-memory filesystem. Never mount a host directory or pass a
// password to an OS process. Only validated regular files leave this worker.
const {parentPort,workerData}=require('node:worker_threads')
const max=256*1024**2
let error='PASSWORD'
async function run(){
 const {path,password,preview}=workerData
 const seven=await require('7z-wasm')({print:()=>{},printErr:()=>{}})
 const v=seven.FS
 v.writeFile('/input',require('node:fs').readFileSync(path))
 v.mkdir('/out')
 v.chdir('/out')
 let total=0,count=0
 function limit(){
  error='Encrypted 7z and RAR archives are limited to 256 MiB and 50,000 entries.'
  throw Error(error)
 }
 const ops=v.filesystems.MEMFS.ops_table
 const write=ops.file.stream.write,attr=ops.file.node.setattr
 function check(node,end){
  total+=Math.max(0,end-node.usedBytes)
  if(total>max||end>max)limit()
 }
 ops.file.stream.write=(s,b,o,n,pos,...rest)=>{
  check(s.node,pos+n)
  return write(s,b,o,n,pos,...rest)
 }
 ops.file.node.setattr=(node,attrs)=>{
  if(attrs.size!=null)check(node,attrs.size)
  return attr(node,attrs)
 }
 const create=ops.dir.node.mknod
 ops.dir.node.mknod=(...args)=>{if(++count>50000)limit();return create(...args)}
 if(seven.callMain(['x','-aos','-bd','-p'+password,'/input'])!==0)throw Error()
 const items=[],buffers=[]
 function walk(dir){
  for(const base of v.readdir(dir)){
   if(base==='.'||base==='..')continue
   const file=dir+'/'+base,mode=v.lstat(file).mode
   const directory=v.isDir(mode)
   if(!directory&&!v.isFile(mode)){error='Links and special files are unsupported.';throw Error()}
   const data=directory||preview?null:v.readFile(file)
   if(data)buffers.push(data.buffer)
   items.push({path:file.slice(5),isDirectory:directory,isFile:!directory,data})
   if(directory)walk(file)
  }
 }
 walk('/out')
 parentPort.postMessage({items},buffers)
}
run().catch(()=>parentPort.postMessage({error}))
