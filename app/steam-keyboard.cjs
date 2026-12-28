// The Steam client accepts the floating keyboard URI for non-Steam shortcuts.
// Never put field values (especially passwords) into a URI.
function available(env){
 if(env.SDL_ENABLE_STEAM_SCREEN_KEYBOARD==='0')return false
 return env.SDL_ENABLE_STEAM_SCREEN_KEYBOARD==='1'||env.SteamDeck==='1'||
  env.SteamBigPicture==='1'||!!(env.SteamGameId||env.SteamAppId||env.SteamOverlayGameId)
}
function keyboardClient(open){
 let active=null,queue=Promise.resolve()
 return (request)=>{
  queue=queue.then(async()=>{
   if(request.close){
    if(active!==request.id)return false
    active=null
    await open('steam://close/keyboard')
    return true
   }
   const {id,x,y,width,height}=request
   if(!Number.isSafeInteger(id)||![x,y,width,height].every(n=>Number.isInteger(n)&&n>=0&&n<=65535))return false
   await open('steam://open/keyboard?XPosition='+x+'&YPosition='+y+'&Width='+width+'&Height='+height+'&Mode=0')
   active=id
   return true
  }).catch(()=>false)
  return queue
 }
}
module.exports={available,keyboardClient}
