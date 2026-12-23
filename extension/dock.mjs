const api=globalThis.browser ?? globalThis.chrome
// In-page layout is reserved for local files. Websites use the browser's panel.
const {tabs,storage,runtime,windows,scripting}=api
const key=id=>'rail-'+id
const ignore=()=>{}
export async function hasRail(win){return (await storage.session.get(key(win)))[key(win)]}
export const removed=win=>storage.session.remove(key(win))
// Query active tabs after bursts of events. A suspended worker loses in-memory tab IDs.
let pending
export function notifyRails(){
  if(pending)return
  pending=setTimeout(async()=>{
    pending=null
    const active=await tabs.query({active:true,windowType:'normal'})
    const sides=await storage.session.get(active.map(t=>key(t.windowId)))
    for(const t of active)if(sides[key(t.windowId)])
      tabs.sendMessage(t.id,{op:'changed'},{frameId:0}).catch(ignore)
  },35)
}
async function unmount(id){
  await tabs.sendMessage(id,{op:'dismissRail'},{frameId:0}).catch(ignore)
}
export async function hideRail(win){
  if(!await hasRail(win))return
  await removed(win)
  const list=await tabs.query({windowId:win})
  await Promise.all(list.map(t=>unmount(t.id)))
}
let assets
async function install(tab,side){
  if(!tab || tab.incognito || !tab.url?.startsWith('file:'))throw Error('The page changed. Open the browser sidebar again.')
  const previous=await tabs.sendMessage(tab.id,{op:'place',side,win:tab.windowId},{frameId:0}).catch(ignore)
  if(!previous){
    assets??=Promise.all(['panel.html','style.css'].map(file=>fetch(runtime.getURL(file)).then(r=>r.text())))
    const [html,css]=await assets
    const results=await scripting.executeScript({
      target:{tabId:tab.id},args:[tab.windowId,side,html.split('<body>')[1].split('</body>')[0],css],
      func:async(win,side,html,css)=>{
        try{
          const {mount}=await import(chrome.runtime.getURL('rail.mjs'))
          await mount(win,side,html,css)
          return 'ok'
        }catch(e){return e.message}
      }
    })
    if(results[0]?.result!=='ok')throw Error(results[0]?.result||'Tab changed. Reopen the sidebar.')
  }
}
export async function openRail(win,side){
  if(!['left','right'].includes(side))throw Error('Select a sidebar position.')
  const [tab]=await tabs.query({windowId:win,active:true})
  const old=await hasRail(win)
  await storage.session.set({[key(win)]:side})
  try{await install(tab,side)}
  catch(e){
    if(old)await storage.session.set({[key(win)]:old})
    else await removed(win)
    throw e
  }
  if(api.sidePanel?.close)await api.sidePanel.close({windowId:win}).catch(ignore)
  await windows.update(win,{focused:true})
}
export async function syncRail(id,moved=false){
  const tab=await tabs.get(id).catch(ignore)
  if(!tab?.url?.startsWith('file:'))return
  const side=await hasRail(tab.windowId)
  if(!side){if(moved)await unmount(id);return}
  if(tab.active && tab.status==='complete') await install(tab,side).catch(ignore)
}
