import { start } from '../panel.js'
import { pageSpace } from './page-space.mjs'

const api = globalThis.browser ?? globalThis.chrome
const MIN = 48,
  MAX = 520
const clamp = (width) => Math.max(MIN, Math.min(MAX, Math.round(width)))
export async function mount(win, side, html, css) {
  if (!['file:', 'http:', 'https:'].includes(location.protocol))
    throw Error('Use the native sidebar on this page.')
  globalThis.__tabGroveRail?.()
  const host = document.createElement('div')
  const root = host.attachShadow({ mode: 'closed' })
  const panel = document.createElement('section')
  panel.className = 'panel'
  // The worker sends only the body of the packaged panel.html.
  const template = new DOMParser().parseFromString(html, 'text/html')
  panel.append(...template.body.childNodes)
  const theme = new CSSStyleSheet()
  theme.replaceSync(css.replaceAll(':root', '.panel').replace(/\bbody\b/g, '.panel'))
  root.adoptedStyleSheets = [theme]
  const grip = document.createElement('div')
  grip.id = 'grip'
  grip.setAttribute('role', 'separator')
  grip.setAttribute('aria-orientation', 'vertical')
  grip.setAttribute('aria-label', 'Resize TabGrove sidebar')
  grip.tabIndex = 0
  grip.title = 'Drag to resize · Double-click for compact view'
  root.append(panel, grip)
  const local = location.protocol === 'file:'
  const widthKey = local ? 'railWidth' : 'webRailWidth'
  const defaultWidth = local ? 282 : 56
  const prefs = await api.storage.local.get(widthKey)
  const space = pageSpace()
  let width = clamp(prefs[widthKey] || defaultWidth),
    manualWidth = width,
    autoSizing = false,
    stop,
    held = false,
    locked = true
  grip.setAttribute('aria-valuemin', MIN)
  grip.setAttribute('aria-valuemax', MAX)
  function resize() {
    const size = clamp(Math.min(width, innerWidth * 0.68))
    host.style.cssText =
      'all:initial!important;position:fixed!important;top:0!important;bottom:0!important;' +
      side +
      ':0!important;width:' +
      size +
      'px!important;z-index:2147483646!important;display:block!important;direction:ltr!important;'
    panel.dataset.side = grip.dataset.side = side
    grip.setAttribute('aria-valuenow', size)
    space.reserve(side, size, held)
  }
  function lock(value) {
    locked = value
    grip.setAttribute('aria-disabled', locked)
    grip.title = locked
      ? 'Width locked · Click Lock to resize'
      : 'Drag to resize · Double-click for compact view'
    grip.tabIndex = locked ? -1 : 0
    if (locked) held = false
  }
  lock(true)
  function fit(value) {
    if (held || locked) return
    autoSizing = true
    width = clamp(value)
    resize()
  }
  function restore() {
    if (held || locked || !autoSizing) return
    autoSizing = false
    width = manualWidth
    resize()
  }
  function save() {
    manualWidth = width
    autoSizing = false
    api.storage.local.set({ [widthKey]: width })
  }
  grip.onpointerdown = (e) => {
    if (locked || !e.isTrusted || e.button !== 0) return
    held = true
    grip.setPointerCapture(e.pointerId)
    e.preventDefault()
  }
  grip.onpointermove = (e) => {
    if (!held) return
    width = clamp(side === 'left' ? e.clientX : document.documentElement.clientWidth - e.clientX)
    resize()
  }
  grip.onlostpointercapture = () => {
    if (!held) return
    held = false
    resize()
    save()
  }
  grip.ondblclick = () => {
    if (locked) return
    width = width < 170 ? 282 : MIN
    resize()
    save()
  }
  grip.onkeydown = (e) => {
    if (locked) return
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    width = clamp(width + ((e.key === 'ArrowLeft') === (side === 'left') ? -16 : 16))
    resize()
    save()
  }
  const changed = (c, area) => {
    if (area === 'local' && c[widthKey] && !held) {
      manualWidth = clamp(c[widthKey].newValue || defaultWidth)
      if (autoSizing || locked) return
      width = manualWidth
      resize()
    }
  }
  function receive(m, sender, reply) {
    if (sender.id !== api.runtime.id) return
    if (m.op === 'dismissRail') close()
    if (m.op === 'place') {
      if (win !== m.win || !host.isConnected) {
        close()
        return
      }
      side = m.side
      resize()
      reply(true)
    }
  }
  function close() {
    stop?.()
    host.remove()
    space.release()
    window.removeEventListener('resize', resize)
    window.removeEventListener('pagehide', close)
    api.runtime.onMessage.removeListener(receive)
    api.storage.onChanged.removeListener(changed)
    delete globalThis.__tabGroveRail
  }
  globalThis.__tabGroveRail = close
  try {
    resize()
    document.documentElement.append(host)
    // Do not let site shortcuts or page scripts activate extension controls.
    for (const type of ['click', 'keydown', 'contextmenu', 'input', 'change']) {
      root.addEventListener(
        type,
        (e) => {
          if (!e.isTrusted) e.stopImmediatePropagation()
        },
        true
      )
      root.addEventListener(type, (e) => e.stopPropagation())
    }
    window.addEventListener('resize', resize)
    window.addEventListener('pagehide', close)
    api.runtime.onMessage.addListener(receive)
    api.storage.onChanged.addListener(changed)
    stop = await start(root, win, { lock, fit, restore })
  } catch (e) {
    close()
    throw e
  }
}
