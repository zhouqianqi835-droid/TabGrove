// A click still activates a node. Capture the pointer only once it moves far
// enough to be a drag, and cancel the preview if the tree is refreshed.
export function bindTreeDrag(view, start, grip = true) {
  let press, preview
  const cancel = () => {
    const previous = press
    press = null
    preview?.cancel()
    preview = null
    if (previous && view.hasPointerCapture(previous.pointer)) view.releasePointerCapture(previous.pointer)
    view.classList.remove('movingTree')
  }
  view.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return
    const target = event.target.closest('.treeGrip,.row .jump,.row .node')
    if (!target || target.matches('.treeGrip') !== grip) return
    const tree = target.closest('[data-tree]')
    if (!tree) return
    press = {
      target,
      tree: Number(tree.dataset.tree),
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY
    }
  })
  view.addEventListener('pointermove', (event) => {
    if (!press || press.pointer !== event.pointerId) return
    if (!(event.buttons & 1)) return cancel()
    const dx = event.clientX - press.x,
      dy = event.clientY - press.y
    if (!preview) {
      if (Math.hypot(dx, dy) < 5) return
      preview = start(press)
      if (!preview) return cancel()
      view.setPointerCapture(press.pointer)
      view.classList.add('movingTree')
    }
    preview.move(dx, dy, event.clientY)
  })
  view.addEventListener('pointerup', (event) => {
    if (press?.pointer !== event.pointerId) return
    const finish = preview?.finish
    cancel()
    finish?.()
  })
  for (const type of ['lostpointercapture', 'pointercancel'])
    view.addEventListener(type, (event) => {
      if (press?.pointer === event.pointerId) cancel()
    })
  view.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') cancel()
  })
  return cancel
}
