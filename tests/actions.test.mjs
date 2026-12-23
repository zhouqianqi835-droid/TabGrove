import test from 'node:test'
import assert from 'node:assert/strict'
import { createNodeActions } from '../extension/tree/actions.mjs'
import { fresh, add } from '../extension/tree/model.mjs'

// A branch with one descendant, plus its parent and sibling outside the selection.
function fixture() {
  const tree = fresh()
  add(tree, 10)
  const branch = add(tree, 20, 10)
  add(tree, 30, 20)
  add(tree, 40, 10)
  const closed = [],
    guards = [],
    enabled = {}
  const tabs = {
    remove: async (ids) => closed.push(...ids),
    query: async () =>
      tree.nodes.filter((node) => !closed.includes(node.tab)).map((node) => ({ id: node.tab }))
  }
  const run = createNodeActions({
    tabs,
    storage: { local: { get: async () => ({ controls: { enabled } }) } },
    read: async () => tree,
    change: (edit) => edit(tree),
    guard: (tab, on) => guards.push([tab, on])
  })
  const request = (op, confirmed) => run({ op, id: branch.id, tab: 20, confirmed })
  return { tree, branch, closed, guards, enabled, request }
}

test('stale or disabled subtree requests never close a tab', async () => {
  const { branch, closed, enabled, request } = fixture()
  const { members } = await request('closeTree')
  enabled.closeTree = false
  await assert.rejects(request('closeTree', members), /disabled/)
  enabled.closeTree = true
  branch.tab = 99
  assert.deepEqual(await request('closeTree', members), { stale: true })
  assert.deepEqual(closed, [])
})

test('replacing one descendant requires a new confirmation even at the same count', async () => {
  const { tree, closed, guards, request } = fixture()
  const original = await request('closeTree')
  assert.equal(original.confirm, 2)
  tree.nodes[2].tab = 31
  const updated = await request('closeTree', original.members)
  assert.equal(updated.confirm, 2)
  assert.notEqual(updated.members, original.members)
  assert.deepEqual(closed, [])
  assert.deepEqual(guards, [])
  await request('closeTree', updated.members)
  assert.deepEqual(closed, [31, 20])
  assert.deepEqual(guards, [[20, false]])
  assert.deepEqual(
    tree.nodes.map((node) => node.tab),
    [10, 40]
  )
})

test('stop tracking a branch leaves all tabs open and keeps siblings tracked', async () => {
  const { tree, closed, guards, request } = fixture()
  const { members } = await request('forgetTree')
  await request('forgetTree', members)
  assert.deepEqual(
    tree.nodes.map((node) => node.tab),
    [10, 40]
  )
  assert.deepEqual(closed, [])
  assert.deepEqual(guards, [])
})
