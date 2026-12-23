// This is the final validation boundary for actions from the map and both sidebars.
import { controls, featureNames } from '../shortcuts/bindings.mjs'
import { children, drop, dropClosed, signature, subtree } from './model.mjs'

export function createNodeActions({ tabs, storage, read, change, refresh, jump, guard }) {
  async function changeBranch(request, tree, node) {
    const branch = subtree(tree, node.id),
      members = signature(branch)
    if (request.confirmed !== members) return { confirm: branch.length, members }
    const ids = new Set(branch.map((item) => item.tab))
    if (request.op === 'forgetTree')
      return change((tree) => {
        tree.nodes = tree.nodes.filter((item) => !ids.has(item.tab))
      })
    const parents = new Set(branch.map((item) => item.parent))
    const guarded = branch.filter((item) => parents.has(item.id))
    await Promise.all(guarded.map((item) => guard(item.tab, false)))
    try {
      await tabs.remove([...ids].reverse())
    } finally {
      const live = new Set((await tabs.query({})).map((t) => t.id))
      await change((tree) => {
        dropClosed(tree, new Set([...ids].filter((id) => !live.has(id))))
      })
      await Promise.all(guarded.filter((item) => live.has(item.tab)).map((item) => guard(item.tab, true)))
    }
    return
  }
  return async function applyNodeAction(request) {
    const tree = await read(),
      node = tree.nodes.find((item) => item.id === request.id)
    // Never replay an old click against a replacement tab, even at the same node.
    if (!node || node.tab !== request.tab) return { stale: true }
    if (request.op === 'paint') {
      if (
        !['nodeColor', 'branchColor'].includes(request.field) ||
        (request.color !== null && !/^#[a-f0-9]{6}$/i.test(request.color))
      )
        throw Error('Invalid color.')
      if (request.color) node[request.field] = request.color
      else delete node[request.field]
      await storage.session.set({ tree })
      refresh()
      return
    }
    if (request.op === 'jump') {
      const tab = await tabs.get(node.tab).catch(() => null)
      if (!tab) return { stale: true }
      return jump(tab)
    }
    if (Object.hasOwn(featureNames, request.op)) {
      const options = controls((await storage.local.get('controls')).controls)
      if (!options.enabled[request.op]) throw Error('This action is disabled in Controls.')
    }
    if (request.op === 'closeTree' || request.op === 'forgetTree') return changeBranch(request, tree, node)
    if (request.op === 'close' || request.op === 'forget') {
      const childCount = children(tree, node.id).length
      if (childCount && request.confirmed !== childCount) return { confirm: childCount }
      if (request.op === 'forget')
        return change((tree) => {
          drop(tree, node.tab)
        })
      if (childCount) await guard(node.tab, false)
      try {
        await tabs.remove(node.tab)
      } catch (e) {
        if (childCount) await guard(node.tab, true)
        throw e
      }
      // onRemoved is the only authority for actual closures. Restore after a page veto.
      if (childCount && (await tabs.get(node.tab).catch(() => null))) await guard(node.tab, true)
    }
  }
}
