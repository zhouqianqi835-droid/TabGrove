// Report relative motion so the map and outline can decide how to move.
export function bindPan(view, enabled, onPan) {
  let pan
  view.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 1 || !enabled()) return
      e.preventDefault()
      view.setPointerCapture(e.pointerId)
      pan = { id: e.pointerId, left: e.clientX, top: e.clientY }
      view.classList.add('panning')
    },
    true
  )
  view.addEventListener('pointermove', (e) => {
    if (!pan || e.pointerId !== pan.id) return
    const dx = e.clientX - pan.left,
      dy = e.clientY - pan.top
    onPan(dx, dy)
    pan.left = e.clientX
    pan.top = e.clientY
  })
  view.addEventListener('lostpointercapture', () => {
    pan = null
    view.classList.remove('panning')
  })
  for (const type of ['mousedown', 'auxclick'])
    view.addEventListener(
      type,
      (e) => {
        if (e.button === 1 && enabled()) {
          e.preventDefault()
          e.stopPropagation()
        }
      },
      true
    )
}
