import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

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
})
