import {start} from './panel.js'

export async function mount(win,side,html,css){
  globalThis.__tabGroveRail?.()
  const host=document.createElement('div')
  const root=host.attachShadow({mode:'closed'})
  const panel=document.createElement('section')
  panel.className='panel'
  panel.innerHTML=html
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
  const space=new CSSStyleSheet()
  const {railWidth=282}=await chrome.storage.local.get('railWidth')
  let width=railWidth,stop,held=false
  function resize(){
    const size=Math.max(58,Math.min(width,520,innerWidth*.68))
    host.style.cssText='all:initial!important;position:fixed!important;top:0!important;bottom:0!important;'+side+':0!important;width:'+size+'px!important;z-index:2147483646!important;display:block!important;direction:ltr!important;'
    grip.dataset.side=side
    grip.setAttribute('aria-valuenow',size)
    space.replaceSync('html:root{margin-'+side+':'+size+'px!important;width:auto!important}')
  }
  function save(){chrome.storage.local.set({railWidth:width})}
  grip.onpointerdown=e=>{
    if(!e.isTrusted||e.button!==0)return
    held=true;grip.setPointerCapture(e.pointerId);e.preventDefault()
  }
  grip.onpointermove=e=>{
    if(!held)return
    width=Math.max(58,Math.min(520,Math.round(side==='left'?e.clientX:innerWidth-e.clientX)))
    resize()
  }
  grip.onlostpointercapture=()=>{held=false;save()}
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
    if(sender.id!==chrome.runtime.id)return
    if(m.op==='dismissRail')close()
    if(m.op==='place'){
      if(win!==m.win || !host.isConnected){close();return}
      side=m.side;resize();reply(true)
    }
  }
  function close(){
    stop?.()
    host.remove()
    document.adoptedStyleSheets=document.adoptedStyleSheets.filter(sheet=>sheet!==space)
    window.removeEventListener('resize',resize)
    window.removeEventListener('pagehide',close)
    chrome.runtime.onMessage.removeListener(receive)
    chrome.storage.onChanged.removeListener(changed)
    delete globalThis.__tabGroveRail
  }
  globalThis.__tabGroveRail=close
  try{
    resize()
    document.adoptedStyleSheets=[...document.adoptedStyleSheets,space]
    document.documentElement.append(host)
    // Do not let site shortcuts or page scripts activate extension controls.
    for(const type of ['click','keydown','contextmenu','input','change']){
      root.addEventListener(type,e=>{if(!e.isTrusted)e.stopImmediatePropagation()},true)
      root.addEventListener(type,e=>e.stopPropagation())
    }
    window.addEventListener('resize',resize)
    window.addEventListener('pagehide',close)
    chrome.runtime.onMessage.addListener(receive)
    chrome.storage.onChanged.addListener(changed)
    stop=await start(root,win)
  }catch(e){close();throw e}
}
