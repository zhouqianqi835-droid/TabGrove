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

    const other = await ctx.newPage()
    await other.goto(sample + '?another')
    await other.evaluate(
      () =>
        (document.title =
          'A very long tab title for testing the automatic sizing of a second tree in another research session')
    )
    await other.bringToFront()
    await map.locator('#track:enabled').click()
    await map.locator('[data-id="3"]').waitFor()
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
    await drag(other, await waitForElement(grip(3)), await waitForElement(grip(1)))
    await waitForElement('.outlineTree:first-child[data-tree="3"]')
    await shot(other, 'ordered')
    console.log('PASS auto width cap, width lock, unlock, manual width restoration and sidebar reorder')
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
    await map.locator('#autoSidebar').click()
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
