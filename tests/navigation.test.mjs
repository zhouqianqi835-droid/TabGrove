import test from 'node:test'
import assert from 'node:assert/strict'
import { layout } from '../extension/map/layout.mjs'
import { outline } from '../extension/sidebar/layout.mjs'
import { createAutoFit, preferredWidth, scrollTarget } from '../extension/sidebar/fit.mjs'
import { childRules, effective } from '../extension/sidebar/preferences.mjs'
import { fresh, add, dropClosed, subtree } from '../extension/tree/model.mjs'
import { arrange } from '../extension/tree/arrange.mjs'

function forest() {
  const tree = fresh()
  add(tree, 10)
  add(tree, 20, 10)
  add(tree, 30, 20)
  add(tree, 40)
  return tree
}

test('sidebar positions are independent of the map and preserve parent order', () => {
  const tree = forest()
  const initial = layout(tree.nodes)
  const original = structuredClone(tree)
  arrange(tree, { id: 1, tab: 10, view: 'map', x: -100, y: 33 })
  const moved = layout(tree.nodes)
  for (const id of [1, 2, 3]) {
    assert.equal(moved.points.get(id).x, initial.points.get(id).x - 100)
    assert.equal(moved.points.get(id).y, initial.points.get(id).y + 33)
  }
  assert.equal(moved.left, -100)
  assert.deepEqual(moved.points.get(4), initial.points.get(4))
  arrange(tree, { id: 4, tab: 40, view: 'sidebar', x: -350, y: 175 })
  assert.deepEqual(
    outline(tree.nodes, new Set()).map((item) => item.node.id),
    [1, 2, 3, 4]
  )
  assert.deepEqual(
    tree.nodes.map((node) => node.id),
    [1, 2, 3, 4]
  )
  arrange(tree, { view: 'map', action: 'reset' })
  assert.deepEqual(layout(tree.nodes), initial)
  assert.deepEqual(tree.nodes[3].sidebarPosition, { x: -350, y: 175 })
  const move = { view: 'sidebar', id: 1, tab: 10, x: 400, y: -100 }
  assert.deepEqual(arrange(tree, { ...move, id: 2, tab: 20 }), { stale: true })
  assert.throws(() => arrange(tree, { ...move, x: NaN }), /position/)
  arrange(tree, move)
  assert.deepEqual(tree.nodes[0].sidebarPosition, { x: 400, y: -100 })
  arrange(tree, { view: 'sidebar', action: 'reset' })
  assert.deepEqual(tree, original)
})

test('move a branch with descendants, prevent cycles, reject stale drops and detach', () => {
  const tree = forest()
  const move = { action: 'reparent', parent: 1, id: 2, tab: 20, target: 4, targetTab: 40 }
  assert.throws(() => arrange(tree, { ...move, target: 3, targetTab: 30 }), /itself/)
  assert.deepEqual(arrange(tree, { ...move, targetTab: 99 }), { stale: true })
  assert.equal(arrange(tree, move).save, true)
  assert.deepEqual(
    subtree(tree, 4).map((n) => n.tab),
    [40, 20, 30]
  )
  assert.deepEqual(arrange(tree, move), { stale: true })
  arrange(tree, { ...move, parent: 4, target: null })
  assert.deepEqual(
    subtree(tree, 2).map((n) => n.tab),
    [20, 30]
  )
  assert.equal(tree.nodes.find((n) => n.tab === 20).orphan, false)
})

test('a 15000 node chain lays out without recursion and partial closures preserve survivors', () => {
  const nodes = Array.from({ length: 15000 }, (_, i) => ({ id: i + 1, parent: i || null, tab: i }))
  const tree = { nodes }
  assert.equal(layout(nodes).points.size, 15000)
  dropClosed(tree, new Set(nodes.slice(0, 14998).map((n) => n.tab)))
  assert.equal(tree.nodes.length, 2)
  assert.equal(tree.nodes[0].orphan, true)
  assert.equal(tree.nodes[1].parent, 14999)
})

test('page choices override inherited rules, which override global settings', () => {
  const parent = { children: { auto: true, lock: false }, page: { auto: false } }
  const child = childRules(parent)
  parent.children.auto = false
  const defaults = { lock: true, auto: false }
  assert.deepEqual(effective(defaults, child), { auto: true, lock: false })
  child.page = { auto: false }
  assert.deepEqual(effective(defaults, child), { auto: false, lock: false })
  assert.equal(effective(defaults, childRules(child)).auto, true)
  assert.equal(effective(defaults, {}).lock, true)
})

test('Auto uses the local window current tab and lowers detail only until it fits', () => {
  const { nodes } = forest()
  nodes[3].focused = true
  const folded = new Set([1, 2, 4])
  const revealed = []
  const fit = createAutoFit({ folded, view: { clientHeight: 180 }, reveal: (row) => revealed.push(row) })
  const state = { nodes, current: 30, sidebarPrefs: { values: { auto: true, lock: false } } }
  const row = { parentElement: { offsetTop: 100, offsetHeight: 260 }, offsetTop: 140, offsetHeight: 45 }
  const rows = new Map([[3, row]])
  fit.prepare(state, 2)
  assert.deepEqual([...folded], [4])
  assert.equal(fit.density(2), 2)
  assert.equal(fit.afterDraw(rows, 2), true)
  fit.prepare(state, 2)
  assert.equal(fit.density(2), 1)
  row.parentElement.offsetHeight = 145
  assert.equal(fit.afterDraw(rows, 1), false)
  nodes[0].sidebarPosition = { x: 500, y: -300 }
  fit.prepare(state, 2)
  fit.afterDraw(rows, 1)
  assert.deepEqual(revealed, [row], 'dragging must not recenter Auto on the same tab')
  fit.prepare({ ...state, current: 40 }, 2)
  assert.equal(fit.density(2), 2)
  assert.equal(scrollTarget(200, 90, 500, 320, 40), 330)
  assert.equal(
    preferredWidth([{ node: { title: 'long' }, indent: 20 }], 1, () => 420),
    520
  )
  assert.equal(preferredWidth([{ node: {}, indent: 0 }], 0), 56)
})
