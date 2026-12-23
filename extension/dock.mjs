// Edge controls its native sidebar position. A separate left window works
// without modifying web pages or injecting a privileged frame into them.
const {windows,storage,sidePanel,runtime}=chrome
const getDock=async()=> (await storage.session.get('leftDock')).leftDock
const find=id=>windows.get(id).catch(()=>null)
const bounds=w=>({left:w.left,top:w.top,width:w.width,height:w.height})
const near=(a,b)=>Object.keys(bounds(a)).every(key=>Math.abs(a[key]-b[key])<=3)

async function restore(dock){
  const host=await find(dock.host)
  if(!host || host.state!=='normal' || !near(host,dock.adjusted)) return
  if(dock.maximized) await windows.update(dock.host,{state:'maximized'})
  else await windows.update(dock.host,dock.before)
}
export async function undock(){
  const dock=await getDock()
  if(!dock) return
  await storage.session.remove('leftDock')
  try {await restore(dock)}
  finally {await windows.remove(dock.panel).catch(()=>{})}
}
export async function removed(id){
  const dock=await getDock()
  if(!dock || (id!==dock.host && id!==dock.panel)) return
  await storage.session.remove('leftDock')
  if(id===dock.host) await windows.remove(dock.panel).catch(()=>{})
  else await restore(dock)
}
export async function openLeft(hostId){
  const existing=await getDock()
  if(existing && existing.host===hostId && await find(existing.panel)){
    const panel=await windows.get(existing.panel)
    if(panel.state==='minimized') await windows.update(panel.id,{state:'normal'})
    await windows.update(hostId,{focused:true})
    return windows.update(panel.id,{focused:true})
  }
  const host=await windows.get(hostId)
  if(host.type!=='normal'||!['normal','maximized'].includes(host.state))
    throw Error('Open the left sidebar from a regular browser window outside full screen.')
  if(host.width<820) throw Error('Widen your browser window to at least 820 pixels for the left sidebar.')
  if(existing) await undock()
  const before=bounds(host), maximized=host.state==='maximized'
  const width=Math.min(380,Math.max(330,Math.round(host.width*.24)))
  let panel
  try{
    if(maximized) await windows.update(hostId,{state:'normal'})
    const adjusted=await windows.update(hostId,{...before,left:host.left+width,width:host.width-width,focused:true})
    panel=await windows.create({url:runtime.getURL('panel.html?left='+hostId),type:'popup',
      left:before.left,top:adjusted.top,height:adjusted.height,width,focused:true})
    await storage.session.set({leftDock:{host:hostId,panel:panel.id,before,adjusted:bounds(adjusted),maximized}})
    if(sidePanel.close) await sidePanel.close({windowId:hostId}).catch(()=>{})
  }catch(error){
    if(panel) await windows.remove(panel.id).catch(()=>{})
    await windows.update(hostId,maximized?{state:'maximized'}:before).catch(()=>{})
    throw error
  }
}
