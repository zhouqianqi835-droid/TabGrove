const api=globalThis.browser ?? globalThis.chrome
import {start} from './panel.js'
const MIN=48,MAX=520
const clamp=width=>Math.max(MIN,Math.min(MAX,Math.round(width)))

// Root margins reflow ordinary content, but fixed elements and vw lengths
// resolve against the viewport. Constrain those without reparenting the page
// or transforming the body (which would make fixed controls scroll away).
function pageSpace(){
  const sheet=new CSSStyleSheet()
  const marker='data-tabgrove-'+crypto.getRandomValues(new Uint32Array(2)).join('-')
  const marked=new Set(),pending=new Set()
  const rules=new Map()
  let side,size,frame,measureAll,base
  function unmark(node){
    node.removeAttribute(marker)
    marked.delete(node)
  }
  function measure(){
    frame=null
    const body=document.body
    if(!body)return
    const nodes=new Set()
    if(measureAll){
      marked.forEach(unmark)
      pending.clear()
      pending.add(body)
      measureAll=false
    }
    for(const node of pending){
      if(!body.contains(node))continue
      nodes.add(node)
      for(const child of node.querySelectorAll('*'))nodes.add(child)
    }
    pending.clear()
    for(const node of marked)if(!node.isConnected || nodes.has(node))unmark(node)
    const viewport=document.documentElement.clientWidth
    const available=viewport-size
    const edge=side==='left'?'marginLeft':'marginRight'
    const previous=rules.size
    const updates=[]
    for(const node of nodes){
      if(!(node instanceof HTMLElement))continue
      const style=getComputedStyle(node)
      const fixed=style.position==='fixed'
      // Leave intentionally wide scrollers and off-canvas menus alone.
      const wide=node.offsetWidth>available && (location.protocol==='file:' || node.offsetWidth<=innerWidth+1)
      if(!fixed && !wide)continue
      // A transformed ancestor already positions its own fixed descendants.
      if(fixed && node.offsetParent)continue
      // Fixed elements with auto insets can already follow the root margin.
      // A second full offset pushes the YouTube and Bilibili mastheads offscreen.
      const rect=fixed?node.getBoundingClientRect():null
      const gap=fixed?(side==='left'?rect.left:viewport-rect.right):0
      const move=fixed && rect.width>0 && gap<size && gap>=-Math.max(1,innerWidth-viewport)
      if(!move && !wide)continue
      const inset=move?parseFloat(style[edge])||0:0
      const limit=wide?'box-sizing:border-box!important;min-width:0!important;max-width:min(100%,var(--tabgrove-room))!important;':''
      const shift=move?'margin-'+side+':calc(var(--tabgrove-size) + '+inset+'px)!important;':''
      updates.push([node,limit+shift])
    }
    // Batch writes after measuring. Never replace a site's inline styles.
    for(const [node,rule] of updates){
      if(!rules.has(rule))rules.set(rule,rules.size)
      node.setAttribute(marker,rules.get(rule))
      marked.add(node)
    }
    if(rules.size!==previous)sheet.replaceSync(base+[...rules].map(([rule,id])=>'html:root ['+marker+'="'+id+'"]{'+rule+'}').join(''))
  }
  function schedule(){
    if(!frame)frame=requestAnimationFrame(measure)
  }
  const observer=new MutationObserver(changes=>{
    for(const change of changes){
      for(const node of change.addedNodes)if(node.nodeType===1)pending.add(node)
    }
    if(pending.size)schedule()
  })
  document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet]
  observer.observe(document.documentElement,{childList:true,subtree:true})
  return {
    reserve(edge,width,dragging){
      side=edge;size=width
      const room=document.documentElement.clientWidth-size
      // While dragging, reuse the measured rules and only change the two dimensions.
      if(dragging && sheet.cssRules.length){
        const style=sheet.cssRules[0].style
        style.setProperty('--tabgrove-size',size+'px')
        style.setProperty('--tabgrove-room',room+'px')
        return
      }
      base='html:root{--tabgrove-size:'+size+'px;--tabgrove-room:'+room+'px;'+
        '--tabgrove-right:'+(side==='right'?'var(--tabgrove-size)':'0px')+';'+
        'position:relative!important;margin-'+side+':var(--tabgrove-size)!important;width:auto!important;min-width:0!important}'
      rules.clear()
      measureAll=true
      sheet.replaceSync(base)
      schedule()
    },
    release(){
      observer.disconnect()
      cancelAnimationFrame(frame)
      marked.forEach(unmark)
      document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==sheet)
    }
  }
}

export async function mount(win,side,html,css){
  if(!['file:','http:','https:'].includes(location.protocol))throw Error('Use the native sidebar on this page.')
  globalThis.__tabGroveRail?.()
  const host=document.createElement('div')
  const root=host.attachShadow({mode:'closed'})
  const panel=document.createElement('section')
  panel.className='panel'
  // The worker sends only the body of the packaged panel.html.
  const template=new DOMParser().parseFromString(html,'text/html')
  panel.append(...template.body.childNodes)
  const theme=new CSSStyleSheet()
  theme.replaceSync(css.replaceAll(':root{','.panel{').replaceAll('body','.panel'))
  root.adoptedStyleSheets=[theme]
  const grip=document.createElement('div')
  grip.id='grip'
  grip.setAttribute('role','separator')
  grip.setAttribute('aria-orientation','vertical')
  grip.setAttribute('aria-label','Resize TabGrove sidebar')
  grip.tabIndex=0
  grip.title='Drag to resize · Double-click for compact view'
  root.append(panel,grip)
  const local=location.protocol==='file:'
  const widthKey=local?'railWidth':'webRailWidth'
  const defaultWidth=local?282:56
  const prefs=await api.storage.local.get(widthKey)
  const space=pageSpace()
  let width=clamp(prefs[widthKey]||defaultWidth),stop,held=false
  grip.setAttribute('aria-valuemin',MIN)
  grip.setAttribute('aria-valuemax',MAX)
  function resize(){
    const size=clamp(Math.min(width,innerWidth*.68))
    host.style.cssText='all:initial!important;position:fixed!important;top:0!important;bottom:0!important;'+side+':0!important;width:'+size+'px!important;z-index:2147483646!important;display:block!important;direction:ltr!important;'
    panel.dataset.side=grip.dataset.side=side
    grip.setAttribute('aria-valuenow',size)
    space.reserve(side,size,held)
  }
  function save(){api.storage.local.set({[widthKey]:width})}
  grip.onpointerdown=e=>{
    if(!e.isTrusted||e.button!==0)return
    held=true;grip.setPointerCapture(e.pointerId);e.preventDefault()
  }
  grip.onpointermove=e=>{
    if(!held)return
    width=clamp(side==='left'?e.clientX:document.documentElement.clientWidth-e.clientX)
    resize()
  }
  grip.onlostpointercapture=()=>{held=false;resize();save()}
  grip.ondblclick=()=>{width=width<170?282:MIN;resize();save()}
  grip.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault()
    width=clamp(width+((e.key==='ArrowLeft')===(side==='left')?-16:16))
    resize();save()
  }
  const changed=(c,area)=>{
    if(area==='local' && c[widthKey] && !held){width=clamp(c[widthKey].newValue||defaultWidth);resize()}
  }
  function receive(m,sender,reply){
    if(sender.id!==api.runtime.id)return
    if(m.op==='dismissRail')close()
    if(m.op==='place'){
      if(win!==m.win || !host.isConnected){close();return}
      side=m.side;resize();reply(true)
    }
  }
  function close(){
    stop?.()
    host.remove()
    space.release()
    window.removeEventListener('resize',resize)
    window.removeEventListener('pagehide',close)
    api.runtime.onMessage.removeListener(receive)
    api.storage.onChanged.removeListener(changed)
    delete globalThis.__tabGroveRail
  }
  globalThis.__tabGroveRail=close
  try{
    resize()
    document.documentElement.append(host)
    // Do not let site shortcuts or page scripts activate extension controls.
    for(const type of ['click','keydown','contextmenu','input','change']){
      root.addEventListener(type,e=>{if(!e.isTrusted)e.stopImmediatePropagation()},true)
      root.addEventListener(type,e=>e.stopPropagation())
    }
    window.addEventListener('resize',resize)
    window.addEventListener('pagehide',close)
    api.runtime.onMessage.addListener(receive)
    api.storage.onChanged.addListener(changed)
    stop=await start(root,win)
  }catch(e){close();throw e}
}
