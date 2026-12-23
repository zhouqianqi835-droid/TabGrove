import { bindTreeDrag } from '../shared/drag.mjs'
import { button, el } from '../shared/dom.mjs'
import { scrollTarget } from './fit.mjs'

const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const translate = (element, x, y) => {
  element.style.transform = 'translate(' + x + 'px,' + y + 'px)'
}

// The surface moves only in this sidebar. Tree coordinates belong to the session.
// Keep each tree's original slot in the flow so moving one leaves the rest still.
export function createPlane(view, surface, arrange) {
  const groups = new Map()
  let x = 0,
    y = 0,
    left,
    right,
    top,
    bottom
  function lookAt(nextX, nextY) {
    x = nextX
    y = nextY
    translate(surface, -x, -y)
  }
  function home() {
    lookAt(0, 0)
  }
  function pan(dx, dy) {
    if (groups.size) lookAt(x - dx, y - dy)
  }
  function reveal(row) {
    const group = groups.get(Number(row.parentElement.dataset.tree))
    const target = scrollTarget(
      view.clientHeight,
      group.y,
      group.element.offsetHeight,
      row.offsetTop,
      row.offsetHeight
    )
    lookAt(group.x, Math.min(bottom, Math.max(top, target)))
  }
  // Wheels stop at the last tree. Middle-drag can go beyond those bounds.
  function wheel(event) {
    if (event.ctrlKey || event.metaKey) return
    event.preventDefault()
    if (!groups.size || view.classList.contains('movingTree')) return
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.clientHeight : 1
    const horizontal = event.shiftKey && !event.deltaX
    const dx = (horizontal ? event.deltaY : event.deltaX) * unit
    const dy = horizontal ? 0 : event.deltaY * unit
    const step = (value, delta, min, max) =>
      Math.min(Math.max(max, value), Math.max(Math.min(min, value), value + delta))
    lookAt(step(x, dx, left, right), step(y, dy, top, bottom))
  }
  function paint(group, px, py) {
    translate(group.element, px, py - group.slot)
  }
  function save(group, px, py) {
    const { id, tab } = group.root
    group.x = px
    group.y = py
    paint(group, px, py)
    arrange({ id, tab, x: px, y: py })
  }
  const cancel = bindTreeDrag(view, ({ tree }) => {
    const group = groups.get(tree)
    let px, py
    group.element.classList.add('floating')
    return {
      move(dx, dy) {
        px = group.x + dx
        py = group.y + dy
        paint(group, px, py)
      },
      cancel() {
        group.element.classList.remove('floating')
        paint(group, group.x, group.y)
      },
      finish() {
        save(group, px, py)
      }
    }
  })

  function create(root, count, line) {
    const element = el('section', 'outlineTree')
    element.dataset.tree = root.id
    const group = { root, element }
    groups.set(root.id, group)
    const grip = button(
      'treeGrip',
      '',
      'Drag this tree in any direction · Arrow keys to move · Middle-drag to pan',
      null
    )
    grip.style.setProperty('--treeLine', line)
    grip.append(
      el('span', 'handle', '⠿'),
      el('span', 'treeName', root.label || root.title),
      el('span', 'treeCount', count)
    )
    grip.setAttribute('aria-label', 'Move tree · ' + (root.label || root.title))
    grip.onkeydown = (event) => {
      if (event.defaultPrevented || !Object.hasOwn(arrows, event.key)) return
      event.preventDefault()
      const [dx, dy] = arrows[event.key]
      const step = event.shiftKey ? 48 : 12
      save(group, group.x + dx * step, group.y + dy * step)
    }
    element.append(grip)
    return element
  }

  function place() {
    if (!groups.size) return home()
    left = right = top = bottom = 0
    const height = view.clientHeight
    for (const group of groups.values()) {
      group.slot = group.element.offsetTop
      group.x = group.root.sidebarPosition?.x ?? 0
      group.y = group.root.sidebarPosition?.y ?? group.slot
      left = Math.min(left, group.x)
      right = Math.max(right, group.x)
      top = Math.min(top, group.y - 4)
      bottom = Math.max(bottom, group.y + group.element.offsetHeight + 14 - height)
    }
    for (const group of groups.values()) paint(group, group.x, group.y)
  }

  // A clipped surface has no native scrolling. Follow keyboard focus when
  // tabbing between trees, without undoing a drag on focus restoration.
  view.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return
    requestAnimationFrame(() => {
      const target = view.getRootNode().activeElement
      if (!target || !view.contains(target)) return
      const row = target.closest('.row,.treeGrip')
      if (!row) return
      const rect = row.getBoundingClientRect(),
        bounds = view.getBoundingClientRect()
      if (
        rect.top < bounds.top ||
        rect.bottom > bounds.bottom ||
        rect.left < bounds.left ||
        rect.right > bounds.right
      )
        reveal(row)
    })
  })
  // Capture a swipe on the viewport once it moves beyond tap slop, so a
  // swipe starting on a jump or close button cannot also activate it.
  let touch
  view.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' && event.isPrimary && !event.target.closest('.treeGrip'))
      touch = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moving: false }
  })
  view.addEventListener('pointermove', (event) => {
    if (touch?.pointerId !== event.pointerId) return
    const dx = event.clientX - touch.x,
      dy = event.clientY - touch.y
    if (!touch.moving) {
      if (Math.hypot(dx, dy) < 6) return
      view.setPointerCapture(event.pointerId)
      touch.moving = true
    }
    pan(dx, dy)
    touch.x = event.clientX
    touch.y = event.clientY
  })
  for (const type of ['pointercancel', 'pointerup'])
    view.addEventListener(type, (event) => {
      if (touch?.pointerId === event.pointerId) touch = null
    })
  return {
    create,
    place,
    reveal,
    home,
    pan,
    wheel,
    clear() {
      cancel()
      groups.clear()
    }
  }
}
