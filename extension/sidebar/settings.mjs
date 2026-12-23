// Website and local-file placements are stored independently.
export function createSidebarSettings({ api, $, getState, send, notice, prefs, isMap, embedded, firefox }) {
  const settings = $('settings')
  $('hideRail').hidden = !embedded
  $('hideRail').onclick = () => send('undock').catch((e) => notice(e.message))
  const sides = { sidebarSide: 'native', webSide: 'native' }
  $('nativeInfo').textContent = firefox
    ? 'Native uses Firefox’s sidebar. Open it from the Firefox sidebar menu or with the sidebar shortcut.'
    : 'Native uses the browser’s width and position. Choose it if a site’s layout looks wrong.'
  const sideKey = () => (getState()?.file ? 'sidebarSide' : 'webSide')
  const canEmbed = () => getState()?.eligible && (!getState().file || getState().fileAccess)
  const effectiveSide = () => (canEmbed() ? sides[sideKey()] : 'native')
  function showPositions() {
    const state = getState()
    const placement = effectiveSide()
    $('positionTitle').textContent = state?.file ? 'Sidebar for local files' : 'Sidebar for websites'
    $('positionInfo').textContent = canEmbed()
      ? 'Choose Left or Right to open a resizable sidebar. Drag the inner edge to 48 px or double-click it to switch widths.'
      : state?.file
        ? 'Enable file URL access in the extension’s details to use Left or Right.'
        : 'Switch to a website or local HTML file to use Left or Right.'
    for (const id of ['left', 'right', 'native']) {
      $(id).setAttribute('aria-pressed', placement === id)
      $(id).disabled = id !== 'native' && !canEmbed()
    }
    if (firefox && isMap) $('sidebar').textContent = placement === 'native' ? 'Sidebar options' : 'Sidebar'
  }
  for (const k of Object.keys(sides)) sides[k] = prefs[k] || 'native'
  showPositions()
  for (const id of ['left', 'right', 'native']) $(id).onclick = () => openSidebar(id)
  $('sidebar').onclick = () => openSidebar(effectiveSide())
  async function openSidebar(placement) {
    const state = getState()
    if (firefox && isMap && placement === 'native' && !settings.open) return settings.showModal()
    settings.close()
    if (!state?.browser) return notice('Select a browser window first.')
    try {
      if (placement !== 'native') {
        const opening = send('rail', { win: state.browser, side: placement, file: !!state.file })
        if (firefox && !isMap && !embedded) api.sidebarAction.close().catch(() => {})
        return await opening
      }
      if (canEmbed()) api.storage.local.set({ [sideKey()]: 'native' }).catch((e) => notice(e.message))
      if (firefox) {
        if (embedded) return await send('undock')
        if (!isMap) await api.sidebarAction.open()
        await send('undock', { win: state.browser })
        await api.windows.update(state.browser, { focused: true })
        return
      }
      if (embedded) return await send('native')
      await api.sidePanel.open({ windowId: state.browser })
      await api.windows.update(state.browser, { focused: true })
      await send('undock', { win: state.browser })
    } catch (e) {
      notice(e.message)
    }
  }

  return {
    refresh: showPositions,
    update(changes) {
      for (const k of Object.keys(sides))
        if (changes[k]) {
          sides[k] = changes[k].newValue || 'native'
          showPositions()
        }
    }
  }
}
