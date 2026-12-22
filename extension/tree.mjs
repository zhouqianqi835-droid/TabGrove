// Stable node IDs let a source tab change physical IDs without moving its branch.
export const fresh = () => ({ next: 1, nodes: [] })
export const byTab = (s, tab) => s.nodes.find(n => n.tab === tab)
export const children = (s, id) => s.nodes.filter(n => n.parent === id)
export function add(s, tab, from = null, label = '') {
  if (!Number.isInteger(tab) || byTab(s, tab)) return
  const parent = from == null ? null : byTab(s, from)
  if (from != null && !parent) return
  const n = {id:s.next++, tab, parent:parent?.id ?? null, orphan:false, since:Date.now(), label}
  s.nodes.push(n)
  return n
}
export function drop(s, tab) {
  const n = byTab(s, tab)
  if (!n) return
  for (const c of children(s,n.id)) { c.parent = null; c.orphan = true }
  s.nodes = s.nodes.filter(x => x !== n)
}
export function handoff(s, live, copy, label) {
  const source = byTab(s,live)
  if (!source || live === copy) return
  const provisional = byTab(s,copy)
  if (provisional && (provisional.parent !== source.id || children(s,provisional.id).length)) return
  if (provisional) drop(s,copy)
  source.tab = copy
  return add(s,live,copy,label)
}
export function layout(nodes, folded = new Set()) {
  const kids = new Map(), points = new Map(), edges = []
  for (const n of nodes) {
    if (!kids.has(n.parent)) kids.set(n.parent,[])
    kids.get(n.parent).push(n)
  }
  let row = 0, width = 0
  function visit(n,depth) {
    const sub = folded.has(n.id) ? [] : (kids.get(n.id) || [])
    const ys = sub.map(child => { edges.push([n.id,child.id]); return visit(child,depth+1) })
    const y = ys.length ? (ys[0]+ys.at(-1))/2 : row++ * 118
    const x = depth * 308
    points.set(n.id,{x,y})
    width = Math.max(width,x+246)
    return y
  }
  for (const n of kids.get(null) || []) visit(n,0)
  return {points,edges,width,height:Math.max(0,row*118-28)}
}
