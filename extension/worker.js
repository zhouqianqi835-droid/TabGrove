import { arrange } from './tree/arrange.mjs'
import { createPreferences } from './sidebar/preferences.mjs'
const api = globalThis.browser ?? globalThis.chrome
import { fresh, byTab, add, dropClosed, handoff, children } from './tree/model.mjs'
import { createNodeActions } from './tree/actions.mjs'
import { registerSidebar } from './sidebar/background.mjs'
import { openRail, hideRail, notifyRails, hasRail } from './sidebar/dock.mjs'

const { tabs, windows, runtime, action, storage } = api
const mapURL = runtime.getURL('panel.html?map')
const localUI = runtime.getURL('panel.html')
const firefox = runtime.getURL('').startsWith('moz-extension:')
const ignore = () => {}
const web = (url) => /^(file|https?):/.test(url || '')
const allowed = (tab) => tab && !tab.incognito && web(tab.url || tab.pendingUrl)
const count = (tree, node) => (node ? children(tree, node.id).length : 0)
const preferences = createPreferences(storage)
let queue = Promise.resolve()
function serial(fn, onError = console.error) {
  const job = queue.then(fn)
  queue = job.catch(onError)
  return job
}
const read = async () => (await storage.session.get('tree')).tree || fresh()
function refresh() {
  runtime.sendMessage({ op: 'changed' }).catch(ignore)
  notifyRails()
}
async function guard(tabId, on) {
  const spec = on ? { files: ['tree/guard.js'] } : { func: () => globalThis.__groveGuard?.() }
  await api.scripting.executeScript({ target: { tabId }, ...spec }).catch(ignore)
}
async function decorate(tabId, childCount) {
  const tracked = childCount !== undefined
  const msg =
    'Open TabGrove map' +
    (childCount
      ? ' · Closing leaves ' + childCount + ' direct child tab' + (childCount === 1 ? '' : 's') + ' orphaned'
      : '')
  await Promise.all([
    action.setBadgeText({ tabId, text: childCount ? String(childCount) : tracked ? '•' : '' }).catch(ignore),
    action.setBadgeBackgroundColor({ tabId, color: childCount ? '#ad571b' : '#097464' }).catch(ignore),
    action.setTitle({ tabId, title: msg }).catch(ignore),
    guard(tabId, childCount > 0)
  ])
}
async function change(edit) {
  const tree = await read()
  const counts = () => {
    const totals = new Map()
    for (const node of tree.nodes) totals.set(node.parent, (totals.get(node.parent) || 0) + 1)
    return new Map(tree.nodes.map((node) => [node.tab, totals.get(node.id) || 0]))
  }
  const before = counts()
  const result = await edit(tree)
  const after = counts()
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (id) => before.get(id) !== after.get(id)
  )
  if (changed.length || result?.save) {
    await storage.session.set({ tree })
    await Promise.all(changed.map((id) => decorate(id, after.get(id))))
    refresh()
  }
  return result
}
async function track(tab) {
  if (!allowed(tab)) throw Error('Select a web page or a local HTML file first.')
  await change((tree) => {
    add(tree, tab.id)
  })
}
function opened(tabId, source) {
  if (!Number.isInteger(source)) return
  serial(() =>
    change(async (tree) => {
      if (byTab(tree, source) && add(tree, tabId, source)) await preferences.inherit(source, tabId)
    })
  )
}
tabs.onCreated.addListener((tab) => {
  if (!tab.incognito && ![tab.url, tab.pendingUrl].includes(mapURL)) opened(tab.id, tab.openerTabId)
  refresh()
})
api.webNavigation.onCreatedNavigationTarget.addListener((e) => {
  if (web(e.url)) opened(e.tabId, e.sourceTabId)
})
// A large subtree close may generate hundreds of onRemoved events while
// tabs.remove is still pending. Drain them together on the next queue turn.
let removed
tabs.onRemoved.addListener((id) => {
  if (removed) {
    removed.add(id)
    return
  }
  removed = new Set([id])
  serial(async () => {
    const batch = removed
    removed = undefined
    await preferences.remove([...batch])
    await change((tree) => dropClosed(tree, batch))
    refresh()
  })
})
tabs.onReplaced?.addListener((id, old) =>
  serial(() =>
    change(async (tree) => {
      await preferences.replace(old, id)
      const node = byTab(tree, old)
      if (node) node.tab = id
    })
  )
)
tabs.onUpdated.addListener((id, info) => {
  if (firefox && Number.isInteger(info.openerTabId)) opened(id, info.openerTabId)
  if (info.status === 'complete' || info.url)
    serial(async () => {
      const tree = await read()
      if (count(tree, byTab(tree, id))) await guard(id, true)
    })
  if (info.title !== undefined || info.url || info.status === 'complete') refresh()
})
for (const e of [tabs.onActivated, tabs.onAttached, tabs.onDetached, windows.onFocusChanged])
  e.addListener(refresh)
action.onClicked.addListener(() => serial(openMap))

// Firefox ignores the windowTypes filter on getLastFocused when the map has focus.
async function browsingWindow() {
  if (!firefox) return (await windows.getLastFocused({ windowTypes: ['normal'] })).id
  const normal = (await windows.getAll({ windowTypes: ['normal'] })).filter(
    (w) => w.type === 'normal' && !w.incognito
  )
  const active = normal.find((w) => w.focused)
  const { lastBrowser } = await storage.session.get('lastBrowser')
  if (active) {
    if (lastBrowser !== active.id) await storage.session.set({ lastBrowser: active.id })
    return active.id
  }
  return normal.find((w) => w.id === lastBrowser)?.id ?? normal[0]?.id
}
if (firefox)
  windows.onFocusChanged.addListener((id) => {
    if (id !== windows.WINDOW_ID_NONE) browsingWindow().catch(ignore)
  })
async function openMap() {
  if (firefox) await browsingWindow()
  const existing = (await tabs.query({})).find((tab) => tab.url === mapURL || tab.pendingUrl === mapURL)
  if (existing) return jump(existing)
  await windows.create({ type: 'popup', url: mapURL, width: 1140, height: 780, focused: true })
}
async function jump(tab) {
  await tabs.update(tab.id, { active: true })
  const w = await windows.get(tab.windowId)
  if (w.state === 'minimized') await windows.update(w.id, { state: 'normal' })
  await windows.update(w.id, { focused: true })
}

const toggleSidebar = registerSidebar({ serial, firefox, openMap, browsingWindow, localUI, allowed })
const applyNodeAction = createNodeActions({ tabs, storage, read, change, refresh, jump, guard })

api.commands.onCommand.addListener((command, tab) => {
  if (command === 'sidebar' && tab) return toggleSidebar(tab)
  if (command === 'map') return serial(openMap)
  if (command === 'track')
    return serial(async () => {
      const current = tab || (await tabs.query({ active: true, lastFocusedWindow: true }))[0]
      if (allowed(current)) await track(current)
      else await openMap()
    })
})

// The user-installed companion is the only ID admitted by externally_connectable.
if (!firefox)
  runtime.onMessageExternal.addListener((message, sender, reply) => {
    if (
      !sender.id ||
      message?.op !== 'handoff' ||
      !Number.isInteger(message.live) ||
      !Number.isInteger(message.copy)
    )
      return
    serial(async () => {
      const [a, b] = await Promise.all([tabs.get(message.live), tabs.get(message.copy)])
      if (
        a.windowId !== b.windowId ||
        !a.url?.startsWith('file:') ||
        !(b.pendingUrl || b.url)?.startsWith('file:')
      )
        return
      await change(async (tree) => {
        const child = handoff(tree, message.live, message.copy, String(message.label || '').slice(0, 72))
        if (child) await preferences.replace(message.live, message.copy, true)
      })
    }).then(
      () => reply(true),
      () => reply(false)
    )
    return true
  })

async function snapshot(win) {
  const tree = await read(),
    list = await tabs.query({})
  const live = new Map(list.map((tab) => [tab.id, tab]))
  const focused = await browsingWindow().catch(() => undefined)
  const current = list.find((tab) => tab.windowId === (win ?? focused) && tab.active)
  const nodes = tree.nodes.map((node) => {
    const tab = live.get(node.tab)
    return {
      ...node,
      title: tab?.title || 'Opening…',
      url: tab?.url || '',
      windowId: tab?.windowId,
      active: !!tab?.active,
      focused: !!tab?.active && tab.windowId === focused
    }
  })
  return {
    nodes,
    sidebarPrefs: await preferences.snapshot(current?.id),
    current: current?.id,
    browser: current?.windowId,
    currentTitle: current?.title,
    eligible: !!allowed(current),
    file: current?.url?.startsWith('file:'),
    fileAccess: await api.extension.isAllowedFileSchemeAccess()
  }
}
async function handle(message) {
  if (message.op === 'state') return snapshot(message.win)
  if (message.op === 'arrange') return change((tree) => arrange(tree, message))
  if (message.op === 'sidebarPreference') {
    const current = await tabs.get(message.tab).catch(() => null)
    if (!current?.active || current.windowId !== message.win) return { stale: true }
    await preferences.set(message)
    refresh()
    return preferences.snapshot(message.tab)
  }
  if (message.op === 'rail') return openRail(message.win, message.side, message.file)
  if (message.op === 'undock') return hideRail(message.win)
  if (message.op === 'shortcuts') {
    if (firefox) return api.commands.openShortcutSettings()
    await tabs.create({ windowId: message.win, url: 'chrome://extensions/shortcuts' })
    return
  }
  if (message.op === 'commands') return api.commands.getAll()
  if (message.op === 'track') {
    const tab = await tabs.get(message.tab).catch(() => null)
    if (!tab?.active || tab.windowId !== message.win) return { stale: true }
    return track(tab)
  }
  if (message.op === 'map') return openMap()
  return applyNodeAction(message)
}
runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== runtime.id || !message?.op || message.op === 'changed') return
  const fromUI = sender.url?.startsWith(localUI)
  if (!fromUI && (sender.frameId !== 0 || !allowed(sender.tab))) return
  if (!fromUI && message.op === 'native' && !firefox) {
    api.sidePanel
      .open({ windowId: sender.tab.windowId })
      .then(() => serial(() => hideRail(sender.tab.windowId)))
      .then(
        () => reply({}),
        (error) => reply({ error: error.message })
      )
    return true
  }
  serial(async () => {
    if (!fromUI) {
      if ((await hasRail(sender.tab.windowId))?.file !== sender.tab.url.startsWith('file:'))
        throw Error('Sidebar is closed.')
      message.win = sender.tab.windowId
    }
    return handle(message)
  }, ignore).then(
    (data) => reply({ data }),
    (error) => reply({ error: error.message })
  )
  return true
})
