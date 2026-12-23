import { orderedRoots } from '../tree/arrange.mjs'
// The compact outline indents at forks, so a single long chain stays visible.
export function outline(nodes, folded) {
  const groups = new Map(),
    out = []
  for (const node of nodes) {
    if (!groups.has(node.parent)) groups.set(node.parent, [])
    groups.get(node.parent).push(node)
  }
  const stack = orderedRoots(nodes)
    .map((node) => ({ node, depth: 0, indent: 0 }))
    .reverse()
  while (stack.length) {
    const entry = stack.pop()
    out.push(entry)
    const { node, depth, indent } = entry
    if (folded.has(node.id)) continue
    const kids = groups.get(node.id) || []
    for (let i = kids.length - 1; i >= 0; i--)
      stack.push({ node: kids[i], depth: depth + 1, indent: indent + Number(kids.length > 1) })
  }
  return out
}
