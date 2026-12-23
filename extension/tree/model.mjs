// Stable node IDs let a source tab change physical IDs without moving its branch.
export const fresh = () => ({ next: 1, nodes: [] })
export const byTab = (tree, tab) => tree.nodes.find((node) => node.tab === tab)
export const children = (tree, id) => tree.nodes.filter((node) => node.parent === id)
export function subtree(tree, id) {
  const selected = new Set([id])
  return tree.nodes.filter((node) => {
    if (node.id !== id && !selected.has(node.parent)) return false
    selected.add(node.id)
    return true
  })
}
export const signature = (nodes) => nodes.map((node) => [node.id, node.tab, node.parent].join(':')).join('|')
export function add(tree, tab, from = null, label = '') {
  if (!Number.isInteger(tab) || byTab(tree, tab)) return
  const parent = from == null ? null : byTab(tree, from)
  if (from != null && !parent) return
  const node = { id: tree.next++, tab, parent: parent?.id ?? null, orphan: false, since: Date.now(), label }
  tree.nodes.push(node)
  return node
}
export function drop(tree, tab) {
  const node = byTab(tree, tab)
  if (!node) return
  for (const c of children(tree, node.id)) {
    c.parent = null
    c.orphan = true
  }
  tree.nodes = tree.nodes.filter((x) => x !== node)
}
// Reconcile a batch of actual closures in one pass. Surviving direct children
// become roots if a browser leave prompt interrupted part of the operation.
export function dropClosed(tree, closed) {
  const removed = new Set()
  tree.nodes = tree.nodes.filter((node) => {
    if (closed.has(node.tab)) {
      removed.add(node.id)
      return false
    }
    if (removed.has(node.parent)) {
      node.parent = null
      node.orphan = true
    }
    return true
  })
}

export function handoff(tree, live, copy, label) {
  const source = byTab(tree, live)
  if (!source || live === copy) return
  const provisional = byTab(tree, copy)
  if (provisional && (provisional.parent !== source.id || children(tree, provisional.id).length)) return
  if (provisional) drop(tree, copy)
  source.tab = copy
  return add(tree, live, copy, label)
}

// Both views walk the same active tabs and reveal folded ancestors first.
export function revealNextActive(nodes, folded, previousId) {
  const active = nodes.filter((node) => node.active).sort((a, b) => Number(!!b.focused) - Number(!!a.focused))
  if (!active.length) return
  const current = active[(active.findIndex((node) => node.id === previousId) + 1) % active.length]
  const index = new Map(nodes.map((node) => [node.id, node]))
  for (let parent = current.parent; parent != null; parent = index.get(parent)?.parent) folded.delete(parent)
  return current
}
