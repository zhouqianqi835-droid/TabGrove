// An opener is a hint about the initial navigation. A browser New Tab can
// also have an opener, but a search typed into it must remain independent.
export const web = (url) => /^(file|https?):/.test(url || '')

export function observeOpenings({ tabs, webNavigation }, firefox, opened) {
  // Firefox can report the opener and the destination in either order.
  // Only hold incomplete creation events until their initial load settles.
  const pending = new Map()
  function consider(id, source, url, complete) {
    pending.delete(id)
    if (web(url) && Number.isInteger(source)) return opened(id, source)
    if (complete || !firefox) return
    if (!url || url === 'about:blank' || web(url)) pending.set(id, { source, url })
  }
  tabs.onCreated.addListener((tab) => {
    if (tab.incognito) return
    consider(tab.id, tab.openerTabId, tab.pendingUrl || tab.url, false)
  })
  if (firefox) {
    tabs.onUpdated.addListener((id, info) => {
      const first = pending.get(id)
      if (!first) return
      consider(id, info.openerTabId ?? first.source, info.url ?? first.url, info.status === 'complete')
    })
    tabs.onRemoved.addListener((id) => pending.delete(id))
  }
  // A real link may have no opener at all (for example, rel=noopener).
  webNavigation.onCreatedNavigationTarget.addListener(({ tabId, sourceTabId, url }) => {
    pending.delete(tabId)
    if (web(url)) opened(tabId, sourceTabId)
  })
}
