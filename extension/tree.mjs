// Stable node IDs let a source tab change physical IDs without moving its branch.
export const fresh = () => ({ next: 1, nodes: [] })
export const byTab = (s, tab) => s.nodes.find(n => n.tab === tab)
export const children = (s, id) => s.nodes.filter(n => n.parent === id)
export function subtree(s,id){
  const selected=new Set([id])
  return s.nodes.filter(n=>{
    if(n.id!==id && !selected.has(n.parent)) return false
    selected.add(n.id)
    return true
  })
}
export const signature=nodes=>nodes.map(n=>[n.id,n.tab,n.parent].join(':')).join('|')
export function outline(nodes,folded){
  const groups=new Map(),out=[]
  for(const n of nodes){
    if(!groups.has(n.parent))groups.set(n.parent,[])
    groups.get(n.parent).push(n)
  }
  const stack=(groups.get(null)||[]).map(n=>({n,depth:0,indent:0})).reverse()
  while(stack.length){
    const entry=stack.pop()
    out.push(entry)
    const {n,depth,indent}=entry
    if(folded.has(n.id))continue
    const kids=groups.get(n.id)||[]
    for(let i=kids.length-1;i>=0;i--)stack.push({n:kids[i],depth:depth+1,indent:indent+Number(kids.length>1)})
  }
  return out
}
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
export function level(z) {
  return z < .75 ? 'nodes' : z < 1.2 ? 'titles' : 'detail'
}
export function layout(nodes, folded = new Set(), options = {}) {
  const {cardWidth=246, cardHeight=90, gapX=62, gapY=28, heights=new Map()}=options
  const kids = new Map(), points = new Map(), edges = []
  for (const n of nodes) {
    if (!kids.has(n.parent)) kids.set(n.parent,[])
    kids.get(n.parent).push(n)
  }
  const spans=new Map()
  let width=0, height=0
  function measure(n) {
    const sub = folded.has(n.id) ? [] : (kids.get(n.id) || [])
    const h=heights.get(n.id) || cardHeight
    const total=sub.reduce((sum,c)=>sum+measure(c),0)+Math.max(0,sub.length-1)*gapY
    const span=Math.max(total,h)
    spans.set(n.id,{sub,h,total,span})
    return span
  }
  function place(n,x,top){
    const {sub,h,total,span}=spans.get(n.id)
    points.set(n.id,{x,y:top+(span-h)/2,w:cardWidth,h})
    width=Math.max(width,x+cardWidth)
    let offset=top+(span-total)/2
    for(const child of sub){
      edges.push([n.id,child.id])
      place(child,x+cardWidth+gapX,offset)
      offset+=spans.get(child.id).span+gapY
    }
  }
  for(const n of kids.get(null)||[]){
    if(height) height+=gapY
    const span=measure(n)
    place(n,0,height)
    height+=span
  }
  return {points,edges,width,height}
}
