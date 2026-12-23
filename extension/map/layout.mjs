// Work in world coordinates. The camera handles screen pixels and zoom separately.
export function level(z) {
  return z < 0.75 ? 'nodes' : z < 1.2 ? 'titles' : 'detail'
}

// Parents precede children. Measure from the leaves, then place from the roots.
// Both passes are iterative, including for very deep chains.
export function layout(nodes, folded = new Set(), options = {}) {
  const { cardWidth = 246, cardHeight = 90, gapX = 62, gapY = 28, heights = new Map() } = options
  const branches = new Map(),
    roots = [],
    points = new Map(),
    edges = []
  for (const node of nodes) {
    const parent = branches.get(node.parent)
    if (node.parent !== null && (!parent || folded.has(node.parent))) continue
    const branch = {
      node,
      children: [],
      root: parent?.root ?? node.id,
      h: heights.get(node.id) || cardHeight
    }
    branches.set(node.id, branch)
    if (parent) parent.children.push(branch)
    else roots.push(branch)
  }
  const visible = [...branches.values()]
  for (let i = visible.length - 1; i >= 0; i--) {
    const item = visible[i]
    item.childrenHeight =
      item.children.reduce((sum, child) => sum + child.span, 0) + Math.max(0, item.children.length - 1) * gapY
    item.span = Math.max(item.h, item.childrenHeight)
  }
  let top = 0,
    left = Infinity,
    right = -Infinity,
    bottom = -Infinity,
    upper = Infinity
  for (const item of roots) {
    const offset = item.node.mapOffset
    item.x = offset?.x ?? 0
    item.top = top + (offset?.y ?? 0)
    top += item.span + gapY
  }
  for (const item of visible) {
    const { node, x, h, span, root } = item
    const y = item.top + (span - h) / 2
    points.set(node.id, { x, y, w: cardWidth, h, root })
    left = Math.min(left, x)
    upper = Math.min(upper, y)
    right = Math.max(right, x + cardWidth)
    bottom = Math.max(bottom, y + h)
    let nextTop = item.top + (span - item.childrenHeight) / 2
    for (const child of item.children) {
      edges.push([node.id, child.node.id])
      child.x = x + cardWidth + gapX
      child.top = nextTop
      nextTop += child.span + gapY
    }
  }
  if (!points.size) return { points, edges, left: 0, top: 0, width: 0, height: 0 }
  return { points, edges, left, top: upper, width: right - left, height: bottom - upper }
}
