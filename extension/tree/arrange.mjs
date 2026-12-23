import { subtree } from './model.mjs'
// Visual reordering uses root metadata. Structural moves must preserve the
// parent-first ordering required for color inheritance and subtree selection.
export function orderedRoots(nodes) {
  return nodes
    .filter((node) => node.parent === null)
    .sort((a, b) => (a.sidebarOrder ?? Infinity) - (b.sidebarOrder ?? Infinity))
}

export function arrange(tree, request) {
  if (request.action === 'reparent') return reparent(tree, request)
  const roots = orderedRoots(tree.nodes)
  if (request.action === 'reset') {
    for (const root of roots) {
      if (request.view === 'map') delete root.mapOffset
      else if (request.view === 'sidebar') delete root.sidebarOrder
    }
    return { save: true }
  }
  const root = roots.find((item) => item.id === request.id && item.tab === request.tab)
  if (!root) return { stale: true }
  if (request.view === 'map') {
    const { x, y } = request
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.max(Math.abs(x), Math.abs(y)) > 1e7)
      throw Error('Invalid tree position.')
    root.mapOffset = { x, y }
  } else if (request.view === 'sidebar') {
    const rest = roots.filter((item) => item !== root)
    const index = request.before === null ? rest.length : rest.findIndex((item) => item.id === request.before)
    if (index < 0) return { stale: true }
    rest.splice(index, 0, root)
    rest.forEach((item, i) => {
      item.sidebarOrder = i
    })
  } else throw Error('Unknown tree view.')
  return { save: true }
}

// Moving an existing tab is a user edit, not another opener event. Keep its
// inherited preferences, stable IDs and descendants. Insert after the new parent.
function reparent(tree, { id, tab, parent, target, targetTab }) {
  const node = tree.nodes.find((item) => item.id === id)
  if (!node || node.tab !== tab || node.parent !== parent) return { stale: true }
  if (target === parent) return {}
  const destination = tree.nodes.find((item) => item.id === target)
  if (target !== null && (!destination || destination.tab !== targetTab)) return { stale: true }
  const branch = subtree(tree, id)
  const moving = new Set(branch)
  if (moving.has(destination)) throw Error('A branch cannot move inside itself.')
  node.parent = target
  node.orphan = false
  delete node.mapOffset
  delete node.sidebarOrder
  tree.nodes = tree.nodes.filter((item) => !moving.has(item)).concat(branch)
  return { save: true }
}
