// Chrome for Testing, disposable user data, local fixture, TabGrove only.
const {chromium}=require('playwright')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
const extension=path.resolve(__dirname,'../extension')
const sample=pathToFileURL(path.resolve(__dirname,'reflow.html')).href
const base='chrome-extension://alhifcogkpodmmcdebjbmaeblnjkmgbd/panel.html'

async function test(){
  const ctx=await chromium.launchPersistentContext('',{
    executablePath:chromium.executablePath(),headless:true,viewport:null,
    args:['--window-size=1440,920','--headless=new','--disable-extensions-except='+extension,'--load-extension='+extension,
          '--no-first-run','--disable-background-networking'],
    ignoreDefaultArgs:['--disable-extensions']
  })
  ctx.setDefaultTimeout(20000)
  try{
    const shot=(p,name)=>process.env.SHOTS?p.screenshot({path:path.join(process.env.SHOTS,name+'.png')}):Promise.resolve()
    const errors=[]
    ctx.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    ctx.on('weberror',e=>errors.push(e.error().message))
    const page=await ctx.newPage()
    await page.goto(sample)
    const w=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker')
    const opening=ctx.waitForEvent('page')
    await w.evaluate(url=>chrome.windows.create({type:'popup',url,width:1040,height:700}),base+'?map')
    const map=await opening
    await map.waitForLoadState()
    await page.bringToFront()
    await map.locator('#track:enabled').click()
    await map.locator('.row').waitFor()
    const childOpened=ctx.waitForEvent('page')
    await page.locator('a').click({button:'middle'})
    const child=await childOpened
    await child.waitForLoadState()
    await page.bringToFront()
    await map.locator('[data-id="2"]').waitFor()
    const geometry=()=>page.evaluate(()=>Object.fromEntries(
      [...document.querySelectorAll('body,main,header,nav,aside,footer,section')].map(node=>{
        const r=node.getBoundingClientRect()
        return [node.localName,[r.left,r.right]]
      })))
    const original=await geometry()
    if(process.env.SHOTS)await page.waitForFunction(()=>![...document.documentElement.children].some(e=>e.style.zIndex==='2147483647'))
    await shot(page,'before')
    const width=await page.evaluate(()=>document.documentElement.clientWidth)
    async function verify(left,right){
      await page.waitForFunction(([left,right])=>{
        const b=document.querySelector('header').getBoundingClientRect()
        return b.left===left && b.right===right
      },[left,right]).catch(async err=>{console.log('Geometry',await geometry());throw err})
      const boxes=await geometry()
      for(const tag of ['main','body','header','footer'])assert.deepEqual(boxes[tag],[left,right],tag)
      assert.equal(boxes.nav[0],left)
      assert.equal(boxes.aside[1],right)
      if(boxes.section)assert.deepEqual(boxes.section,[left,right])
    }
    for(const side of ['left','right']){
      await map.locator('#appearance').click()
      await map.locator('#'+side).click()
      await page.waitForTimeout(350)
      await shot(page,side)
      await verify(side==='left'?282:0,side==='left'?width:width-282)
    }
    await page.evaluate(()=>{
      const bar=document.createElement('section')
      bar.style.cssText='position:fixed;inset:20px 0 auto;height:10px'
      document.body.append(bar)
    })
    await page.waitForFunction(w=>document.querySelector('section').getBoundingClientRect().right===w,width-282)
    await page.mouse.move(width-279,300)
    await page.mouse.down()
    await page.mouse.move(width-90,300,{steps:5})
    await page.mouse.up()
    await verify(0,width-90)
    await page.mouse.move(500,400)
    await shot(page,'compact')
    await page.evaluate(()=>window.scrollTo(0,180))
    assert.equal(await page.locator('header').evaluate(h=>h.getBoundingClientRect().top),0)
    const point=await w.evaluate(async()=>{
      const [tab]=await chrome.tabs.query({active:true,windowType:'normal'})
      return (await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
        const host=[...document.documentElement.children].find(e=>e.style.zIndex==='2147483646')
        const panel=chrome.dom.openOrClosedShadowRoot(host)
        const r=panel.querySelector('[data-id="2"] .node').getBoundingClientRect()
        return [r.x+r.width/2,r.y+r.height/2]
      }}))[0].result
    })
    await page.mouse.click(...point)
    await map.locator('.active[data-id="2"]').waitFor()
    const win=await w.evaluate(async()=>(await chrome.windows.getLastFocused({windowTypes:['normal']})).id)
    await map.evaluate(win=>chrome.runtime.sendMessage({op:'undock',win}),win)
    await page.evaluate(()=>document.querySelector('section').remove())
    assert.deepEqual(await geometry(),original)
    assert.equal(await page.evaluate(()=>
      [...document.querySelectorAll('*')].some(e=>e.getAttributeNames().some(a=>a.startsWith('data-tabgrove-')))),false)
    console.log('PASS reflow on both sides, dynamic elements, resize, fixed scrolling, compact sidebar jump and cleanup')
    await map.bringToFront()
    await map.locator('[data-level="nodes"]').click()
    const dot=map.locator('[data-id="1"] .node')
    await dot.click({button:'right'})
    await map.locator('#nodeMenu[open]').waitFor()
    await shot(map,'right-click')
    assert.equal(await map.locator('[data-id="2"].active').count(),1)
    await map.locator('#dismiss').click()
    await dot.click()
    await map.locator('[data-id="1"].active').waitFor()
    await shot(map,'left-click')
    assert.equal(await map.locator('#nodeMenu').isVisible(),false)
    const reply=await map.evaluate(()=>chrome.runtime.sendMessage({op:'close',id:1,tab:-1}))
    assert.equal(reply.data.stale,true)
    assert.equal(page.isClosed(),false)
    assert.equal(child.isClosed(),false)
    assert.deepEqual(errors,[])
    console.log('PASS map left-click jump, right-click menu, stale close rejection')
    // Serve the same fixture as an ordinary website without using the network.
    // The saved right-side preference must only apply to local files.
    await ctx.route('https://tabgrove.test/**',route=>route.fulfill({
      path:path.resolve(__dirname,'reflow.html'),contentType:'text/html'
    }))
    const web=await ctx.newPage()
    await web.goto('https://tabgrove.test/')
    await web.bringToFront()
    await map.locator('#track:enabled').waitFor()
    await map.waitForFunction(()=>document.querySelector('#native').getAttribute('aria-pressed')==='true')
    const before=await web.evaluate(()=>innerWidth)
    await map.locator('#sidebar').click()
    await web.waitForFunction(width=>innerWidth<width,before)
    const verifyNative=async()=>{
      assert.equal(await web.evaluate(()=>document.adoptedStyleSheets.length),0)
      assert.equal(await web.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--tabgrove-size')),'')
      assert(await web.evaluate(()=>document.querySelector('header').getBoundingClientRect().right===innerWidth))
      assert.equal(await w.evaluate(async()=>(await chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']})).length),1)
    }
    await verifyNative()
    await web.goto('https://tabgrove.test/next')
    await verifyNative()
    // Switch directly from the real native sidebar. No second Apply step.
    await map.evaluate(()=>{
      const sidebar=chrome.extension.getViews().find(v=>!v.location.search)
      sidebar.document.getElementById('appearance').click()
      sidebar.document.getElementById('left').click()
    })
    await web.waitForFunction(width=>innerWidth===width,before)
    const checkEdge=async(side,size)=>{
      await web.waitForFunction(([side,size])=>{
        const css=getComputedStyle(document.documentElement)
        const box=document.querySelector('header').getBoundingClientRect()
        return css.getPropertyValue('margin-'+side)===size+'px' &&
          box.left===(side==='left'?size:0) && box.right===innerWidth-(side==='right'?size:0)
      },[side,size])
    }
    await checkEdge('left',56)
    await web.mouse.move(53,310)
    await web.mouse.down()
    await web.mouse.move(29,310,{steps:6})
    await web.mouse.up()
    await checkEdge('left',48)
    await shot(web,'web-left')
    await map.bringToFront()
    await map.locator('#appearance').click()
    await shot(map,'placement')
    await map.locator('#right').click()
    await checkEdge('right',48)
    await web.goto('https://tabgrove.test/another')
    await checkEdge('right',48)
    await shot(web,'web-right')
    await map.bringToFront()
    await map.locator('#appearance').click()
    await map.locator('#native').click()
    await web.waitForFunction(width=>innerWidth<width && !document.adoptedStyleSheets.length,before)
    await verifyNative()
    await w.evaluate(windowId=>chrome.sidePanel.close({windowId}),win)
    await web.waitForFunction(width=>innerWidth===width,before)
    assert.deepEqual(errors,[])
    console.log('PASS native website panel, real viewport resize, navigation and width restoration')
    console.log('PASS native to narrow left, 48 px minimum, switch to right, navigation and return to native')
  }finally{await ctx.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1})
