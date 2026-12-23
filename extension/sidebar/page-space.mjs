// Root margins reflow ordinary content, but fixed elements and vw lengths
// resolve against the viewport. Constrain those without reparenting the page
// or transforming the body (which would make fixed controls scroll away).
export function pageSpace() {
  const sheet = new CSSStyleSheet()
  const marker = 'data-tabgrove-' + crypto.getRandomValues(new Uint32Array(2)).join('-')
  const marked = new Set(),
    pending = new Set()
  const rules = new Map()
  let side, size, frame, measureAll, base, measuredViewport, wasDragging
  function unmark(node) {
    node.removeAttribute(marker)
    marked.delete(node)
  }
  function measure() {
    frame = null
    const body = document.body
    if (!body) return
    const nodes = new Set()
    if (measureAll) {
      marked.forEach(unmark)
      pending.clear()
      pending.add(body)
      measureAll = false
    }
    for (const node of pending) {
      if (!body.contains(node)) continue
      nodes.add(node)
      for (const child of node.querySelectorAll('*')) nodes.add(child)
    }
    pending.clear()
    for (const node of marked) if (!node.isConnected || nodes.has(node)) unmark(node)
    const viewport = document.documentElement.clientWidth
    const available = viewport - size
    const edge = side === 'left' ? 'marginLeft' : 'marginRight'
    const previous = rules.size
    const updates = []
    for (const node of nodes) {
      if (!(node instanceof HTMLElement)) continue
      const style = getComputedStyle(node)
      const fixed = style.position === 'fixed'
      // Leave intentionally wide scrollers and off-canvas menus alone.
      const wide =
        node.offsetWidth > available && (location.protocol === 'file:' || node.offsetWidth <= innerWidth + 1)
      if (!fixed && !wide) continue
      // A transformed ancestor already positions its own fixed descendants.
      if (fixed && node.offsetParent) continue
      // Fixed elements with auto insets can already follow the root margin.
      // A second full offset pushes the YouTube and Bilibili mastheads offscreen.
      const rect = fixed ? node.getBoundingClientRect() : null
      const gap = fixed ? (side === 'left' ? rect.left : viewport - rect.right) : 0
      const move = fixed && rect.width > 0 && gap < size && gap >= -Math.max(1, innerWidth - viewport)
      if (!move && !wide) continue
      const inset = move ? parseFloat(style[edge]) || 0 : 0
      const limit = wide
        ? 'box-sizing:border-box!important;min-width:0!important;max-width:min(100%,var(--tabgrove-room))!important;'
        : ''
      const shift = move ? 'margin-' + side + ':calc(var(--tabgrove-size) + ' + inset + 'px)!important;' : ''
      updates.push([node, limit + shift])
    }
    // Batch writes after measuring. Never replace a site's inline styles.
    for (const [node, rule] of updates) {
      if (!rules.has(rule)) rules.set(rule, rules.size)
      node.setAttribute(marker, rules.get(rule))
      marked.add(node)
    }
    if (rules.size !== previous)
      sheet.replaceSync(
        base +
          [...rules].map(([rule, id]) => 'html:root [' + marker + '="' + id + '"]{' + rule + '}').join('')
      )
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(measure)
  }
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) if (node.nodeType === 1) pending.add(node)
    }
    if (pending.size) schedule()
  })
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  observer.observe(document.documentElement, { childList: true, subtree: true })
  return {
    reserve(edge, width, dragging) {
      // Switching back to an already mounted tab should not re-scan its entire DOM.
      const viewport = document.documentElement.clientWidth
      if (side === edge && size === width && measuredViewport === viewport && wasDragging === dragging) return
      measuredViewport = viewport
      wasDragging = dragging
      side = edge
      size = width
      const room = viewport - size
      // While dragging, reuse the measured rules and only change the two dimensions.
      if (dragging && sheet.cssRules.length) {
        const style = sheet.cssRules[0].style
        style.setProperty('--tabgrove-size', size + 'px')
        style.setProperty('--tabgrove-room', room + 'px')
        return
      }
      base =
        'html:root{--tabgrove-size:' +
        size +
        'px;--tabgrove-room:' +
        room +
        'px;' +
        '--tabgrove-right:' +
        (side === 'right' ? 'var(--tabgrove-size)' : '0px') +
        ';' +
        'position:relative!important;margin-' +
        side +
        ':var(--tabgrove-size)!important;width:auto!important;min-width:0!important}'
      rules.clear()
      measureAll = true
      sheet.replaceSync(base)
      schedule()
    },
    release() {
      observer.disconnect()
      cancelAnimationFrame(frame)
      marked.forEach(unmark)
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet)
    }
  }
}
