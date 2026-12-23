import {layout,level} from './tree.mjs'
import {fields,palettes,palette,colorsFor,ink} from './colors.mjs'
const hostParam=new URLSearchParams(location.search).get('left')
const isLeft=hostParam!==null
const $=id=>document.getElementById(id)
const isMap=location.search==='?map'
document.body.classList.toggle('map',isMap)
const win=isLeft?Number(hostParam):(await chrome.windows.getCurrent()).id
const view=$('viewport'), surface=$('surface'), folded=new Set()
let state, scene, initialized=false, timer, noticeTimer, generation=0
let x=30,y=30,z=1,drag
function notice(text){
  $('notice').textContent=text
  $('notice').hidden=false
  clearTimeout(noticeTimer)
  noticeTimer=setTimeout(()=>$('notice').hidden=true,4200)
}
async function send(op,payload={}){
  const response=await chrome.runtime.sendMessage({op,win,...payload})
  if (!response || response.error) throw Error(response?.error||'Reload the extension and reopen the panel.')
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
chrome.runtime.onMessage.addListener(m=>{if(m.op==='changed') later()})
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
    const r=await send(op,{id:n.id,tab:n.tab,confirmed,win:op==='track'?state.browser:win})
    if (r?.confirm) {
      const k=r.confirm, closing=op==='close', d=$('confirm')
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
let colors=palette('Grove'),side='native'
const settings=$('settings')
function applyColors(){
  for(const key of Object.keys(fields)){
    document.documentElement.style.setProperty('--c-'+key,colors[key])
    $('color-'+key).value=colors[key]
  }
  document.documentElement.style.setProperty('--active-ink',ink(colors.active))
  for(const item of $('presets').children) item.setAttribute('aria-pressed',Object.keys(fields).every(k=>colors[k]===palette(item.title)[k]))
  if(state) render()
}
function saveColors(next){
  colors=next
  applyColors()
  chrome.storage.local.set({colors}).catch(e=>notice(e.message))
}
function setPosition(value){
  side=value
  $('left').setAttribute('aria-pressed',side==='left')
  $('native').setAttribute('aria-pressed',side!=='left')
  $('showSide').textContent=side==='left'?'Open left sidebar':'Open browser sidebar'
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
const prefs=await chrome.storage.local.get(['colors','sidebarSide'])
colors={...colors,...prefs.colors}
applyColors()
setPosition(prefs.sidebarSide||'native')
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local') return
  if(changes.colors){colors=changes.colors.newValue||palette('Grove');applyColors()}
  if(changes.sidebarSide)setPosition(changes.sidebarSide.newValue||'native')
})
for(const id of ['left','native']) $(id).onclick=()=>{
  setPosition(id)
  chrome.storage.local.set({sidebarSide:id}).catch(e=>notice(e.message))
}
$('appearance').onclick=()=>settings.showModal()
$('done').onclick=()=>settings.close()
$('resetColors').onclick=()=>saveColors(palette('Grove'))
$('showSide').onclick=$('sidebar').onclick=async()=>{
  settings.close()
  if(!state?.browser)return notice('Select a browser window first.')
  try {
    if(side==='left')return await send('left',{win:state.browser})
    await chrome.sidePanel.open({windowId:state.browser})
    await chrome.windows.update(state.browser,{focused:true})
    await send('undock')
  } catch(e) {notice(side==='left'?e.message:'Open the sidebar with Alt+Shift+J in your browsing window.')}
}
$('expand').onclick=()=>{folded.clear();render();if(isMap) fit()}
$('full').onclick=async()=>{
  try{if(document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen()}
  catch {notice('Use F11 for full screen.')}
}
document.onfullscreenchange=()=>$('full').textContent=document.fullscreenElement?'Exit full screen':'Full screen'
function pathText(url){
  try {
    const u=new URL(url)
    return decodeURIComponent(u.protocol==='file:' ? u.pathname.split('/').pop()+u.hash : u.host+u.pathname)
  } catch {return url}
}
const menu=$('nodeMenu')
let menuId, lastFound,styles
function nodeActions(n,k){
  menuId=n.id
  $('nodeTitle').textContent=n.label||n.title
  $('nodeInfo').textContent=[n.active?'Active in this window':'',n.orphan?'Orphan':'',pathText(n.url)].filter(Boolean).join(' · ')
  const run=op=>()=>{menu.close();act(op,n)}
  $('visit').onclick=run('jump')
  $('detach').onclick=run('forget')
  $('remove').onclick=run('close')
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
  styles=colorsFor(nodes,colors)
  const mode=level(z)
  if(isMap){
    view.dataset.level=mode
    for(const b of $('levels').children)b.setAttribute('aria-pressed',b.dataset.level===mode)
    $('sidebar').disabled=!state.browser
    $('locate').disabled=!nodes.some(n=>n.active)
  }
  const tracked=nodes.some(n=>n.tab===current)
  $('track').textContent=tracked?'✓ Tracking this tab':eligible?'＋ Track this tab':'Select a web page or HTML file'
  $('track').title=state.currentTitle||''
  $('track').disabled=tracked||!eligible
  $('hint').hidden=isMap || !file || fileAccess
  $('hint').textContent='Enable Allow access to file URLs in TabGrove’s details for browser close warnings.'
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
    if(isMap && mode==='nodes'){
      const info=[n.label,n.title,'Window '+(windows.indexOf(n.windowId)+1),n.active?'Active':'',n.orphan?'Orphan':''].filter(Boolean).join(' · ')
      const dot=button('node',closed?'+':'',info,()=>nodeActions(n,k))
      dot.setAttribute('aria-haspopup','dialog')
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
    actions.append(button('forget','−','Stop tracking, keep tab open',()=>act('forget',n)),
      button('close','×','Close tab',()=>act('close',n)))
    row.append(fold,go,actions)
    return row
  }
  surface.replaceChildren()
  if(!isMap){
    function branch(n){
      const b=el('div','branch')
      b.append(card(n))
      if(kids.has(n.id) && !folded.has(n.id)){
        const group=el('div','children')
        group.style.setProperty('--branch',styles.get(n.id).line)
        for(const c of kids.get(n.id)) group.append(branch(c))
        b.append(group)
      }
      return b
    }
    for(const root of roots) surface.append(branch(root))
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
