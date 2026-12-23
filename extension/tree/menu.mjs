import { el, button, pathText } from '../shared/dom.mjs'
import { actionFor } from '../shortcuts/bindings.mjs'

export function createNodeMenu({ $, act, send, notice, getOptions, getStyles, arrange, folded, toggle }) {
  const menu = $('nodeMenu')
  let menuId

  function nodeActions(node, childCount) {
    const styles = getStyles(),
      options = getOptions()
    menuId = node.id
    $('nodeTitle').textContent = node.label || node.title
    $('nodeInfo').textContent = [
      node.active ? 'Active in this window' : '',
      node.orphan ? 'Orphan' : '',
      pathText(node.url)
    ]
      .filter(Boolean)
      .join(' · ')
    const run = (op) => () => {
      menu.close()
      act(op, node)
    }
    $('visit').onclick = run('jump')
    $('detachBranch').hidden = !arrange || node.parent === null
    $('detachBranch').onclick = () => {
      menu.close()
      arrange({ action: 'reparent', id: node.id, tab: node.tab, parent: node.parent, target: null })
    }
    for (const [id, op] of Object.entries({
      detach: 'forget',
      remove: 'close',
      detachTree: 'forgetTree',
      removeTree: 'closeTree'
    })) {
      const b = $(id)
      b.hidden = !options.enabled[op]
      b.onclick = (e) => {
        const action = op.endsWith('Tree') ? op : actionFor(op, e, options)
        if (action) run(action)()
      }
    }
    if (!menu.open) {
      $('paint').replaceChildren()
      for (const [field, text] of [
        ['nodeColor', 'This node'],
        ['branchColor', 'Whole branch']
      ]) {
        const label = el('label', 'swatch', text)
        const input = el('input')
        input.type = 'color'
        input.id = field
        input.value = field === 'nodeColor' ? styles.get(node.id).node : styles.get(node.id).line
        const update = (color) =>
          send('paint', { tab: node.tab, id: node.id, field, color }).catch((e) => notice(e.message))
        input.onchange = () => update(input.value)
        label.append(input)
        const group = el('section', 'paintRow')
        group.append(
          label,
          button('plain', 'Reset', 'Reset ' + text.toLowerCase(), async () => {
            await update(null)
            menu.close()
          })
        )
        $('paint').append(group)
      }
    }
    $('toggleBranch').hidden = !childCount
    $('toggleBranch').textContent = folded.has(node.id) ? 'Expand branch' : 'Collapse branch'
    $('toggleBranch').onclick = () => {
      menu.close()
      toggle(node.id)
    }
    if (!menu.open) menu.showModal()
  }
  $('dismiss').onclick = () => menu.close()
  menu.onclick = (e) => {
    if (e.target === menu) {
      const r = menu.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) menu.close()
    }
  }
  return {
    open: nodeActions,
    selectedNode: () => menuId,
    refresh(nodes, kids) {
      if (menu.open) {
        const node = nodes.find((node) => node.id === menuId)
        if (node) nodeActions(node, kids.get(node.id)?.length)
        else menu.close()
      }
    }
  }
}
