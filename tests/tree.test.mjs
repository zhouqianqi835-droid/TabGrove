import test from 'node:test'
import assert from 'node:assert/strict'
import {
  add,
  byTab,
  children,
  fresh,
  drop,
  handoff,
  subtree,
  signature,
  revealNextActive
} from '../extension/tree/model.mjs'
import { layout, level } from '../extension/map/layout.mjs'
import { colorsFor, ink, palette } from '../extension/appearance/colors.mjs'
import { outline } from '../extension/sidebar/layout.mjs'
import { controls, actionFor, binding } from '../extension/shortcuts/bindings.mjs'
test('long single-child paths only indent at actual forks', () => {
  const nodes = Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, parent: i || null }))
  assert.equal(outline(nodes, new Set()).at(-1).indent, 0)
  nodes.push({ id: 2001, parent: 1 })
  assert.equal(outline(nodes, new Set())[1999].indent, 1)
  assert.deepEqual(
    outline(nodes, new Set([2])).map((x) => x.node.id),
    [1, 2, 2001]
  )
})
test('subtrees exclude siblings and confirmation changes even at the same count', () => {
  const s = fresh()
  add(s, 10)
  add(s, 20, 10)
  add(s, 30, 10)
  add(s, 40, 20)
  add(s, 50, 40)
  assert.deepEqual(
    subtree(s, 2).map((n) => n.tab),
    [20, 40, 50]
  )
  const original = signature(subtree(s, 2))
  drop(s, 50)
  add(s, 60, 40)
  assert.notEqual(signature(subtree(s, 2)), original)
})
test('disabled modifier clicks never fall back to closing a single tab', () => {
  const gesture = { ctrlKey: true, shiftKey: true }
  assert.equal(actionFor('close', gesture, controls()), 'closeTree')
  assert.equal(actionFor('forget', gesture, controls()), 'forgetTree')
  assert.equal(actionFor('close', gesture, controls({ enabled: { closeTree: false } })), null)
  assert.equal(actionFor('close', gesture, controls({ modifier: '' })), null)
  assert.equal(binding({ code: 'KeyU', altKey: true, shiftKey: true }), 'Alt+Shift+U')
})

test('branch colors inherit through new descendants, node overrides stay local', () => {
  const s = fresh(),
    colors = palette('Grove')
  const root = add(s, 1)
  root.branchColor = '#cc4422'
  const child = add(s, 2, 1)
  child.nodeColor = '#0033bb'
  add(s, 3, 2)
  let styles = colorsFor(s.nodes, colors)
  assert.equal(styles.get(2).node, '#0033bb')
  assert.equal(styles.get(3).node, '#cc4422')
  assert.equal(styles.get(3).line, '#cc4422')
  drop(s, 1)
  styles = colorsFor(s.nodes, colors)
  assert.equal(styles.get(3).line, colors.line)
  assert.equal(styles.get(2).node, '#0033bb')
  assert.equal(ink('#ffffff'), '#101514')
  assert.equal(ink('#000000'), '#ffffff')
})

test('semantic zoom switches at 75% and 120%', () => {
  assert.deepEqual([0.2, 0.749, 0.75, 1, 1.199, 1.2, 2].map(level), [
    'nodes',
    'nodes',
    'titles',
    'titles',
    'titles',
    'detail',
    'detail'
  ])
})
test('variable height cards leave room for wrapped titles in all branches', () => {
  const s = fresh()
  add(s, 1)
  add(s, 2, 1)
  add(s, 3, 1)
  add(s, 4, 2)
  add(s, 5)
  const { points, height } = layout(s.nodes, new Set(), {
    heights: new Map([
      [2, 280],
      [3, 140],
      [5, 300]
    ])
  })
  const [p, a, b, c, d] = [1, 2, 3, 4, 5].map((i) => points.get(i))
  assert.equal(a.y + a.h + 28, b.y)
  assert.equal(c.y + c.h / 2, a.y + a.h / 2)
  assert.equal(d.y + d.h, height)
  assert(d.y >= p.y + p.h + 28)
})

test('tracking is opt in, with duplicate-safe opener events', () => {
  const s = fresh()
  add(s, 12, 11)
  assert.equal(s.nodes.length, 0)
  add(s, 11)
  add(s, 12, 11)
  add(s, 12, 11)
  assert.equal(s.nodes.length, 2)
  assert.equal(byTab(s, 12).parent, byTab(s, 11).id)
})
test('Open Anyway swaps preserve the source position and prior children', () => {
  const s = fresh()
  const root = add(s, 11)
  const first = add(s, 12, 11)
  const grand = add(s, 13, 12)
  add(s, 14, 12)
  const next = handoff(s, 12, 14, 'Second view')
  assert.equal(first.tab, 14)
  assert.equal(first.parent, root.id)
  assert.deepEqual(children(s, first.id), [grand, next])
  assert.equal(next.tab, 12)
  assert.equal(next.label, 'Second view')
  assert.equal(handoff(s, 12, 14), undefined)
})
test('removal orphans direct children and preserves grandchildren', () => {
  const s = fresh()
  add(s, 1)
  add(s, 2, 1)
  const c = add(s, 3, 2)
  const d = add(s, 4, 3)
  drop(s, 2)
  drop(s, 2)
  assert(c.orphan && c.parent === null)
  assert.equal(d.parent, c.id)
  assert.equal(d.orphan, false)
  assert.equal(s.nodes.length, 3)
})
test('folding only changes visible layout', () => {
  const s = fresh()
  const a = add(s, 1)
  add(s, 2, 1)
  add(s, 3, 2)
  add(s, 4)
  const l = layout(s.nodes, new Set([a.id]))
  assert.equal(l.points.size, 2)
  assert.equal(l.edges.length, 0)
  assert.equal(layout(s.nodes).edges.length, 2)
})
test('wide trees have distinct positions and fit bounds', () => {
  const s = fresh()
  add(s, 1)
  for (let i = 2; i <= 501; i++) add(s, i, 1)
  const { points, edges, height } = layout(s.nodes)
  assert.equal(points.size, 501)
  assert.equal(edges.length, 500)
  assert.equal(new Set([...points.values()].map((p) => p.x + ',' + p.y)).size, 501)
  assert.equal(height, 500 * 118 - 28)
})

test('find active starts in the focused window, unfolds its path and cycles across windows', () => {
  const nodes = [
    { id: 1, parent: null, active: true },
    { id: 2, parent: null },
    { id: 3, parent: 2 },
    { id: 4, parent: 3, active: true, focused: true }
  ]
  const folded = new Set([1, 2, 3])
  assert.equal(revealNextActive(nodes, folded).id, 4)
  assert.deepEqual([...folded], [1])
  assert.equal(revealNextActive(nodes, folded, 4).id, 1)
  assert.equal(revealNextActive(nodes, folded, 1).id, 4)
  assert.equal(revealNextActive([], folded), undefined)
})
