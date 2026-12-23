import { bindTreeDrag } from '../shared/drag.mjs'
import { button, el } from '../shared/dom.mjs'

// The grip is also the divider between trees. Only root IDs cross the worker boundary.
export function createReorder(view, arrange) {
  const groups = new Map()
  const save = (root, before) => arrange({ id: root.id, tab: root.tab, before })
  const cancel = bindTreeDrag(view, ({ tree }) => {
    if (groups.size < 2) return
    const moving = groups.get(tree)
    const others = [...groups.values()].filter((group) => group !== moving)
    const bounds = view.getBoundingClientRect()
    const origin = view.scrollTop
    let pointer,
      speed = 0,
      frame,
      before
    moving.element.classList.add('floating')
    function paint() {
      const offset = view.scrollTop - origin
      moving.element.style.transform = 'translateY(' + (pointer - startY + offset) + 'px)'
      const next = others.find((group) => {
        const rect = group.element.getBoundingClientRect()
        return pointer < rect.top + rect.height / 2
      })
      before = next?.root.id ?? null
      for (const group of others) {
        group.element.classList.toggle('insertBefore', group === next)
        group.element.classList.toggle('insertAfter', !next && group === others.at(-1))
      }
    }
    function scroll() {
      frame = null
      if (!speed) return
      const previous = view.scrollTop
      view.scrollTop += speed
      if (view.scrollTop !== previous) {
        paint()
        frame = requestAnimationFrame(scroll)
      }
    }
    let startY
    return {
      move(dx, dy, clientY) {
        pointer = clientY
        startY = clientY - dy
        speed = pointer < bounds.top + 25 ? -9 : pointer > bounds.bottom - 25 ? 9 : 0
        if (speed && !frame) frame = requestAnimationFrame(scroll)
        paint()
      },
      cancel() {
        cancelAnimationFrame(frame)
        moving.element.style.transform = ''
        for (const group of groups.values())
          group.element.classList.remove('floating', 'insertBefore', 'insertAfter')
      },
      finish() {
        save(moving.root, before)
      }
    }
  })
  function create(root, count, multiple, line) {
    const element = el('section', 'outlineTree')
    element.dataset.tree = root.id
    groups.set(root.id, { element, root })
    if (multiple) {
      const grip = button('treeGrip', '', 'Drag to move this tree · Arrow keys to reorder', null)
      grip.style.setProperty('--treeLine', line)
      grip.append(
        el('span', 'handle', '⠿'),
        el('span', 'treeName', root.label || root.title),
        el('span', 'treeCount', count)
      )
      grip.setAttribute('aria-label', 'Move tree · ' + (root.label || root.title))
      grip.onkeydown = (event) => {
        if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
        event.preventDefault()
        const ids = [...groups.keys()],
          index = ids.indexOf(root.id)
        if (event.key === 'ArrowUp' && index > 0) save(root, ids[index - 1])
        if (event.key === 'ArrowDown' && index < ids.length - 1) save(root, ids[index + 2] ?? null)
      }
      element.append(grip)
    }
    return element
  }
  return {
    create,
    reset() {
      cancel()
      groups.clear()
    },
    cancel
  }
}
