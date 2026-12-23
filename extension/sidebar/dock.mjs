const api = globalThis.browser ?? globalThis.chrome
// A local-file preference must never enable injection on websites.
const { tabs, storage, runtime, windows, scripting } = api
const key = (id) => 'rail-' + id
const ignore = () => {}
const supported = (tab) => tab && !tab.incognito && /^(file|https?):/.test(tab.url || '')
const fileTab = (tab) => tab.url.startsWith('file:')
export async function hasRail(win) {
  return (await storage.session.get(key(win)))[key(win)]
}
export const removed = (win) => storage.session.remove(key(win))
// Query active tabs after bursts of events. A suspended worker loses in-memory tab IDs.
let pending
export function notifyRails() {
  if (pending) return
  pending = setTimeout(async () => {
    pending = null
    const active = await tabs.query({ active: true, windowType: 'normal' })
    const sides = await storage.session.get(active.map((t) => key(t.windowId)))
    for (const t of active)
      if (sides[key(t.windowId)]) tabs.sendMessage(t.id, { op: 'changed' }, { frameId: 0 }).catch(ignore)
  }, 35)
}
async function unmount(id) {
  await tabs.sendMessage(id, { op: 'dismissRail' }, { frameId: 0 }).catch(ignore)
}
export async function hideRail(win) {
  if (!(await hasRail(win))) return
  await removed(win)
  const list = await tabs.query({ windowId: win })
  await Promise.all(list.map((t) => unmount(t.id)))
}
// Read the extension's own styles in panel.html order. A shadow root cannot
// inherit styles from the host document, and the worker has no DOMParser.
async function loadPanel() {
  const read = async (path) => {
    const response = await fetch(runtime.getURL(path))
    if (!response.ok) throw Error('Could not load ' + path)
    return response.text()
  }
  const html = await read('panel.html')
  const paths = Array.from(html.matchAll(/<link\b[^>]*\bhref=["']([^"']+\.css)["']/gi), (match) => match[1])
  const styles = await Promise.all(paths.map(read))
  return { body: html.split('<body>')[1].split('</body>')[0], css: styles.join('\n') }
}

let assets
async function install(tab, { side, file }) {
  if (!supported(tab) || fileTab(tab) !== file) throw Error('The page changed. Open the sidebar again.')
  const previous = await tabs
    .sendMessage(tab.id, { op: 'place', side, win: tab.windowId }, { frameId: 0 })
    .catch(ignore)
  if (!previous) {
    assets ??= loadPanel().catch((error) => {
      assets = undefined
      throw error
    })
    const { body, css } = await assets
    const results = await scripting.executeScript({
      target: { tabId: tab.id },
      args: [tab.windowId, side, body, css, file],
      func: async (win, side, html, css, file) => {
        try {
          if ((location.protocol === 'file:') !== file) return 'The page changed. Open the sidebar again.'
          const { mount } = await import(chrome.runtime.getURL('sidebar/rail.mjs'))
          await mount(win, side, html, css)
          return 'ok'
        } catch (e) {
          return e.message
        }
      }
    })
    if (results[0]?.result !== 'ok') throw Error(results[0]?.result || 'Tab changed. Reopen the sidebar.')
  }
}
export async function openRail(win, side, file = true) {
  if (!['left', 'right'].includes(side)) throw Error('Select a sidebar position.')
  const [tab] = await tabs.query({ windowId: win, active: true })
  const old = await hasRail(win)
  const config = { side, file }
  await storage.session.set({ [key(win)]: config })
  try {
    await install(tab, config)
    await storage.local.set({ [file ? 'sidebarSide' : 'webSide']: side })
  } catch (e) {
    if (old) await storage.session.set({ [key(win)]: old })
    else await removed(win)
    throw e
  }
  if (api.sidePanel?.close) await api.sidePanel.close({ windowId: win }).catch(ignore)
  await windows.update(win, { focused: true })
}
export async function syncRail(id, moved = false) {
  const tab = await tabs.get(id).catch(ignore)
  if (!supported(tab)) return
  const config = await hasRail(tab.windowId)
  if (config?.file !== fileTab(tab)) {
    if (moved) await unmount(id)
    return
  }
  if (tab.active && tab.status === 'complete') await install(tab, config).catch(ignore)
}
