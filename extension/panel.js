import { bindBranchMoves } from './tree/move.mjs'
import { createSidebarControls } from './sidebar/controls.mjs'
// Shared entry point for the map, native sidebar and in-page sidebar.
import { colorsFor } from './appearance/colors.mjs'
import { createAppearance } from './appearance/settings.mjs'
import { createMap } from './map/view.mjs'
import { bindPan } from './shared/pan.mjs'
import { createShortcuts } from './shortcuts/settings.mjs'
import { createSidebarSettings } from './sidebar/settings.mjs'
import { createOutline } from './sidebar/view.mjs'
import { createActionHandler } from './tree/confirmation.mjs'
import { createNodeMenu } from './tree/menu.mjs'
import { revealNextActive } from './tree/model.mjs'
import { createRowRenderer } from './tree/row.mjs'

const api = globalThis.browser ?? globalThis.chrome

export async function start(root, win, rail) {
  const $ = (id) => root.getElementById(id)
  const embedded = root !== document
  const firefox = api.runtime.getURL('').startsWith('moz-extension:')
  const isMap = !embedded && location.search === '?map'
  const container = embedded ? root.querySelector('.panel') : document.body
  if (isMap) $('appearance').before($('sidebarTools'))
  container.classList.toggle('map', isMap)
  container.classList.toggle('embedded', embedded)
  const view = $('viewport'),
    surface = $('surface'),
    folded = new Set()
  let state,
    timer,
    noticeTimer,
    generation = 0,
    styles,
    lastFound
  const getState = () => state
  const prefs = await api.storage.local.get(['colors', 'sidebarSide', 'webSide', 'controls', 'density'])

  // Event handlers read the latest preferences and tree, even after a refresh.
  const getOptions = () => shortcuts.options
  const act = createActionHandler({ $, send, notice, getState, getOptions, refresh: later })
  const nodeMenu = createNodeMenu({
    $,
    act,
    send,
    notice,
    getOptions,
    getStyles: () => styles,
    arrange: isMap ? arrange : null,
    folded,
    toggle
  })
  const shortcuts = createShortcuts({
    api,
    $,
    root,
    getState,
    surface,
    selectedNode: nodeMenu.selectedNode,
    act,
    send,
    notice,
    initial: prefs.controls,
    firefox
  })
  const sidebar = createSidebarSettings({ api, $, getState, send, notice, prefs, isMap, embedded, firefox })
  const appearance = createAppearance({ api, $, container, initial: prefs.colors, render, notice })
  const behavior = createSidebarControls({ $, getState, send, notice, refresh: render, embedded, isMap })
  let fitAfterReset = false,
    refocus = false
  async function arrange(payload) {
    try {
      const result = await send('arrange', { view: isMap ? 'map' : 'sidebar', ...payload })
      if (result?.save && payload.action === 'reparent') {
        folded.delete(payload.target)
        notice(payload.target == null ? 'Branch detached as a new tree.' : 'Branch moved.')
      }
      if (payload.action === 'reset' && result?.save) renderer.resetView?.()
      fitAfterReset = payload.action === 'reset' && isMap && result?.save
      await refresh()
    } catch (error) {
      notice(error.message)
      render()
    }
  }
  $('resetLayout').title = isMap ? 'Restore automatic tree positions' : 'Reset sidebar positions and view'
  $('resetLayout').onclick = () => arrange({ action: 'reset' })
  const common = { $, view, surface, folded, render, findActive, arrange }
  const renderer = isMap
    ? createMap({ ...common, notice })
    : createOutline({ ...common, container, api, rail, initial: prefs.density })

  const cancelBranchMove = isMap ? bindBranchMoves({ $, view, getState, arrange }) : () => {}
  bindPan(view, () => shortcuts.options.enabled.pan, renderer.pan)
  $('track').onclick = () => act('track', { tab: state.current })
  $('map').onclick = () => act('map')
  $('expand').onclick = () => {
    folded.clear()
    render()
    renderer.fit?.()
  }

  function toggle(id) {
    if (folded.has(id)) folded.delete(id)
    else folded.add(id)
    render()
  }
  function findActive() {
    const node = revealNextActive(state?.nodes || [], folded, lastFound)
    if (node) lastFound = node.id
    return node
  }

  function notice(text) {
    $('notice').textContent = text
    $('notice').hidden = false
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => ($('notice').hidden = true), 4200)
  }
  async function send(op, payload = {}) {
    const response = await api.runtime.sendMessage({ op, win, ...payload })
    if (!response || response.error)
      throw Error(response?.error || 'Reload the extension and reopen the panel.')
    if (response.data?.stale) {
      later()
      throw Error('This tab changed or closed. Refreshing the tree.')
    }
    return response.data
  }
  function later() {
    clearTimeout(timer)
    timer = setTimeout(refresh, 60)
  }
  async function refresh() {
    const id = ++generation
    try {
      const next = await send('state', { win: isMap ? null : win })
      if (id !== generation) return
      // Ignore duplicate browser notifications. Keep the last snapshot separate
      // from local folding, cursor and zoom state.
      if (state && !refocus && !fitAfterReset && JSON.stringify(next) === JSON.stringify(state)) return
      if (refocus) renderer.refocus?.()
      refocus = false
      state = next
      render()
      if (fitAfterReset) {
        fitAfterReset = false
        renderer.fit()
      }
    } catch (e) {
      notice(e.message)
    }
  }
  function onMessage(m) {
    if (m.op === 'place' || (m.op === 'changed' && (!embedded || !document.hidden))) later()
  }

  function onPreferences(changes, area) {
    if (area !== 'local') return
    sidebar.update(changes)
    if (changes.colors) appearance.update(changes.colors.newValue)
    if (changes.density) renderer.setDensity?.(changes.density.newValue)
    if (changes.controls) shortcuts.update(changes.controls.newValue)
    if (changes.density || changes.controls) render()
  }

  function render() {
    if (!state) return
    const { nodes, current, eligible, file, fileAccess } = state
    sidebar.refresh()
    behavior.update()
    rail?.lock(state.sidebarPrefs.values.lock)
    renderer.prepare?.(state)
    $('resetLayout').hidden = isMap && !nodes.some((node) => node.mapOffset)
    styles = colorsFor(nodes, appearance.colors)
    const mode = renderer.mode,
      dots = mode === 'nodes'
    const tracked = nodes.some((node) => node.tab === current)
    if (isMap) {
      view.dataset.level = mode
      for (const b of $('levels').children) b.setAttribute('aria-pressed', b.dataset.level === mode)
      $('sidebar').disabled = !state.browser
      $('locate').disabled = !nodes.some((node) => node.active)
    }
    $('track').textContent = tracked
      ? '✓ Tracking this tab'
      : eligible
        ? '＋ Track this tab'
        : 'Select a web page or HTML file'
    $('track').title = state.currentTitle || ''
    $('track').disabled = tracked || !eligible
    $('hint').hidden = isMap || !file || fileAccess
    $('hint').textContent = firefox
      ? 'Allow file access in Firefox’s TabGrove permissions for in-page sidebars and close warnings.'
      : 'Enable Allow access to file URLs in TabGrove’s details for in-page sidebars and browser close warnings.'
    $('empty').hidden = !!nodes.length
    const roots = nodes.filter((node) => node.parent === null)
    const windows = [...new Set(nodes.map((node) => node.windowId))].sort((a, b) => a - b)
    const plural = (k, w) => k + ' ' + w + (k === 1 ? '' : 's')
    $('stats').textContent =
      plural(nodes.length, 'tab') +
      ' · ' +
      plural(roots.length, 'tree') +
      (isMap ? ' · ' + plural(windows.length, 'window') : '')
    const kids = new Map()
    for (const node of nodes) {
      if (!kids.has(node.parent)) kids.set(node.parent, [])
      kids.get(node.parent).push(node)
    }
    for (const id of folded) if (!kids.has(id)) folded.delete(id)
    $('expand').hidden = !folded.size
    nodeMenu.refresh(nodes, kids)
    const card = createRowRenderer({
      nodes,
      kids,
      styles,
      windows,
      folded,
      nodeActions: nodeMenu.open,
      dots,
      options: shortcuts.options,
      act,
      notice,
      isMap,
      toggle
    })
    const focused = root.activeElement?.closest('.row')?.dataset.id
    const focusedGrip =
      root.activeElement?.classList.contains('treeGrip') &&
      root.activeElement.closest('[data-tree]')?.dataset.tree
    cancelBranchMove()
    renderer.draw({ nodes, styles, card, mode, dots, tracked, focused, current })
    if (focusedGrip)
      surface.querySelector('[data-tree="' + focusedGrip + '"] .treeGrip')?.focus({ preventScroll: true })
  }

  function onVisible() {
    if (document.hidden) return
    refocus = true
    refresh()
  }
  if (embedded) document.addEventListener('visibilitychange', onVisible)
  api.runtime.onMessage.addListener(onMessage)
  api.storage.onChanged.addListener(onPreferences)
  refresh()
  return () => {
    clearTimeout(timer)
    clearTimeout(noticeTimer)
    cancelBranchMove()
    document.removeEventListener('visibilitychange', onVisible)
    renderer.dispose?.()
    api.runtime.onMessage.removeListener(onMessage)
    api.storage.onChanged.removeListener(onPreferences)
    shortcuts.dispose()
  }
}
