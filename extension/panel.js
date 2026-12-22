import {layout} from './tree.mjs'
const $=id=>document.getElementById(id)
const isMap=location.search==='?map'
document.body.classList.toggle('map',isMap)
const win=(await chrome.windows.getCurrent()).id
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
    const next=await send('state')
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
    const r=await send(op,{id:n.id,tab:n.tab,confirmed})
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
function render(){
  const {nodes,current,eligible,file,fileAccess}=state
  const tracked=nodes.some(n=>n.tab===current)
  $('track').textContent=tracked?'✓ Tracking this tab':eligible?'＋ Track this tab':'Select a web page or HTML file'
  $('track').disabled=tracked||!eligible
  $('hint').hidden=isMap || !file || fileAccess
  $('hint').textContent='Enable Allow access to file URLs in TabGrove’s details for browser close warnings.'
  $('empty').hidden=!!nodes.length
  $('expand').hidden=!folded.size
  const roots=nodes.filter(n=>n.parent===null)
  const windows=[...new Set(nodes.map(n=>n.windowId))].sort((a,b)=>a-b)
  const plural=(k,w)=>k+' '+w+(k===1?'':'s')
  $('stats').textContent=plural(nodes.length,'tab')+' · '+plural(roots.length,'tree')+(isMap?' · '+plural(windows.length,'window')+'   /   Drag to pan · Scroll to zoom':'')
  const kids=new Map()
  for(const n of nodes){
    if(!kids.has(n.parent)) kids.set(n.parent,[])
    kids.get(n.parent).push(n)
  }
  for(const id of folded) if(!kids.has(id)) folded.delete(id)
  const hasActive=new Set()
  for(const node of nodes.slice().reverse()) if(node.active || hasActive.has(node.id)) hasActive.add(node.parent)
  function card(n){
    const row=el('div','row'+(n.active?' active':'')+(n.focused?' focused':'')+(n.orphan?' orphan':''))
    row.dataset.id=n.id
    const k=kids.get(n.id)?.length || 0, closed=folded.has(n.id)
    const fold=button('fold',k?(closed?'▸':'▾'):'•',k?(closed?'Expand branch':'Collapse branch'):'Leaf',()=>{
      if(closed) folded.delete(n.id); else folded.add(n.id)
      render()
    })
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
        for(const c of kids.get(n.id)) group.append(branch(c))
        b.append(group)
      }
      return b
    }
    for(const root of roots) surface.append(branch(root))
    return
  }
  scene=layout(nodes,folded)
  const ns='http://www.w3.org/2000/svg', links=document.createElementNS(ns,'svg')
  links.classList.add('links')
  for(const [a,b] of scene.edges){
    const p=scene.points.get(a),q=scene.points.get(b),path=document.createElementNS(ns,'path')
    const mid=p.x+277
    path.setAttribute('d','M'+(p.x+246)+' '+(p.y+45)+' C'+mid+' '+(p.y+45)+' '+mid+' '+(q.y+45)+' '+q.x+' '+(q.y+45))
    path.setAttribute('fill','none');path.setAttribute('stroke','#90afa3');path.setAttribute('stroke-width','2')
    links.append(path)
  }
  surface.append(links)
  for(const n of nodes){
    const p=scene.points.get(n.id)
    if(!p) continue
    const row=card(n)
    row.style.left=p.x+'px';row.style.top=p.y+'px'
    surface.append(row)
  }
  if(!nodes.length) initialized=false
  else if(!initialized){fit();initialized=true}
  transform()
}
function transform(){
  surface.style.transform='translate('+x+'px,'+y+'px) scale('+z+')'
  view.style.backgroundPosition=x+'px '+y+'px'
  $('scale').textContent=Math.round(z*100)+'%'
}
function fit(){
  if(!scene?.width) return
  z=Math.max(.015,Math.min(1,(view.clientWidth-60)/scene.width,(view.clientHeight-60)/scene.height))
  x=(view.clientWidth-scene.width*z)/2
  y=(view.clientHeight-scene.height*z)/2
  transform()
}
function zoom(factor,cx=view.clientWidth/2,cy=view.clientHeight/2){
  const next=Math.max(.015,Math.min(2,z*factor))
  x=cx-(cx-x)*next/z;y=cy-(cy-y)*next/z;z=next
  transform()
}
if(isMap){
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
