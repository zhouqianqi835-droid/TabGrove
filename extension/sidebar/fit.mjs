import { outline } from './layout.mjs'
import { subtree } from '../tree/model.mjs'

// Width is a suggestion in CSS pixels. The in-page rail owns viewport limits,
// and a native browser panel only permits changing the content inside it.
export function preferredWidth(entries, density, measure) {
  let width = density === 0 ? 56 : 230
  for (const { node, indent } of entries) {
    const requested =
      density === 0
        ? 56 + indent * 19
        : 108 + indent * 13 + Math.ceil(measure(node.label || node.title || ''))
    width = Math.max(width, requested)
    if (width >= 520) return 520
  }
  return width
}

// Keep the whole group visible when possible. If it overflows, center the
// active row instead of jumping to the beginning of a large tree.
export function scrollTarget(height, groupTop, groupHeight, rowTop, rowHeight) {
  const center = groupTop + rowTop + rowHeight / 2 - height / 2
  if (groupHeight > height) return center
  return Math.min(groupTop, Math.max(groupTop + groupHeight - height, center))
}

export function createAutoFit({ rail, view, folded }) {
  let previous, pending, temporary, context
  function measure(text) {
    context ??= document.createElement('canvas').getContext('2d')
    context.font = '600 13px "Segoe UI",system-ui,sans-serif'
    return context.measureText(text).width
  }
  function prepare({ nodes, current, sidebarPrefs }, density) {
    const { auto, lock } = sidebarPrefs.values
    const active = auto && nodes.find((node) => node.tab === current)
    if (!active) {
      rail?.restore()
      previous = pending = temporary = undefined
      return
    }
    const key = [active.id, active.parent, density, lock].join(':')
    if (previous === key) return
    previous = key
    temporary = undefined
    const index = new Map(nodes.map((node) => [node.id, node]))
    let root = active
    while (index.has(root.parent)) {
      root = index.get(root.parent)
      folded.delete(root.id)
    }
    pending = { id: active.id, entries: outline(subtree({ nodes }, root.id), folded) }
    if (rail && !lock) rail.fit(preferredWidth(pending.entries, density, measure))
  }
  // Run after drawing to use actual wrapped heights. A second pass can only
  // lower detail, so there are at most three passes per focus change.
  function afterDraw(rows, density) {
    if (!pending) return false
    const row = rows.get(pending.id)
    const group = row?.parentElement
    if (!group || !view.clientHeight) return false
    if (group.offsetHeight + 8 > view.clientHeight && density > 0) {
      temporary = density - 1
      if (temporary === 0) rail?.fit(preferredWidth(pending.entries, 0, measure))
      return true
    }
    view.scrollTop = scrollTarget(
      view.clientHeight,
      group.offsetTop,
      group.offsetHeight,
      row.offsetTop,
      row.offsetHeight
    )
    pending = undefined
    return false
  }
  return {
    prepare,
    afterDraw,
    invalidate() {
      previous = undefined
    },
    density: (preferred) => temporary ?? preferred
  }
}
