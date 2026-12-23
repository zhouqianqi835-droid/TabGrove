import test from 'node:test'
import assert from 'node:assert/strict'
import {add,byTab,children,fresh,drop,handoff,layout,level} from '../extension/tree.mjs'
import {colorsFor,ink,palette} from '../extension/colors.mjs'

test('branch colors inherit through new descendants, node overrides stay local',()=>{
  const s=fresh(),colors=palette('Grove')
  const root=add(s,1);root.branchColor='#cc4422'
  const child=add(s,2,1);child.nodeColor='#0033bb'
  add(s,3,2)
  let styles=colorsFor(s.nodes,colors)
  assert.equal(styles.get(2).node,'#0033bb')
  assert.equal(styles.get(3).node,'#cc4422')
  assert.equal(styles.get(3).line,'#cc4422')
  drop(s,1)
  styles=colorsFor(s.nodes,colors)
  assert.equal(styles.get(3).line,colors.line)
  assert.equal(styles.get(2).node,'#0033bb')
  assert.equal(ink('#ffffff'),'#101514')
  assert.equal(ink('#000000'),'#ffffff')
})

test('semantic zoom switches at 75% and 120%',()=>{
  assert.deepEqual([.2,.749,.75,1,1.199,1.2,2].map(level),
    ['nodes','nodes','titles','titles','titles','detail','detail'])
})
test('variable height cards leave room for wrapped titles in all branches',()=>{
  const s=fresh()
  add(s,1);add(s,2,1);add(s,3,1);add(s,4,2);add(s,5)
  const {points,height}=layout(s.nodes,new Set(),{heights:new Map([[2,280],[3,140],[5,300]])})
  const [p,a,b,c,d]=[1,2,3,4,5].map(i=>points.get(i))
  assert.equal(a.y+a.h+28,b.y)
  assert.equal(c.y+c.h/2,a.y+a.h/2)
  assert.equal(d.y+d.h,height)
  assert(d.y>=p.y+p.h+28)
})

test('tracking is opt in, with duplicate-safe opener events',()=>{
  const s=fresh()
  add(s,12,11)
  assert.equal(s.nodes.length,0)
  add(s,11);add(s,12,11);add(s,12,11)
  assert.equal(s.nodes.length,2)
  assert.equal(byTab(s,12).parent,byTab(s,11).id)
})
test('Open Anyway swaps preserve the source position and prior children',()=>{
  const s=fresh()
  const root=add(s,11)
  const first=add(s,12,11)
  const grand=add(s,13,12)
  add(s,14,12)
  const next=handoff(s,12,14,'Second view')
  assert.equal(first.tab,14)
  assert.equal(first.parent,root.id)
  assert.deepEqual(children(s,first.id),[grand,next])
  assert.equal(next.tab,12)
  assert.equal(next.label,'Second view')
  assert.equal(handoff(s,12,14),undefined)
})
test('removal orphans direct children and preserves grandchildren',()=>{
  const s=fresh()
  add(s,1);add(s,2,1);const c=add(s,3,2);const d=add(s,4,3)
  drop(s,2);drop(s,2)
  assert(c.orphan && c.parent===null)
  assert.equal(d.parent,c.id)
  assert.equal(d.orphan,false)
  assert.equal(s.nodes.length,3)
})
test('folding only changes visible layout',()=>{
  const s=fresh()
  const a=add(s,1);add(s,2,1);add(s,3,2);add(s,4)
  const l=layout(s.nodes,new Set([a.id]))
  assert.equal(l.points.size,2)
  assert.equal(l.edges.length,0)
  assert.equal(layout(s.nodes).edges.length,2)
})
test('wide trees have distinct positions and fit bounds',()=>{
  const s=fresh()
  add(s,1)
  for(let i=2;i<=501;i++) add(s,i,1)
  const {points,edges,height}=layout(s.nodes)
  assert.equal(points.size,501)
  assert.equal(edges.length,500)
  assert.equal(new Set([...points.values()].map(p=>p.x+','+p.y)).size,501)
  assert.equal(height,500*118-28)
})
