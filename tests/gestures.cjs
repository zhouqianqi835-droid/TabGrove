// Chrome for Testing, disposable user data, local fixture, TabGrove only.
const { chromium } = require('playwright')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const extension = path.resolve(__dirname, '../extension')
const sample = pathToFileURL(path.resolve(__dirname, 'reflow.html')).href
const base = 'chrome-extension://alhifcogkpodmmcdebjbmaeblnjkmgbd/panel.html'

async function test() {
  const ctx = await chromium.launchPersistentContext('', {
    executablePath: chromium.executablePath(),
    headless: true,
    viewport: null,
    args: [
      '--window-size=1440,920',
      '--headless=new',
      '--disable-extensions-except=' + extension,
      '--load-extension=' + extension,
      '--no-first-run',
      '--disable-background-networking'
    ],
    ignoreDefaultArgs: ['--disable-extensions']
  })
  ctx.setDefaultTimeout(7000)
  try {
    const shot = (p, name) =>
      process.env.SHOTS
        ? p.screenshot({ path: path.join(process.env.SHOTS, name + '.png') })
        : Promise.resolve()
    const errors = []
    ctx.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    ctx.on('weberror', (e) => errors.push(e.error().message))
    const page = await ctx.newPage()
    await page.goto(sample)
    const w = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
    const opening = ctx.waitForEvent('page')
    await w.evaluate(
      (url) => chrome.windows.create({ type: 'popup', url, width: 1040, height: 700 }),
      base + '?map'
    )
    const map = await opening
    await map.waitForLoadState()
    await page.bringToFront()
    await map.locator('#track:enabled').click()
    await map.locator('.row').waitFor()
    const childOpened = ctx.waitForEvent('page')
    await page.locator('a').click({ button: 'middle' })
    const child = await childOpened
    await child.waitForLoadState()
    await page.bringToFront()
    await map.locator('[data-id="2"]').waitFor()

    const newTab = ctx.waitForEvent('page')
    const freshURL = await w.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, windowType: 'normal' })
      const created = await chrome.tabs.create({ windowId: tab.windowId, active: true })
      return created.pendingUrl || created.url
    })
    const other = await newTab
    assert.equal(freshURL, 'chrome://newtab/')
    await other.goto(sample + '?search=unrelated')
    await other.evaluate(
      () =>
        (document.title =
          'Search results for a new topic in a separate tree, independent of the original research session')
    )
    await other.bringToFront()
    await map.locator('#track:enabled').click()
    await map.locator('[data-id="3"]').waitFor()
    assert.deepEqual(
      await w.evaluate(async () =>
        (await chrome.storage.session.get('tree')).tree.nodes.map((n) => n.parent)
      ),
      [null, 1, null]
    )
    assert.equal(await map.locator('#stats').textContent(), '3 tabs · 2 trees · 1 window')
    assert.match(await map.locator('[data-id="2"] .tagline').textContent(), /Tree 1 · Window 1/)
    assert.match(await map.locator('[data-id="3"] .tagline').textContent(), /Tree 2 · Window 1/)
    await map.locator('#fit').click()
    await shot(map, 'independent')
    console.log('PASS browser New Tab → search → Track starts a new tree, middle-click stays in the first')
    const center = async (selector) => {
      const { x, y, width, height } = await map.locator(selector).boundingBox()
      return [x + width / 2, y + height / 2]
    }
    const drag = async (p, a, b) => {
      await p.mouse.move(...a)
      await p.mouse.down()
      await p.mouse.move(...b, { steps: 10 })
      await p.mouse.up()
    }
    const root = '[data-id="1"] .treeGrip',
      target = '[data-id="3"] .jump',
      branch = '[data-id="2"] .jump'
    const [x, y] = await center(root)
    await drag(map, [x, y], [x + 36, y - 28])
    await map.locator('#resetLayout').waitFor()
    assert(Math.abs((await center(root))[0] - x - 36) < 2)
    await shot(map, 'moved')
    await map.locator('#resetLayout').click()
    await map.locator('#resetLayout').waitFor({ state: 'hidden' })
    await drag(map, await center(branch), await center(target))
    await map.locator('[data-tree="3"] [data-id="2"]').waitFor()
    assert.equal(await map.locator('.active[data-id="3"]').count(), 1)
    const vp = await map.locator('#viewport').boundingBox()
    await drag(map, await center(branch), [vp.x + vp.width / 2, vp.y - 14])
    await map.locator('[data-tree="2"] [data-id="2"]').waitFor()
    console.log('PASS independent root dragging, attaching and detaching on the map')
    await map.locator('#autoSidebar').click({ button: 'right' })
    await map.locator('[data-scope="children"] [data-value="true"]').click()
    await map.locator('[data-scope="children"] [aria-pressed="true"][data-value="true"]').waitFor()
    await shot(map, 'rules')
    await map.locator('#ruleDone').click()
    await map.locator('#appearance').click()
    await map.locator('#left').click()
    const width = () =>
      other.evaluate(() => parseFloat(getComputedStyle(document.documentElement).marginLeft))
    const waitWidth = async (goal) =>
      other.waitForFunction(
        (goal) => Math.round(parseFloat(getComputedStyle(document.documentElement).marginLeft)) === goal,
        goal
      )
    const coords = (selector) =>
      w.evaluate(async (selector) => {
        const [tab] = await chrome.tabs.query({ active: true, windowType: 'normal' })
        const [result] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          args: [selector],
          func: (selector) => {
            const host = [...document.documentElement.children].find((el) => el.style.zIndex === '2147483646')
            const shadow = chrome.dom.openOrClosedShadowRoot(host)
            const target = shadow.querySelector(selector)
            if (!target) return null
            const box = target.getBoundingClientRect()
            return [box.x + box.width / 2, box.y + box.height / 2]
          }
        })
        return result.result
      }, selector)
    const waitForElement = async (selector) => {
      for (let i = 0; i < 60; i++) {
        const point = await coords(selector)
        if (point) return point
        await other.waitForTimeout(70)
      }
      throw Error('Missing embedded element ' + selector)
    }
    const click = async (selector) => other.mouse.click(...(await waitForElement(selector)))
    await waitWidth(282)
    await click('#autoSidebar:enabled')
    await waitWidth(520)
    await click('#lockSidebar')
    await waitForElement('#grip[aria-disabled=true]')
    await drag(other, [517, 360], [242, 360])
    await other.mouse.dblclick(517, 360)
    assert.equal(await width(), 520)
    await shot(other, 'locked')
    await click('#lockSidebar')
    await waitForElement('#grip[aria-disabled=false]')
    await click('#autoSidebar')
    await waitWidth(282)
    const grip = (id) => '[data-tree="' + id + '"] .treeGrip'
    const treeAt = async (id, expected) => {
      let point
      for (let i = 0; i < 40; i++) {
        point = await coords(grip(id))
        if (point && point.every((n, j) => Math.abs(n - expected[j]) < 1)) return
        await other.waitForTimeout(60)
      }
      assert.fail('Tree ' + id + ' expected at ' + expected + ', got ' + point)
    }
    const first = await waitForElement(grip(1))
    const last = await waitForElement(grip(2))
    const moved = [last[0] + 73, last[1] + 116]
    await drag(other, last, moved)
    await treeAt(2, moved)
    await treeAt(1, first)
    await shot(other, 'free')
    await other.mouse.move(160, 510)
    await other.mouse.wheel(95, 0)
    await treeAt(2, [last[0], moved[1]])
    await other.mouse.wheel(-95, 0)
    await treeAt(2, moved)
    const pan = async (dx, dy) => {
      await other.mouse.move(155, 500)
      await other.mouse.down({ button: 'middle' })
      await other.mouse.move(155 + dx, 500 + dy, { steps: 8 })
      await other.mouse.up({ button: 'middle' })
    }
    await pan(-90, 60)
    await treeAt(2, [moved[0] - 90, moved[1] + 60])
    await treeAt(1, [first[0] - 90, first[1] + 60])
    await click('#resetLayout')
    await treeAt(2, last)
    await treeAt(1, first)
    const above = [first[0] - 64, first[1] - 117]
    await drag(other, first, above)
    await treeAt(1, above)
    await treeAt(2, last)
    await other.mouse.move(160, 510)
    await other.mouse.wheel(-100, -150)
    await treeAt(1, first)
    await click('#resetLayout')
    await treeAt(2, last)
    await click('#less')
    await waitForElement('[data-density="nodes"] .node')
    const compact = await coords(grip(1))
    const second = [compact[0] + 96, compact[1]]
    await drag(other, await coords(grip(3)), second)
    await treeAt(3, second)
    await treeAt(1, compact)
    await shot(other, 'side-by-side')
    await click('#resetLayout')
    await click('#more')
    await treeAt(1, first)
    await click('#autoSidebar')
    await waitWidth(520)
    const active = await waitForElement(grip(3))
    const parked = [active[0] + 580, active[1] + 115]
    await drag(other, active, parked)
    await treeAt(3, parked)
    await other.waitForTimeout(200)
    await treeAt(3, parked)
    await click('#here')
    await treeAt(3, [active[0], parked[1]])
    await click('#resetLayout')
    await treeAt(3, active)
    await click('#autoSidebar')
    await waitWidth(282)
    await treeAt(1, first)
    console.log('PASS Auto, lock, free 2D tree placement, pan, reset and finding a parked tree')
    const next = ctx.waitForEvent('page')
    await other.locator('a').click({ button: 'middle' })
    const newChild = await next
    await newChild.waitForLoadState()
    await newChild.bringToFront()
    await map.locator('[data-id="4"].active').waitFor()
    await map.locator('#autoSidebar[aria-pressed=true]').waitFor()
    await newChild.waitForFunction(() => getComputedStyle(document.documentElement).marginLeft === '520px')
    await page.bringToFront()
    await map.locator('[data-id="1"].active').waitFor()
    await map.locator('#autoSidebar[aria-pressed=false]').waitFor()
    console.log('PASS inherited setting on a real middle-click child, independent root unaffected')
    // Synthetic siblings occupy the viewport without opening dozens of tabs.
    await w.evaluate(async () => {
      const { tree } = await chrome.storage.session.get('tree')
      const active = tree.nodes.find((n) => n.id === 1)
      const parent = tree.next++
      const siblings = Array.from({ length: 42 }, () => ({ id: tree.next++, tab: 50000 + tree.next, parent }))
      active.parent = parent
      tree.nodes = [{ id: parent, tab: 50000, parent: null }, ...siblings, ...tree.nodes]
      await chrome.storage.session.set({ tree })
    })
    await map.locator('#autoSidebar').click()
    const [, activeY] = await waitForElement('.panel[data-density="nodes"] .row.active[data-id="1"] .node')
    await shot(page, 'tall')
    assert(
      activeY > 100 && activeY < (await page.evaluate(() => innerHeight)),
      'active node must remain in view at y=' + activeY
    )
    await newChild.bringToFront()
    await waitForElement('.panel[data-density="titles"] .row.active[data-id="4"] .jump')
    await page.bringToFront()
    await waitForElement('.panel[data-density="nodes"] .row.active[data-id="1"] .node')
    await page.mouse.click(...(await waitForElement('#autoSidebar[aria-pressed=true]')))
    await waitForElement('.panel[data-density="titles"] .row.active[data-id="1"] .jump')
    assert.deepEqual(errors, [])
    console.log(
      'PASS tall focused tree clamps detail, small tree restores titles, disabling Auto restores preference'
    )
  } finally {
    await ctx.close()
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
