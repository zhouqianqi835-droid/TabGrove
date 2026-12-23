const api=globalThis.browser ?? globalThis.chrome
import {start} from './panel.js'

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
    const available=document.documentElement.clientWidth-size
    const edge=side==='left'?'marginLeft':'marginRight'
    const previous=rules.size
    const updates=[]
    for(const node of nodes){
      if(!(node instanceof HTMLElement))continue
      const style=getComputedStyle(node)
      const fixed=style.position==='fixed'
      const wide=node.offsetWidth>available
      if(!fixed && !wide)continue
      // A transformed ancestor already positions its own fixed descendants.
      if(fixed && node.offsetParent)continue
      const inset=fixed?parseFloat(style[edge])||0:0
      const limit=wide?'box-sizing:border-box!important;min-width:0!important;max-width:min(100%,var(--tabgrove-room))!important;':''
      const shift=fixed?'margin-'+side+':calc(var(--tabgrove-size) + '+inset+'px)!important;':''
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
  if(location.protocol!=='file:')throw Error('Use the native sidebar on websites.')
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
  const {railWidth=282}=await api.storage.local.get('railWidth')
  const space=pageSpace()
  let width=railWidth,stop,held=false
  function resize(){
    const size=Math.max(58,Math.min(width,520,innerWidth*.68))
    host.style.cssText='all:initial!important;position:fixed!important;top:0!important;bottom:0!important;'+side+':0!important;width:'+size+'px!important;z-index:2147483646!important;display:block!important;direction:ltr!important;'
    grip.dataset.side=side
    grip.setAttribute('aria-valuenow',size)
    space.reserve(side,size,held)
  }
  function save(){api.storage.local.set({railWidth:width})}
  grip.onpointerdown=e=>{
    if(!e.isTrusted||e.button!==0)return
    held=true;grip.setPointerCapture(e.pointerId);e.preventDefault()
  }
  grip.onpointermove=e=>{
    if(!held)return
    width=Math.max(58,Math.min(520,Math.round(side==='left'?e.clientX:innerWidth-e.clientX)))
    resize()
  }
  grip.onlostpointercapture=()=>{held=false;resize();save()}
  grip.ondblclick=()=>{width=width<170?282:64;resize();save()}
  grip.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault()
    width=Math.max(58,Math.min(520,width+((e.key==='ArrowLeft')===(side==='left')?-16:16)))
    resize();save()
  }
  const changed=(c,area)=>{
    if(area==='local' && c.railWidth && !held){width=c.railWidth.newValue||282;resize()}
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
