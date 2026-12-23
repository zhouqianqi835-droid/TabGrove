// Browser listeners and command dispatch live here. Keep page CSS out of the worker.
import { hideRail, hasRail, openRail, removed, syncRail } from './dock.mjs'
const api = globalThis.browser ?? globalThis.chrome
const { tabs, windows, storage } = api
const ignore = () => {}
export function registerSidebar({ serial, firefox, openMap, browsingWindow, localUI, allowed }) {
  tabs.onUpdated.addListener((id, info) => {
    if (info.status === 'complete') serial(() => syncRail(id))
  })
  windows.onRemoved.addListener((id) => serial(() => removed(id)))
  tabs.onActivated.addListener(({ tabId }) => serial(() => syncRail(tabId)))
  tabs.onAttached.addListener((tabId) => serial(() => syncRail(tabId, true)))
  api.sidePanel?.setPanelBehavior({ openPanelOnActionClick: false }).catch(ignore)
  const preferred = {}
  const preferencesReady = storage.local.get(['sidebarSide', 'webSide']).then((p) => {
    for (const k of ['sidebarSide', 'webSide']) preferred[k] = p[k] || 'native'
  })
  storage.onChanged.addListener((delta, area) => {
    if (area === 'local')
      for (const k of ['sidebarSide', 'webSide']) if (delta[k]) preferred[k] = delta[k].newValue || 'native'
  })
  // A native panel owns its window, independent of navigations and tab switches.
  const panels = new Set()
  api.sidePanel?.onOpened?.addListener(({ windowId }) => {
    panels.add(windowId)
    serial(() => hideRail(windowId))
  })
  api.sidePanel?.onClosed?.addListener(({ windowId }) => panels.delete(windowId))
  windows.onRemoved.addListener((id) => panels.delete(id))
  function toggleNative(host) {
    // Call the browser API during the command's user gesture, before storage I/O.
    if (firefox) return api.sidebarAction.toggle().then(() => serial(() => hideRail(host)))
    if (panels.has(host) && api.sidePanel.close && api.sidePanel.onClosed)
      return api.sidePanel.close({ windowId: host })
    return api.sidePanel.open({ windowId: host }).then(() => serial(() => hideRail(host)))
  }
  return function toggleSidebar(tab) {
    const fallback = () => serial(openMap)
    if (tab.url?.startsWith(localUI))
      return browsingWindow()
        .then((host) => (firefox ? windows.update(host, { focused: true }) : toggleNative(host)))
        .catch(fallback)
    const file = tab.url?.startsWith('file:')
    const key = file ? 'sidebarSide' : 'webSide'
    if (!allowed(tab) || preferred[key] === 'native' || panels.has(tab.windowId))
      return toggleNative(tab.windowId).catch(fallback)
    return preferencesReady
      .then(() => {
        const host = tab.windowId
        if (preferred[key] === 'native') return toggleNative(host)
        return serial(
          async () =>
            (await hasRail(host))?.file === file ? hideRail(host) : openRail(host, preferred[key], file),
          ignore
        )
      })
      .catch(fallback)
  }
}
