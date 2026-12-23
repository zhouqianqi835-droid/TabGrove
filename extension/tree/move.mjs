import { bindTreeDrag } from '../shared/drag.mjs'
import { subtree } from './model.mjs'

// Grips move whole trees. Dragging a title or dot changes the branch's parent.
// The drop strip sits outside the scroll viewport so it cannot cover a target.
export function bindBranchMoves({ $, view, getState, arrange }) {
  const strip = $('dropRoot')
  return bindTreeDrag(
    view,
    ({ target, x }) => {
      const tree = getState()
      const index = new Map(tree.nodes.map((node) => [node.id, node]))
      const row = target.closest('.row')
      const source = index.get(Number(row.dataset.id))
      if (!source) return
      const blocked = new Set(subtree(tree, source.id).map((node) => node.id))
      const root = view.getRootNode()
      const box = view.getBoundingClientRect()
      const label = source.parent === null ? 'Drop on a tab' : 'Drop here to detach'
      strip.textContent = box.width < 155 ? (source.parent === null ? '↳' : '↗') : label
      strip.style.left = box.left + 'px'
      strip.style.width = box.width + 'px'
      strip.style.top = Math.max(0, box.top - 36) + 'px'
      strip.hidden = false
      row.classList.add('movingBranch')
      let hovered, destination, pointerX, pointerY
      function highlight() {
        hovered?.classList.remove('dropTarget', 'dropBlocked')
        const under = root.elementFromPoint(pointerX, pointerY)
        destination = undefined
        if (under === strip && source.parent !== null) {
          destination = null
          hovered = strip
        } else {
          hovered = under?.closest('.row')
          if (hovered && view.contains(hovered)) {
            const node = index.get(Number(hovered.dataset.id))
            if (node && !blocked.has(node.id) && node.id !== source.parent) destination = node
          }
        }
        hovered?.classList.add(destination === undefined ? 'dropBlocked' : 'dropTarget')
      }
      return {
        move(dx, dy, clientY) {
          pointerX = x + dx
          pointerY = clientY
          highlight()
        },
        cancel() {
          strip.hidden = true
          row.classList.remove('movingBranch')
          hovered?.classList.remove('dropTarget', 'dropBlocked')
        },
        finish() {
          if (destination !== undefined)
            arrange({
              action: 'reparent',
              id: source.id,
              tab: source.tab,
              parent: source.parent,
              target: destination?.id ?? null,
              targetTab: destination?.tab
            })
        }
      }
    },
    false
  )
}
