const api=globalThis.browser ?? globalThis.chrome
import {layout,level,outline} from './tree.mjs'
import {fields,palettes,palette,colorsFor,ink} from './colors.mjs'
import {featureNames,controls,binding,actionFor,defaultKeys} from './controls.mjs'
export async function start(root,win){
const $=id=>root.getElementById(id)
const embedded=root!==document
const firefox=api.runtime.getURL('').startsWith('moz-extension:')
const isMap=!embedded && location.search==='?map'
const container=embedded?root.querySelector('.panel'):document.body
container.classList.toggle('map',isMap)
container.classList.toggle('embedded',embedded)
$('hideRail').hidden=!embedded
$('hideRail').onclick=()=>send('undock').catch(e=>notice(e.message))
const view=$('viewport'), surface=$('surface'), folded=new Set()
let state, scene, initialized=false, timer, noticeTimer, generation=0
let x=30,y=30,z=1,drag
let pan
view.addEventListener('pointerdown',e=>{
  if(e.button!==1 || !options.enabled.pan)return
  e.preventDefault()
  view.setPointerCapture(e.pointerId)
  pan={id:e.pointerId,left:e.clientX,top:e.clientY,x,y,scroll:view.scrollTop}
  view.classList.add('panning')
},true)
view.addEventListener('pointermove',e=>{
  if(!pan || e.pointerId!==pan.id)return
  const dx=e.clientX-pan.left,dy=e.clientY-pan.top
  if(isMap){x=pan.x+dx;y=pan.y+dy;transform()}
  else view.scrollTop=pan.scroll-dy
})
view.addEventListener('lostpointercapture',()=>{pan=null;view.classList.remove('panning')})
for(const type of ['mousedown','auxclick'])view.addEventListener(type,e=>{
  if(e.button===1 && options.enabled.pan){e.preventDefault();e.stopPropagation()}
},true)
function notice(text){
  $('notice').textContent=text
  $('notice').hidden=false
  clearTimeout(noticeTimer)
  noticeTimer=setTimeout(()=>$('notice').hidden=true,4200)
}
async function send(op,payload={}){
  const response=await api.runtime.sendMessage({op,win,...payload})
  if (!response || response.error) throw Error(response?.error||'Reload the extension and reopen the panel.')
  if(response.data?.stale){
    later()
    throw Error('This tab changed or closed. Refreshing the tree.')
  }
  return response.data
}
function later(){clearTimeout(timer);timer=setTimeout(refresh,60)}
async function refresh(){
  const id=++generation
  try {
    const next=await send('state',{win:isMap ? null : win})
    if (id!==generation) return
    state=next
    render()
  } catch(e) {notice(e.message)}
}
function onMessage(m){if(m.op==='place' || (m.op==='changed' && (!embedded || !document.hidden))) later()}
api.runtime.onMessage.addListener(onMessage)
function el(name,cls,text){
  const e=document.createElement(name)
  if(cls) e.className=cls
  if(text!=null) e.textContent=text
  return e
}
function button(cls,text,title,fn){
  const b=el('button',cls,text)
  b.title=title
  b.setAttribute('aria-label',title)
  b.onclick=fn
  return b
}
async function act(op,n={},confirmed){
  try {
    if(options.enabled[op]===false)return
    const r=await send(op,{id:n.id,tab:n.tab,confirmed,win:op==='track'?state.browser:win})
    if (r?.confirm) {
      const k=r.confirm, closing=op==='close', d=$('confirm')
      if(r.members){
        const count=k+' tab'+(k===1?'':'s')
        const closingTree=op==='closeTree'
        d.querySelector('h2').textContent=closingTree?'Close '+count+'?':'Stop tracking '+count+'?'
        d.querySelector('p').textContent=(confirmed?'The branch changed. Review the new selection. ':'')+
          '“'+(n.label||n.title).slice(0,110)+'” and all its descendants, including folded tabs, '+
          (closingTree?'will close. Unsaved work may be lost.':'will leave the tree. All tabs will stay open.')
        $('accept').textContent=closingTree?'Close '+count:'Stop tracking'
        $('accept').onclick=()=>{d.close();act(op,n,r.members)}
        $('cancel').onclick=()=>d.close()
        d.showModal()
        return
      }
      d.querySelector('h2').textContent=closing?'Close this parent tab?':'Stop tracking this parent?'
      d.querySelector('p').textContent=k+' direct child tab'+(k===1?'':'s')+' will become orphaned. Each will stay open as a separate root with its descendants.'+(closing?'':' The parent will also stay open.')
      $('accept').textContent=closing?'Close parent':'Stop tracking'
      $('accept').onclick=()=>{d.close();act(op,n,k)}
      $('cancel').onclick=()=>d.close()
      d.showModal()
    } else later()
  }catch(e){notice(e.message);later()}
}
$('track').onclick=()=>act('track',{tab:state.current})
$('map').onclick=()=>act('map')
let colors=palette('Grove'),options=controls(),density=1
const sides={sidebarSide:'native',webSide:'native'}
const settings=$('settings')
$('version').textContent='v'+api.runtime.getManifest().version
$('nativeInfo').textContent=firefox
  ? 'Native uses Firefox’s sidebar. Open it from the Firefox sidebar menu or with the sidebar shortcut.'
  : 'Native uses the browser’s width and position. Choose it if a site’s layout looks wrong.'
function applyColors(){
  for(const key of Object.keys(fields)){
    container.style.setProperty('--c-'+key,colors[key])
    $('color-'+key).value=colors[key]
  }
  container.style.setProperty('--active-ink',ink(colors.active))
  for(const item of $('presets').children) item.setAttribute('aria-pressed',Object.keys(fields).every(k=>colors[k]===palette(item.title)[k]))
  if(state) render()
}
function saveColors(next){
  colors=next
  applyColors()
  api.storage.local.set({colors}).catch(e=>notice(e.message))
}
const sideKey=()=>state?.file?'sidebarSide':'webSide'
const canEmbed=()=>state?.eligible && (!state.file || state.fileAccess)
const effectiveSide=()=>canEmbed()?sides[sideKey()]:'native'
function showPositions(){
  const placement=effectiveSide()
  $('positionTitle').textContent=state?.file?'Sidebar for local files':'Sidebar for websites'
  $('positionInfo').textContent=canEmbed()
    ? 'Choose Left or Right to open a resizable sidebar. Drag the inner edge to 48 px or double-click it to switch widths.'
    : state?.file?'Enable file URL access in the extension’s details to use Left or Right.'
    :'Switch to a website or local HTML file to use Left or Right.'
  for(const id of ['left','right','native']){
    $(id).setAttribute('aria-pressed',placement===id)
    $(id).disabled=id!=='native' && !canEmbed()
  }
  if(firefox && isMap)$('sidebar').textContent=placement==='native'?'Sidebar options':'Sidebar'
}
for(const [key,title] of Object.entries(fields)){
  const label=el('label','swatch',title),input=el('input')
  input.type='color';input.id='color-'+key
  input.oninput=()=>saveColors({...colors,[key]:input.value})
  label.append(input);$('swatches').append(label)
}
for(const [name,values] of Object.entries(palettes)){
  const b=button('', '',name,()=>saveColors(palette(name)))
  for(const c of values.slice(0,3)){const sw=el('i');sw.style.background=c;b.append(sw)}
  $('presets').append(b)
}
const prefs=await api.storage.local.get(['colors','sidebarSide','webSide','controls','density'])
options=controls(prefs.controls)
density=prefs.density??1
colors={...colors,...prefs.colors}
applyColors()
for(const k of Object.keys(sides))sides[k]=prefs[k]||'native'
showPositions()
function onPreferences(changes,area){
  if(area!=='local') return
  if(changes.colors){colors=changes.colors.newValue||palette('Grove');applyColors()}
  for(const k of Object.keys(sides))if(changes[k]){
    sides[k]=changes[k].newValue||'native'
    showPositions()
  }
  if(changes.density)density=changes.density.newValue??1
  if(changes.controls){
    options=controls(changes.controls.newValue)
    if($('confirm').open)$('confirm').close()
    showControls()
  }
  if(state && (changes.density||changes.controls))render()
}
api.storage.onChanged.addListener(onPreferences)
for(const id of ['left','right','native']) $(id).onclick=()=>openSidebar(id)
$('appearance').onclick=()=>settings.showModal()
$('done').onclick=()=>settings.close()
$('resetColors').onclick=()=>saveColors(palette('Grove'))
$('sidebar').onclick=()=>openSidebar(effectiveSide())
async function openSidebar(placement){
  if(firefox && isMap && placement==='native' && !settings.open)return settings.showModal()
  settings.close()
  if(!state?.browser)return notice('Select a browser window first.')
  try {
    if(placement!=='native'){
      const opening=send('rail',{win:state.browser,side:placement,file:!!state.file})
      if(firefox && !isMap && !embedded)api.sidebarAction.close().catch(()=>{})
      return await opening
    }
    if(canEmbed())api.storage.local.set({[sideKey()]:'native'}).catch(e=>notice(e.message))
    if(firefox){
      if(embedded)return await send('undock')
      if(!isMap)await api.sidebarAction.open()
      await send('undock',{win:state.browser})
      await api.windows.update(state.browser,{focused:true})
      return
    }
    if(embedded)return await send('native')
    await api.sidePanel.open({windowId:state.browser})
    await api.windows.update(state.browser,{focused:true})
    await send('undock',{win:state.browser})
  } catch(e) {notice(e.message)}
}
$('expand').onclick=()=>{folded.clear();render();if(isMap) fit()}
$('full').onclick=async()=>{
  try{if(document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen()}
  catch {notice('Use F11 for full screen.')}
}
if(isMap)document.onfullscreenchange=()=>$('full').textContent=document.fullscreenElement?'Exit full screen':'Full screen'
function pathText(url){
  try {
    const u=new URL(url)
    return decodeURIComponent(u.protocol==='file:' ? u.pathname.split('/').pop()+u.hash : u.host+u.pathname)
  } catch {return url}
}
const menu=$('nodeMenu')
let menuId, lastFound,styles
let recording,observer,commands=[]
const saveOptions=()=>api.storage.local.set({controls:options}).catch(e=>notice(e.message))
function setShortcut(op,key){
  options.keys[op]=key
  recording=null
  $('keyFeedback').textContent=key?'Shortcut saved.':'Shortcut cleared. Feature settings are unchanged.'
  saveOptions()
  showControls()
}
function showControls(){
  $('features').replaceChildren()
  for(const [op,title] of Object.entries(featureNames)){
    const label=el('label','',title),toggle=el('input')
    toggle.type='checkbox';toggle.id='enable-'+op;toggle.checked=options.enabled[op]
    toggle.onchange=()=>{options.enabled[op]=toggle.checked;saveOptions()}
    label.append(toggle);$('features').append(label)
  }
  $('mods').value=options.modifier
  $('keyList').replaceChildren()
  for(const op of Object.keys(defaultKeys)){
    const label=el('div','keyRow',featureNames[op])
    const b=button('',recording===op?'Press keys…':options.keys[op]||'No shortcut','Change '+featureNames[op],()=>{
      $('keyFeedback').textContent=''
      recording=op;showControls();$('bind-'+op).focus()
    })
    b.id='bind-'+op
    const clear=button('','Clear','Clear shortcut for '+featureNames[op],()=>setShortcut(op,''))
    clear.id='clear-'+op
    clear.disabled=!options.keys[op] && recording!==op
    const group=el('span')
    group.append(b,clear)
    label.append(group);$('keyList').append(label)
  }
  $('commandList').replaceChildren()
  for(const c of commands.filter(c=>['map','sidebar','track'].includes(c.name))){
    const line=el('label','',({map:'Open map',sidebar:'Sidebar',track:'Track tab'})[c.name])
    line.append(el('b','',c.shortcut||'No shortcut'))
    $('commandList').append(line)
  }
}
$('controlsButton').onclick=async()=>{
  settings.close()
  $('controls').showModal()
  $('keyFeedback').textContent=''
  showControls()
  try{commands=await send('commands')}catch(e){$('keyFeedback').textContent=e.message}
  showControls()
}
$('exitControls').onclick=()=>$('controls').close()
$('controls').onclose=()=>{recording=null}
$('mods').onchange=()=>{options.modifier=$('mods').value;saveOptions()}
$('defaults').onclick=()=>{
  $('keyFeedback').textContent='Default shortcuts restored. Feature settings are unchanged.'
  recording=null;options.keys={...defaultKeys};options.modifier='Ctrl+Shift';saveOptions();showControls()
}
$('manageKeys').onclick=()=>send('shortcuts',{win:state.browser}).catch(()=>$('keyFeedback').textContent=firefox
  ?'Open about:addons and choose Manage Extension Shortcuts from the gear menu.'
  :'Open the extension shortcut editor in your browser.')
function hotkey(e){
  if(!e.isTrusted || e.repeat)return
  if($('controls').open && recording){
    e.preventDefault();e.stopPropagation()
    if(e.key==='Escape'){recording=null;showControls();return}
    const key=binding(e)
    if(!key && e.key!=='Backspace')return
    if(key && (commands.some(c=>c.shortcut===key)||Object.entries(options.keys).some(([k,v])=>k!==recording && v===key))){
      $('keyFeedback').textContent='That shortcut is already assigned.'
      return
    }
    setShortcut(recording,key);return
  }
  if(!state || $('controls').open || settings.open || $('confirm').open || e.target.matches?.('input,select,textarea'))return
  const op=Object.keys(defaultKeys).find(k=>options.enabled[k] && options.keys[k] && options.keys[k]===binding(e))
  if(!op)return
  const id=menu.open?menuId:Number(root.activeElement?.closest('.row')?.dataset.id || surface.querySelector('.row:hover')?.dataset.id)
  const n=state.nodes.find(n=>n.id===id)
  if(!n)return
  e.preventDefault();e.stopPropagation()
  if(menu.open)menu.close()
  act(op,n)
}
root.addEventListener('keydown',hotkey,true)
if(!isMap){
  let width
  observer=new ResizeObserver(()=>{
    if(width!==container.clientWidth){width=container.clientWidth;if(state)render()}
  })
  observer.observe(container)
  function changeDensity(value){
    density=Math.min(2,Math.max(0,value))
    api.storage.local.set({density})
    render()
  }
  $('less').onclick=()=>changeDensity(density-1)
  $('more').onclick=()=>changeDensity(density+1)
  $('densityLabel').onclick=()=>changeDensity((density+1)%3)
  $('here').onclick=()=>{
    const active=state.nodes.filter(n=>n.active).sort((a,b)=>Number(b.focused)-Number(a.focused))
    if(!active.length)return
    const n=active[(active.findIndex(n=>n.id===lastFound)+1)%active.length]
    lastFound=n.id
    const index=new Map(state.nodes.map(node=>[node.id,node]))
    for(let p=n.parent;p!=null;p=index.get(p)?.parent)folded.delete(p)
    render()
    const row=surface.querySelector('[data-id="'+n.id+'"]')
    view.scrollTop=row.offsetTop-view.clientHeight/2+row.offsetHeight/2
    row.querySelector('.node,.jump').focus({preventScroll:true})
  }
  view.addEventListener('wheel',e=>{
    if(!e.altKey)return
    e.preventDefault()
    changeDensity(density-Math.sign(e.deltaY))
  },{passive:false})
}
function nodeActions(n,k){
  menuId=n.id
  $('nodeTitle').textContent=n.label||n.title
  $('nodeInfo').textContent=[n.active?'Active in this window':'',n.orphan?'Orphan':'',pathText(n.url)].filter(Boolean).join(' · ')
  const run=op=>()=>{menu.close();act(op,n)}
  $('visit').onclick=run('jump')
  for(const [id,op] of Object.entries({detach:'forget',remove:'close',detachTree:'forgetTree',removeTree:'closeTree'})){
    const b=$(id)
    b.hidden=!options.enabled[op]
    b.onclick=e=>{
      const action=op.endsWith('Tree')?op:actionFor(op,e,options)
      if(action)run(action)()
    }
  }
  if(!menu.open){
    $('paint').replaceChildren()
    for(const [field,text] of [['nodeColor','This node'],['branchColor','Whole branch']]){
      const label=el('label','swatch',text)
      const input=el('input')
      input.type='color';input.id=field
      input.value=field==='nodeColor'?styles.get(n.id).node:styles.get(n.id).line
      const update=color=>send('paint',{tab:n.tab,id:n.id,field,color}).catch(e=>notice(e.message))
      input.onchange=()=>update(input.value)
      label.append(input)
      const group=el('section','paintRow')
      group.append(label,button('plain','Reset','Reset '+text.toLowerCase(),async()=>{await update(null);menu.close()}))
      $('paint').append(group)
    }
  }
  $('toggleBranch').hidden=!k
  $('toggleBranch').textContent=folded.has(n.id)?'Expand branch':'Collapse branch'
  $('toggleBranch').onclick=()=>{menu.close();toggle(n.id)}
  if(!menu.open) menu.showModal()
}
$('dismiss').onclick=()=>menu.close()
menu.onclick=e=>{
  if(e.target===menu){const r=menu.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)menu.close()}
}
function toggle(id){
  if(folded.has(id)) folded.delete(id);else folded.add(id)
  render()
}
function render(){
  const {nodes,current,eligible,file,fileAccess}=state
  showPositions()
  styles=colorsFor(nodes,colors)
  const mode=level(z)
  const narrow=!isMap && container.clientWidth<186
  const dots=isMap?mode==='nodes':density===0||narrow
  const tracked=nodes.some(n=>n.tab===current)
  if(!isMap){
    $('map').setAttribute('aria-label','Open tree map')
    $('track').setAttribute('aria-label',tracked?'Tracking this tab':'Track this tab')
    container.dataset.density=dots?'nodes':density===1?'titles':'full'
    container.classList.toggle('slim',narrow)
    $('densityLabel').textContent=dots?'Nodes':density===1?'Titles':'Full titles'
    $('less').disabled=dots
    $('more').disabled=narrow||density===2
    $('here').disabled=!nodes.some(n=>n.active)
  }
  if(isMap){
    view.dataset.level=mode
    for(const b of $('levels').children)b.setAttribute('aria-pressed',b.dataset.level===mode)
    $('sidebar').disabled=!state.browser
    $('locate').disabled=!nodes.some(n=>n.active)
  }
  $('track').textContent=tracked?'✓ Tracking this tab':eligible?'＋ Track this tab':'Select a web page or HTML file'
  $('track').title=state.currentTitle||''
  $('track').disabled=tracked||!eligible
  $('hint').hidden=isMap || !file || fileAccess
  $('hint').textContent=firefox?'Allow file access in Firefox’s TabGrove permissions for in-page sidebars and close warnings.':
    'Enable Allow access to file URLs in TabGrove’s details for in-page sidebars and browser close warnings.'
  $('empty').hidden=!!nodes.length
  const roots=nodes.filter(n=>n.parent===null)
  const windows=[...new Set(nodes.map(n=>n.windowId))].sort((a,b)=>a-b)
  const plural=(k,w)=>k+' '+w+(k===1?'':'s')
  $('stats').textContent=plural(nodes.length,'tab')+' · '+plural(roots.length,'tree')+(isMap?' · '+plural(windows.length,'window'):'')
  const kids=new Map()
  for(const n of nodes){
    if(!kids.has(n.parent)) kids.set(n.parent,[])
    kids.get(n.parent).push(n)
  }
  for(const id of folded) if(!kids.has(id)) folded.delete(id)
  $('expand').hidden=!folded.size
  if(menu.open){
    const n=nodes.find(n=>n.id===menuId)
    if(n) nodeActions(n,kids.get(n.id)?.length)
    else menu.close()
  }
  const hasActive=new Set()
  for(const node of nodes.slice().reverse()) if(node.active || hasActive.has(node.id)) hasActive.add(node.parent)
  function card(n){
    const row=el('div','row'+(n.active?' active':'')+(n.focused?' focused':'')+(n.orphan?' orphan':''))
    row.dataset.id=n.id
    const style=styles.get(n.id)
    row.style.setProperty('--node',style.node)
    row.style.setProperty('--node-ink',ink(style.node))
    row.style.setProperty('--branch',style.line)
    row.classList.toggle('customNode',Boolean(n.nodeColor || style.branch))
    const k=kids.get(n.id)?.length || 0, closed=folded.has(n.id)
    row.oncontextmenu=e=>{e.preventDefault();nodeActions(n,k)}
    if(dots){
      const info=[n.label,n.title,'Window '+(windows.indexOf(n.windowId)+1),n.active?'Active':'',n.orphan?'Orphan':''].filter(Boolean).join(' · ')
      const dot=button('node',closed?'+':'',info+' · Click to go to tab · Right-click for actions',()=>act('jump',n))
      if(closed && hasActive.has(n.id)) row.classList.add('containsActive')
      row.append(dot)
      return row
    }
    const fold=button('fold',k?(closed?'▸':'▾'):'•',k?(closed?'Expand branch':'Collapse branch'):'Leaf',()=>toggle(n.id))
    fold.disabled=!k
    if(k) fold.setAttribute('aria-expanded',!closed)
    const go=button('jump','',[n.label,n.title,n.url].filter(Boolean).join('\n'),()=>act('jump',n))
    go.append(el('span','title',n.label || n.title))
    if(isMap) go.append(el('span','url',n.label ? n.title : pathText(n.url)))
    const tags=el('span','tagline')
    if(n.active) tags.append(el('span','dot'))
    tags.append('W'+(windows.indexOf(n.windowId)+1)+(n.active?' active':''))
    if(k) tags.append(' · '+k+(closed && hasActive.has(n.id)?' • active inside':''))
    if(n.orphan) tags.append(el('span','orphanText','◇ Orphan'))
    go.append(tags)
    const actions=el('div','actions')
    for(const [op,symbol,title] of [['forget','−','Stop tracking, keep tab open'],['close','×','Close tab']]){
      if(!options.enabled[op])continue
      const hint=options.modifier && options.enabled[op+'Tree']?' · '+options.modifier+' + click: '+featureNames[op+'Tree']:''
      actions.append(button(op,symbol,title+hint,e=>{
        const action=actionFor(op,e,options)
        if(action)act(action,n)
        else notice('This modified action is off. Check Controls & shortcuts.')
      }))
    }
    row.append(fold,go,actions)
    return row
  }
  const focused=root.activeElement?.closest('.row')?.dataset.id
  surface.replaceChildren()
  if(!isMap){
    const budget=Math.max(0,view.clientWidth-(dots?42:184))
    const list=document.createDocumentFragment()
    const visible=outline(nodes,folded)
    for(const {n,depth,indent} of visible){
      const row=card(n)
      row.style.marginLeft=Math.min(indent*(dots?19:13),budget)+'px'
      row.dataset.depth=depth
      row.title='Level '+(depth+1)+' · '+(n.label||n.title)
      if(depth)row.classList.add('linked')
      list.append(row)
    }
    surface.append(list)
    const positions=new Map()
    const ns='http://www.w3.org/2000/svg'
    const lines=document.createElementNS(ns,'svg')
    lines.classList.add('stems')
    for(const row of surface.children){
      const id=Number(row.dataset.id)
      positions.set(id,{x:row.offsetLeft+13,y:row.offsetTop,h:row.offsetHeight})
    }
    for(const {n} of visible){
      const a=positions.get(n.parent),b=positions.get(n.id)
      if(!a)continue
      const path=document.createElementNS(ns,'path')
      const start=a.y+a.h-(dots?4:0)
      path.setAttribute('d',a.x===b.x?'M'+a.x+' '+start+'V'+(b.y+4):
        'M'+a.x+' '+start+'V'+(b.y+b.h/2-4)+'q0 4 4 4H'+b.x)
      path.setAttribute('stroke',styles.get(n.id).line)
      lines.append(path)
    }
    surface.prepend(lines)
    if(focused)surface.querySelector('[data-id="'+focused+'"] :is(.node,.jump)')?.focus({preventScroll:true})
    return
  }
  const cards=new Map()
  const dims=mode==='nodes' ? {cardWidth:40,cardHeight:40,gapX:96,gapY:40}
    : {cardWidth:320,cardHeight:mode==='titles'?72:98,gapX:56,gapY:24}
  const heights=new Map()
  const hidden=new Set()
  for(const n of nodes){
    if(folded.has(n.parent)||hidden.has(n.parent)){hidden.add(n.id);continue}
    const row=card(n)
    row.style.width=dims.cardWidth+'px'
    cards.set(n.id,row)
    surface.append(row)
  }
  if(mode==='detail') for(const [id,row] of cards) heights.set(id,row.offsetHeight)
  scene=layout(nodes,folded,{...dims,heights})
  const ns='http://www.w3.org/2000/svg', links=document.createElementNS(ns,'svg')
  links.classList.add('links')
  for(const [a,b] of scene.edges){
    const p=scene.points.get(a),q=scene.points.get(b),path=document.createElementNS(ns,'path')
    const mid=(p.x+p.w+q.x)/2, start=p.y+p.h/2, end=q.y+q.h/2
    path.setAttribute('d','M'+(p.x+p.w)+' '+start+' C'+mid+' '+start+' '+mid+' '+end+' '+q.x+' '+end)
    path.setAttribute('fill','none');path.setAttribute('stroke',styles.get(b).line);path.setAttribute('stroke-width','2')
    path.setAttribute('vector-effect','non-scaling-stroke')
    links.append(path)
  }
  surface.prepend(links)
  for(const [id,row] of cards){
    const p=scene.points.get(id)
    row.style.left=p.x+'px';row.style.top=p.y+'px'
  }
  if(!nodes.length) initialized=false
  else if(!initialized){initialized=true;fit();return}
  transform()
}
function transform(){
  surface.style.transform='translate('+x+'px,'+y+'px) scale('+z+')'
  surface.style.setProperty('--marker',z<.2?8/z+'px':'0px')
  view.style.backgroundPosition=x+'px '+y+'px'
  $('scale').textContent=(z<.1?(z*100).toFixed(1):Math.round(z*100))+'%'
}
function fit(){
  if(!scene?.width) return
  const space=()=>Math.min((view.clientWidth-60)/scene.width,(view.clientHeight-60)/scene.height)
  if(view.dataset.level!=='titles'){z=1;render()}
  z=Math.min(1,space())
  if(z<.75){
    z=.55;render()
    z=Math.max(.001,Math.min(.65,space()))
  }
  x=(view.clientWidth-scene.width*z)/2
  y=(view.clientHeight-scene.height*z)/2
  transform()
}
function zoom(factor,cx=view.clientWidth/2,cy=view.clientHeight/2){
  const next=Math.max(.001,Math.min(2.5,Math.round(z*factor*10000)/10000))
  const wx=(cx-x)/z, wy=(cy-y)/z
  if(level(next)!==level(z) && scene?.points.size){
    // Keep the nearest node anchored while cards change size and spacing.
    let anchor,dist=Infinity
    for(const [id,p] of scene.points){
      const dx=p.x+p.w/2-wx, dy=p.y+p.h/2-wy
      if(dx*dx+dy*dy<dist){dist=dx*dx+dy*dy;anchor={id,dx:dx*z,dy:dy*z}}
    }
    z=next;render()
    const p=scene.points.get(anchor.id)
    x=cx+anchor.dx-(p.x+p.w/2)*z;y=cy+anchor.dy-(p.y+p.h/2)*z
  }else{
    x=cx-wx*next;y=cy-wy*next;z=next
    if(view.dataset.level!==level(z))render()
  }
  transform()
}
if(isMap){
  for(const b of $('levels').children)b.onclick=()=>{
    zoom(({nodes:.55,titles:1,detail:1.25})[b.dataset.level]/z)
    if(scene.width*z<view.clientWidth-60)x=(view.clientWidth-scene.width*z)/2
    if(scene.height*z<view.clientHeight-60)y=(view.clientHeight-scene.height*z)/2
    transform()
  }
  $('locate').onclick=()=>{
    const active=state.nodes.filter(n=>n.active).sort((a,b)=>Number(b.focused)-Number(a.focused))
    if(!active.length)return
    const n=active[(active.findIndex(n=>n.id===lastFound)+1)%active.length]
    lastFound=n.id
    const index=new Map(state.nodes.map(node=>[node.id,node]))
    for(let p=n.parent;p!=null;p=index.get(p)?.parent)folded.delete(p)
    z=Math.max(.55,z);render()
    const p=scene.points.get(n.id)
    x=view.clientWidth/2-(p.x+p.w/2)*z;y=view.clientHeight/2-(p.y+p.h/2)*z
    transform()
    surface.querySelector('[data-id="'+n.id+'"] :is(.jump,.node)')?.focus({preventScroll:true})
  }
  $('in').onclick=()=>zoom(1.2)
  $('out').onclick=()=>zoom(1/1.2)
  $('fit').onclick=fit
  view.onpointerdown=e=>{
    if(e.button!==0 || e.target.closest('button')) return
    drag={x:e.clientX-x,y:e.clientY-y}
    view.setPointerCapture(e.pointerId);view.classList.add('dragging')
  }
  view.onpointermove=e=>{if(drag){x=e.clientX-drag.x;y=e.clientY-drag.y;transform()}}
  view.onlostpointercapture=()=>{drag=null;view.classList.remove('dragging')}
  view.addEventListener('wheel',e=>{
    e.preventDefault()
    const box=view.getBoundingClientRect()
    zoom(Math.exp(-e.deltaY*.0015),e.clientX-box.left,e.clientY-box.top)
  },{passive:false})
  view.ondblclick=e=>{if(!e.target.closest('button'))fit()}
}
refresh()
return ()=>{
  clearTimeout(timer)
  clearTimeout(noticeTimer)
  observer?.disconnect()
  api.runtime.onMessage.removeListener(onMessage)
  api.storage.onChanged.removeListener(onPreferences)
  root.removeEventListener('keydown',hotkey,true)
}
}
