import {fresh,byTab,add,drop,handoff,children} from './tree.mjs'
import {openLeft,removed,undock} from './dock.mjs'

const {tabs, windows, runtime, action, storage} = chrome
const mapURL = runtime.getURL('panel.html?map')
const localUI = runtime.getURL('panel.html')
const ignore = () => {}
const web = url => /^(file|https?):/.test(url || '')
const allowed = t => t && !t.incognito && web(t.url || t.pendingUrl)
const count = (s,n) => n ? children(s,n.id).length : 0
let queue = Promise.resolve()
function serial(fn) {
  const job = queue.then(fn)
  queue = job.catch(console.error)
  return job
}
const read = async () => (await storage.session.get('tree')).tree || fresh()
function refresh() { runtime.sendMessage({op:'changed'}).catch(ignore) }
async function guard(tabId,on) {
  const spec = on ? {files:['guard.js']} : {func:()=>globalThis.__groveGuard?.()}
  await chrome.scripting.executeScript({target:{tabId}, ...spec}).catch(ignore)
}
async function decorate(s,tabId) {
  const n = byTab(s,tabId), k = count(s,n)
  const msg = 'Open TabGrove map (Alt+Shift+M)' + (k ? ' · Closing leaves '+k+' direct child tab'+(k===1?'':'s')+' orphaned' : '')
  await Promise.all([
    action.setBadgeText({tabId,text:k ? String(k) : n ? '•' : ''}).catch(ignore),
    action.setBadgeBackgroundColor({tabId,color:k?'#ad571b':'#097464'}).catch(ignore),
    action.setTitle({tabId,title:msg}).catch(ignore),
    guard(tabId,k>0)
  ])
}
async function change(edit) {
  const s = await read()
  const before = new Map(s.nodes.map(n=>[n.tab,count(s,n)]))
  const result = await edit(s)
  const after = new Map(s.nodes.map(n=>[n.tab,count(s,n)]))
  const changed = [...new Set([...before.keys(),...after.keys()])].filter(id=>before.get(id)!==after.get(id))
  if (changed.length || result?.save) {
    await storage.session.set({tree:s})
    await Promise.all(changed.map(id=>decorate(s,id)))
    refresh()
  }
  return result
}
async function track(tab) {
  if (!allowed(tab)) throw Error('Select a web page or a local HTML file first.')
  await change(s=>{add(s,tab.id)})
}
function opened(tabId,source) {
  if (!Number.isInteger(source)) return
  serial(()=>change(s=>{
    if (byTab(s,source)) add(s,tabId,source)
  }))
}
tabs.onCreated.addListener(t=>{
  if (!t.incognito && ![t.url,t.pendingUrl].includes(mapURL)) opened(t.id,t.openerTabId)
  refresh()
})
chrome.webNavigation.onCreatedNavigationTarget.addListener(e=>{if(web(e.url)) opened(e.tabId,e.sourceTabId)})
tabs.onRemoved.addListener(id=>serial(async()=>{await change(s=>{drop(s,id)}); refresh()}))
tabs.onReplaced.addListener((id,old)=>serial(()=>change(s=>{
  const n = byTab(s,old)
  if (n) n.tab=id
})))
tabs.onUpdated.addListener((id,info)=>{
  if (info.status==='complete' || info.url) serial(async()=>{
    const s=await read()
    if (count(s,byTab(s,id))) await guard(id,true)
  })
  if (info.title!==undefined || info.url || info.status==='complete') refresh()
})
for (const e of [tabs.onActivated,tabs.onAttached,tabs.onDetached,windows.onFocusChanged]) e.addListener(refresh)
windows.onRemoved.addListener(id=>serial(()=>removed(id)))
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false}).catch(ignore)
action.onClicked.addListener(()=>serial(openMap))

async function openMap(){
  const existing = (await tabs.query({})).find(t=>t.url===mapURL || t.pendingUrl===mapURL)
  if (existing) return jump(existing)
  await windows.create({type:'popup',url:mapURL,width:1140,height:780,focused:true})
}
async function jump(tab) {
  await tabs.update(tab.id,{active:true})
  const w=await windows.get(tab.windowId)
  if (w.state==='minimized') await windows.update(w.id,{state:'normal'})
  await windows.update(w.id,{focused:true})
}
let preferredSide='native'
const preferencesReady=storage.local.get('sidebarSide').then(p=>{preferredSide=p.sidebarSide||'native'})
storage.onChanged.addListener((delta,area)=>{
  if(area==='local' && delta.sidebarSide) preferredSide=delta.sidebarSide.newValue||'native'
})
chrome.commands.onCommand.addListener((command,tab)=>{
  if (command==='sidebar' && tab) {
    preferencesReady.then(async()=>{
      const host=tab.url?.startsWith(localUI) ? (await windows.getLastFocused({windowTypes:['normal']})).id : tab.windowId
      if(preferredSide==='left') return serial(()=>openLeft(host))
      await chrome.sidePanel.open({windowId:host})
      await serial(undock)
    }).catch(()=>serial(openMap))
    return
  }
  if (command==='map') return serial(openMap)
  if (command==='track') return serial(async()=>track(tab || (await tabs.query({active:true,lastFocusedWindow:true}))[0]))
})

// The user-installed companion is the only ID admitted by externally_connectable.
runtime.onMessageExternal.addListener((m,sender,reply)=>{
  if (!sender.id || m?.op!=='handoff' || !Number.isInteger(m.live) || !Number.isInteger(m.copy)) return
  serial(async()=>{
    const [a,b]=await Promise.all([tabs.get(m.live),tabs.get(m.copy)])
    if (a.windowId!==b.windowId || !a.url?.startsWith('file:') || !(b.pendingUrl||b.url)?.startsWith('file:')) return
    await change(s=>{handoff(s,m.live,m.copy,String(m.label||'').slice(0,72))})
  }).then(()=>reply(true),()=>reply(false))
  return true
})

async function snapshot(win) {
  const s=await read(), list=await tabs.query({})
  const live=new Map(list.map(t=>[t.id,t]))
  const focused=(await windows.getLastFocused({windowTypes:['normal']}).catch(()=>null))?.id
  const current=list.find(t=>t.windowId===(win??focused) && t.active)
  const nodes=s.nodes.map(n=>{
    const t=live.get(n.tab)
    return {...n, title:t?.title || 'Opening…', url:t?.url || '', windowId:t?.windowId,
      active:!!t?.active, focused:!!t?.active && t.windowId===focused}
  })
  return {nodes, current:current?.id, browser:current?.windowId, currentTitle:current?.title, eligible:!!allowed(current), file:current?.url?.startsWith('file:'),
    fileAccess:await chrome.extension.isAllowedFileSchemeAccess()}
}
async function handle(m) {
  if (m.op==='state') return snapshot(m.win)
  if (m.op==='left') {await openLeft(m.win);return}
  if (m.op==='undock') return undock()
  if (m.op==='track') {
    const t=await tabs.get(m.tab)
    if (!t.active || t.windowId!==m.win) throw Error('Active tab changed. Try again.')
    return track(t)
  }
  if (m.op==='map') return openMap()
  const s=await read(), n=s.nodes.find(n=>n.id===m.id)
  if (!n || n.tab!==m.tab) throw Error('The tab changed. Select it again.')
  if (m.op==='paint') {
    if (!['nodeColor','branchColor'].includes(m.field) || (m.color!==null && !/^#[a-f0-9]{6}$/i.test(m.color))) throw Error('Invalid color.')
    if (m.color) n[m.field]=m.color
    else delete n[m.field]
    await storage.session.set({tree:s})
    refresh()
    return
  }
  if (m.op==='jump') return jump(await tabs.get(n.tab))
  if (m.op==='close' || m.op==='forget') {
    const k=count(s,n)
    if (k && m.confirmed!==k) return {confirm:k}
    if (m.op==='forget') return change(tree=>{drop(tree,n.tab)})
    if (k) await guard(n.tab,false)
    try { await tabs.remove(n.tab) }
    catch (e) { if (k) await guard(n.tab,true); throw e }
    // onRemoved is the only authority for actual closures. Restore after a page veto.
    if (k && await tabs.get(n.tab).catch(()=>null)) await guard(n.tab,true)
  }
}
runtime.onMessage.addListener((m,sender,reply)=>{
  if (sender.id!==runtime.id || !sender.url?.startsWith(localUI) || m.op==='changed') return
  serial(()=>handle(m)).then(data=>reply({data}),error=>reply({error:error.message}))
  return true
})
