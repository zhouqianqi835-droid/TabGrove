// Compute card positions without reading the DOM. The view supplies wrapped title heights.
export function level(z) {
  return z < 0.75 ? 'nodes' : z < 1.2 ? 'titles' : 'detail'
}
export function layout(nodes, folded = new Set(), options = {}) {
  const { cardWidth = 246, cardHeight = 90, gapX = 62, gapY = 28, heights = new Map() } = options
  const kids = new Map(),
    points = new Map(),
    edges = []
  for (const node of nodes) {
    if (!kids.has(node.parent)) kids.set(node.parent, [])
    kids.get(node.parent).push(node)
  }
  const spans = new Map()
  let width = 0,
    height = 0
  function measure(node) {
    const visibleChildren = folded.has(node.id) ? [] : kids.get(node.id) || []
    const h = heights.get(node.id) || cardHeight
    const childrenHeight =
      visibleChildren.reduce((sum, c) => sum + measure(c), 0) + Math.max(0, visibleChildren.length - 1) * gapY
    const span = Math.max(childrenHeight, h)
    spans.set(node.id, { visibleChildren, h, childrenHeight, span })
    return span
  }
  function place(node, x, top) {
    const { visibleChildren, h, childrenHeight, span } = spans.get(node.id)
    points.set(node.id, { x, y: top + (span - h) / 2, w: cardWidth, h })
    width = Math.max(width, x + cardWidth)
    let offset = top + (span - childrenHeight) / 2
    for (const child of visibleChildren) {
      edges.push([node.id, child.id])
      place(child, x + cardWidth + gapX, offset)
      offset += spans.get(child.id).span + gapY
    }
  }
  for (const node of kids.get(null) || []) {
    if (height) height += gapY
    const span = measure(node)
    place(node, 0, height)
    height += span
  }
  return { points, edges, width, height }
}
