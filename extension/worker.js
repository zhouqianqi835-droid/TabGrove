import {fresh,byTab,add,drop,handoff,children} from './tree.mjs'
import {openRail,hideRail,removed,syncRail,notifyRails,hasRail} from './dock.mjs'
import {controls,featureNames} from './controls.mjs'
import {subtree,signature} from './tree.mjs'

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
function refresh() { runtime.sendMessage({op:'changed'}).catch(ignore);notifyRails() }
async function guard(tabId,on) {
  const spec = on ? {files:['guard.js']} : {func:()=>globalThis.__groveGuard?.()}
  await chrome.scripting.executeScript({target:{tabId}, ...spec}).catch(ignore)
}
async function decorate(s,tabId) {
  const n = byTab(s,tabId), k = count(s,n)
  const msg = 'Open TabGrove map' + (k ? ' · Closing leaves '+k+' direct child tab'+(k===1?'':'s')+' orphaned' : '')
  await Promise.all([
    action.setBadgeText({tabId,text:k ? String(k) : n ? '•' : ''}).catch(ignore),
    action.setBadgeBackgroundColor({tabId,color:k?'#ad571b':'#097464'}).catch(ignore),
    action.setTitle({tabId,title:msg}).catch(ignore),
    guard(tabId,k>0)
  ])
}
async function change(edit) {
  const s = await read()
  const counts=()=>{
    const totals=new Map()
    for(const n of s.nodes)totals.set(n.parent,(totals.get(n.parent)||0)+1)
    return new Map(s.nodes.map(n=>[n.tab,totals.get(n.id)||0]))
  }
  const before = counts()
  const result = await edit(s)
  const after = counts()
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
  if(info.status==='complete') serial(()=>syncRail(id))
  if (info.status==='complete' || info.url) serial(async()=>{
    const s=await read()
    if (count(s,byTab(s,id))) await guard(id,true)
  })
  if (info.title!==undefined || info.url || info.status==='complete') refresh()
})
for (const e of [tabs.onActivated,tabs.onAttached,tabs.onDetached,windows.onFocusChanged]) e.addListener(refresh)
windows.onRemoved.addListener(id=>serial(()=>removed(id)))
tabs.onActivated.addListener(({tabId})=>serial(()=>syncRail(tabId)))
tabs.onAttached.addListener(tabId=>serial(()=>syncRail(tabId,true)))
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
let preferredSide='right'
const preferencesReady=storage.local.get('sidebarSide').then(p=>{preferredSide=p.sidebarSide||'right'})
storage.onChanged.addListener((delta,area)=>{
  if(area==='local' && delta.sidebarSide) preferredSide=delta.sidebarSide.newValue||'right'
})
chrome.commands.onCommand.addListener((command,tab)=>{
  if (command==='sidebar' && tab) {
    preferencesReady.then(async()=>{
      const host=tab.url?.startsWith(localUI) ? (await windows.getLastFocused({windowTypes:['normal']})).id : tab.windowId
      if(preferredSide!=='native') return serial(async()=>await hasRail(host)?hideRail(host):openRail(host,preferredSide))
      await chrome.sidePanel.open({windowId:host})
      await serial(()=>hideRail(host))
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
  if (m.op==='rail') return openRail(m.win,m.side)
  if (m.op==='undock') return hideRail(m.win)
  if (m.op==='shortcuts') {
    await tabs.create({windowId:m.win,url:'chrome://extensions/shortcuts'})
    return
  }
  if (m.op==='commands') return chrome.commands.getAll()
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
  if(Object.hasOwn(featureNames,m.op)){
    const options=controls((await storage.local.get('controls')).controls)
    if(!options.enabled[m.op])throw Error('This action is disabled in Controls.')
  }
  if(m.op==='closeTree' || m.op==='forgetTree'){
    const branch=subtree(s,n.id), members=signature(branch)
    if(m.confirmed!==members)return {confirm:branch.length,members}
    const ids=new Set(branch.map(item=>item.tab))
    if(m.op==='forgetTree')return change(tree=>{
      tree.nodes=tree.nodes.filter(item=>!ids.has(item.tab))
    })
    const parents=new Set(branch.map(item=>item.parent))
    const guarded=branch.filter(item=>parents.has(item.id))
    await Promise.all(guarded.map(item=>guard(item.tab,false)))
    try {await tabs.remove([...ids].reverse())}
    finally {
      const live=new Set((await tabs.query({})).map(t=>t.id))
      await change(tree=>{
        for(const id of ids)if(!live.has(id))drop(tree,id)
      })
      await Promise.all(guarded.filter(item=>live.has(item.tab)).map(item=>guard(item.tab,true)))
    }
    return
  }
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
  if (sender.id!==runtime.id || m.op==='changed') return
  const fromUI=sender.url?.startsWith(localUI)
  if(!fromUI && (!sender.tab || sender.frameId!==0 || !allowed(sender.tab)))return
  serial(async()=>{
    if(!fromUI){
      if(!await hasRail(sender.tab.windowId))throw Error('Sidebar is closed.')
      m.win=sender.tab.windowId
      if(m.op==='native'){
        await chrome.sidePanel.open({windowId:m.win})
        return hideRail(m.win)
      }
    }
    return handle(m)
  }).then(data=>reply({data}),error=>reply({error:error.message}))
  return true
})
