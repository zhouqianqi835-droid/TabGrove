import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { observeOpenings } from '../extension/tree/openings.mjs'

const event = () => {
  const listeners = []
  return {
    addListener(fn) {
      listeners.push(fn)
    },
    emit(...args) {
      return listeners.map((fn) => fn(...args))
    }
  }
}
const area = (values = {}) => ({
  async get(keys) {
    const names = Array.isArray(keys) ? keys : [keys]
    return Object.fromEntries(names.map((name) => [name, values[name]]))
  },
  async set(delta) {
    Object.assign(values, delta)
  },
  async remove(name) {
    for (const key of [name].flat()) delete values[key]
  }
})
const idle = async () => {}

for (const firefox of [false, true]) {
  test((firefox ? 'Firefox' : 'Chromium') + ' separates browser New Tab from actual link targets', () => {
    const tabs = { onCreated: event(), onUpdated: event(), onRemoved: event() }
    const webNavigation = { onCreatedNavigationTarget: event() }
    const opened = []
    observeOpenings({ tabs, webNavigation }, firefox, (id, source) => opened.push([id, source]))
    const fresh = firefox ? { url: 'about:newtab' } : { url: '', pendingUrl: 'chrome://newtab/' }
    tabs.onCreated.emit({ id: 2, openerTabId: 1, ...fresh })
    tabs.onUpdated.emit(2, { url: 'https://example.org/search', openerTabId: 1 })
    tabs.onCreated.emit({ id: 3, url: 'about:blank', openerTabId: 1 })
    tabs.onUpdated.emit(3, { status: 'complete' })
    tabs.onUpdated.emit(3, { url: 'https://example.org/search' })
    tabs.onCreated.emit({ id: 4, url: 'https://example.org/existing' })
    tabs.onUpdated.emit(4, { status: 'complete' })
    tabs.onUpdated.emit(4, { openerTabId: 1 })
    assert.deepEqual(opened, [])

    tabs.onCreated.emit({ id: 5, url: '', pendingUrl: 'https://example.org/link', openerTabId: 1 })
    webNavigation.onCreatedNavigationTarget.emit({
      tabId: 6,
      sourceTabId: 5,
      url: 'https://example.org/child'
    })
    assert.deepEqual(opened, [
      [5, 1],
      [6, 5]
    ])
    if (firefox) {
      tabs.onCreated.emit({ id: 7, url: 'about:blank' })
      tabs.onUpdated.emit(7, { openerTabId: 6 })
      tabs.onUpdated.emit(7, { url: 'file:///demo.html' })
      assert.deepEqual(opened.at(-1), [7, 6])
    }
  })
}

test('Firefox background works without Chromium APIs and keeps the browsing window selected', async (t) => {
  const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)))
  const prefix = 'moz-extension://test/'
  const pages = [
    { id: 1, windowId: 2, active: true, url: 'https://example.org/' },
    { id: 2, windowId: 5, active: true, url: 'file:///demo.html' }
  ]
  const windows = [
    { id: 2, type: 'normal' },
    { id: 5, type: 'normal', focused: true }
  ]
  let shortcutEditor = false,
    nativeToggles = 0
  const browser = {
    runtime: { getURL: (path) => prefix + path, id: 'test', onMessage: event(), sendMessage: idle },
    commands: {
      onCommand: event(),
      getAll: async () => Object.keys(manifest.commands),
      openShortcutSettings: async () => {
        shortcutEditor = true
      }
    },
    sidebarAction: {
      toggle: async () => {
        nativeToggles++
      }
    },
    storage: { session: area(), local: area({ sidebarSide: 'native' }), onChanged: event() },
    windows: { getAll: async () => windows, onFocusChanged: event(), onRemoved: event(), WINDOW_ID_NONE: -1 },
    tabs: {
      query: async () => pages,
      get: async (id) => pages.find((p) => p.id === id),
      sendMessage: idle,
      onRemoved: event(),
      onCreated: event(),
      onUpdated: event(),
      onActivated: event(),
      onAttached: event(),
      onDetached: event(),
      onReplaced: event()
    },
    webNavigation: { onCreatedNavigationTarget: event() },
    action: { onClicked: event(), setBadgeText: idle, setBadgeBackgroundColor: idle, setTitle: idle },
    extension: { isAllowedFileSchemeAccess: async () => true },
    scripting: { executeScript: idle }
  }
  globalThis.browser = browser
  t.after(() => {
    delete globalThis.browser
  })
  await import('../extension/worker.js')
  function send(op, fields = {}) {
    return new Promise((resolve, reject) => {
      const sender = { id: 'test', url: prefix + 'panel.html?map' }
      browser.runtime.onMessage.emit({ op, ...fields }, sender, (reply) => {
        if (reply.error) reject(Error(reply.error))
        else resolve(reply.data)
      })
    })
  }
  assert.equal((await send('state')).browser, 5)
  windows[1].focused = false
  windows.push({ id: 6, type: 'popup', focused: true })
  const state = await send('state')
  assert.equal(state.browser, 5)
  assert.equal(state.current, 2)
  await send('track', { tab: 2, win: 5 })
  pages.push({ id: 3, windowId: 5, url: 'file:///child.html' })
  browser.tabs.onCreated.emit(pages[2])
  browser.tabs.onUpdated.emit(3, { openerTabId: 2 })
  browser.webNavigation.onCreatedNavigationTarget.emit({ tabId: 3, sourceTabId: 2, url: pages[2].url })
  const tracked = await send('state')
  assert.deepEqual(
    tracked.nodes.map((n) => n.parent),
    [null, 1]
  )
  assert.equal(tracked.nodes[0].focused, true)
  assert.deepEqual(await send('close', { tab: 3, id: 1 }), { stale: true })
  assert.deepEqual(await send('jump', { tab: 2, id: 90 }), { stale: true })
  assert.deepEqual((await send('state')).nodes, tracked.nodes)
  browser.commands.onCommand.emit('sidebar', pages[1])
  assert.equal(nativeToggles, 1)
  browser.storage.onChanged.emit({ sidebarSide: { newValue: 'left' } }, 'local')
  browser.commands.onCommand.emit('sidebar', pages[0])
  assert.equal(nativeToggles, 2, 'website uses the Firefox sidebar even with Left saved for files')
  await assert.rejects(send('rail', { win: 2, side: 'left', file: true }), /page changed/)
  await send('shortcuts')
  assert.equal(shortcutEditor, true)
  const setRule = (tab, win, scope, value) =>
    send('sidebarPreference', { tab, win, scope, value, name: 'auto' })
  await setRule(2, 5, 'global', true)
  await setRule(1, 2, 'page', false)
  assert.equal((await send('state', { win: 2 })).sidebarPrefs.values.auto, false)
  assert.equal((await send('state', { win: 5 })).sidebarPrefs.values.auto, true)
  assert.deepEqual(await setRule(2, 2, 'page', false), { stale: true })
  await setRule(2, 5, 'children', false)
  pages.push({ id: 4, windowId: 5, url: 'file:///other.html', openerTabId: 2 })
  browser.tabs.onCreated.emit(pages.at(-1))
  pages[1].active = false
  pages.at(-1).active = true
  assert.equal((await send('state', { win: 5 })).sidebarPrefs.values.auto, false)
  await setRule(4, 5, 'page', true)
  browser.tabs.onRemoved.emit(4)
  pages.pop()
  pages[1].active = true
  assert.equal((await send('state', { win: 5 })).sidebarPrefs.values.auto, true)
  const branch = await send('forgetTree', { tab: 2, id: 1 })
  assert.equal(branch.confirm, 2)
  await send('forgetTree', { tab: 2, id: 1, confirmed: branch.members })
  assert.deepEqual((await send('state')).nodes, [])
  assert.equal(pages.length, 3)

  // A browser-created tab can have an opener even when the user hasn't
  // followed a link. Its later search must start an independent tree.
  await send('track', { tab: 2, win: 5 })
  const discord = (await send('state')).nodes[0]
  const search = { id: 12, windowId: 5, active: true, url: 'about:blank', openerTabId: 2 }
  pages[1].active = false
  pages.push(search)
  browser.tabs.onCreated.emit(search)
  for (const url of ['about:newtab', 'https://example.org/search?q=unrelated']) {
    search.url = url
    browser.tabs.onUpdated.emit(search.id, { url }, search)
  }
  browser.tabs.onUpdated.emit(search.id, { openerTabId: 2 }, search)
  const beforeTrack = await send('state', { win: 5 })
  assert.equal(beforeTrack.nodes.length, 1)
  assert.equal(beforeTrack.sidebarPrefs.values.auto, true, 'independent search did not inherit child rules')
  await send('track', { tab: search.id, win: 5 })
  const roots = (await send('state')).nodes
  assert.deepEqual(
    roots.map((n) => n.parent),
    [null, null]
  )
  browser.webNavigation.onCreatedNavigationTarget.emit({
    tabId: 13,
    sourceTabId: search.id,
    url: 'https://example.org/result'
  })
  const discordBranch = await send('forgetTree', { tab: discord.tab, id: discord.id })
  assert.equal(discordBranch.confirm, 1)
  await send('forgetTree', { tab: discord.tab, id: discord.id, confirmed: discordBranch.members })
  assert.deepEqual(
    (await send('state')).nodes.map((n) => [n.tab, n.parent]),
    [
      [12, null],
      [13, roots[1].id]
    ]
  )
})
