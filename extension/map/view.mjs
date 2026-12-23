import { bindTreeDrag } from '../shared/drag.mjs'
import { layout, level } from './layout.mjs'
export function createMap({ $, view, surface, folded, render, findActive, notice, arrange }) {
  let scene,
    initialized = false

  let x = 30,
    y = 30,
    z = 1,
    drag
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      notice('Use F11 for full screen.')
    }
  }
  document.onfullscreenchange = () =>
    ($('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen')
  const groups = new Map()
  const cancelDrag = bindTreeDrag(view, ({ tree }) => {
    const { group, root } = groups.get(tree)
    const original = root.mapOffset ?? { x: 0, y: 0 }
    let x, y
    group.classList.add('raised')
    return {
      move(dx, dy) {
        x = dx / z
        y = dy / z
        group.style.transform = 'translate(' + x + 'px,' + y + 'px)'
      },
      cancel() {
        group.style.transform = ''
        group.classList.remove('raised')
      },
      finish() {
        group.style.transform = 'translate(' + x + 'px,' + y + 'px)'
        arrange({ id: root.id, tab: root.tab, x: original.x + x, y: original.y + y })
      }
    }
  })
  function draw({ nodes, styles, card, mode }) {
    cancelDrag()
    groups.clear()
    const cards = new Map()
    const ns = 'http://www.w3.org/2000/svg'
    const fragment = document.createDocumentFragment()
    const owners = new Map()
    const dims =
      mode === 'nodes'
        ? { cardWidth: 40, cardHeight: 40, gapX: 96, gapY: 40 }
        : { cardWidth: 320, cardHeight: mode === 'titles' ? 72 : 98, gapX: 56, gapY: 24 }
    const heights = new Map()
    const hidden = new Set()
    for (const node of nodes) {
      if (folded.has(node.parent) || hidden.has(node.parent)) {
        hidden.add(node.id)
        continue
      }
      const row = card(node)
      row.style.width = dims.cardWidth + 'px'
      cards.set(node.id, row)
      let owner = owners.get(node.parent)
      if (!owner) {
        const group = document.createElement('div')
        group.className = 'mapTree'
        group.dataset.tree = node.id
        const links = document.createElementNS(ns, 'svg')
        links.classList.add('links')
        group.append(links)
        fragment.append(group)
        owner = { group, links, root: node }
        groups.set(node.id, owner)
      }
      owners.set(node.id, owner)
      owner.group.append(row)
      if (node.parent === null) {
        const grip = document.createElement('button')
        grip.className = 'treeGrip'
        grip.title = 'Drag this tree · Double-click to restore its position'
        grip.setAttribute('aria-label', 'Move tree · ' + (node.label || node.title))
        grip.textContent = '⠿'
        grip.ondblclick = () => arrange({ id: node.id, tab: node.tab, x: 0, y: 0 })
        grip.onkeydown = (event) => {
          const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
          const step = steps[event.key]
          if (!step) return
          event.preventDefault()
          const offset = node.mapOffset ?? { x: 0, y: 0 }
          arrange({
            id: node.id,
            tab: node.tab,
            x: offset.x + (step[0] * 32) / z,
            y: offset.y + (step[1] * 32) / z
          })
        }
        row.append(grip)
      }
    }
    surface.replaceChildren(fragment)
    if (mode === 'detail') for (const [id, row] of cards) heights.set(id, row.offsetHeight)
    scene = layout(nodes, folded, { ...dims, heights })
    for (const [a, b] of scene.edges) {
      const p = scene.points.get(a),
        q = scene.points.get(b),
        path = document.createElementNS(ns, 'path')
      const mid = (p.x + p.w + q.x) / 2,
        start = p.y + p.h / 2,
        end = q.y + q.h / 2
      path.setAttribute(
        'd',
        'M' +
          (p.x + p.w) +
          ' ' +
          start +
          ' C' +
          mid +
          ' ' +
          start +
          ' ' +
          mid +
          ' ' +
          end +
          ' ' +
          q.x +
          ' ' +
          end
      )
      path.setAttribute('fill', 'none')
      path.setAttribute('stroke', styles.get(b).line)
      path.setAttribute('stroke-width', '2')
      path.setAttribute('vector-effect', 'non-scaling-stroke')
      owners.get(a).links.append(path)
    }
    for (const [id, row] of cards) {
      const p = scene.points.get(id)
      row.style.left = p.x + 'px'
      row.style.top = p.y + 'px'
    }
    if (!nodes.length) initialized = false
    else if (!initialized) {
      initialized = true
      fit()
      return
    }
    transform()
  }
  function transform() {
    surface.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')'
    surface.style.setProperty('--marker', z < 0.2 ? 8 / z + 'px' : '0px')
    view.style.backgroundPosition = x + 'px ' + y + 'px'
    $('scale').textContent = (z < 0.1 ? (z * 100).toFixed(1) : Math.round(z * 100)) + '%'
  }
  function fit() {
    if (!scene?.width) return
    const space = () =>
      Math.min((view.clientWidth - 60) / scene.width, (view.clientHeight - 60) / scene.height)
    if (view.dataset.level !== 'titles') {
      z = 1
      render()
    }
    z = Math.min(1, space())
    if (z < 0.75) {
      z = 0.55
      render()
      z = Math.max(0.001, Math.min(0.65, space()))
    }
    x = (view.clientWidth - scene.width * z) / 2 - scene.left * z
    y = (view.clientHeight - scene.height * z) / 2 - scene.top * z
    transform()
  }
  function zoom(factor, cx = view.clientWidth / 2, cy = view.clientHeight / 2) {
    const next = Math.max(0.001, Math.min(2.5, Math.round(z * factor * 10000) / 10000))
    const wx = (cx - x) / z,
      wy = (cy - y) / z
    if (level(next) !== level(z) && scene?.points.size) {
      // Keep the nearest node anchored while cards change size and spacing.
      let anchor,
        dist = Infinity
      for (const [id, p] of scene.points) {
        const dx = p.x + p.w / 2 - wx,
          dy = p.y + p.h / 2 - wy
        if (dx * dx + dy * dy < dist) {
          dist = dx * dx + dy * dy
          anchor = { id, dx: dx * z, dy: dy * z }
        }
      }
      z = next
      render()
      const p = scene.points.get(anchor.id)
      x = cx + anchor.dx - (p.x + p.w / 2) * z
      y = cy + anchor.dy - (p.y + p.h / 2) * z
    } else {
      x = cx - wx * next
      y = cy - wy * next
      z = next
      if (view.dataset.level !== level(z)) render()
    }
    transform()
  }
  for (const b of $('levels').children)
    b.onclick = () => {
      zoom({ nodes: 0.55, titles: 1, detail: 1.25 }[b.dataset.level] / z)
      if (scene.width * z < view.clientWidth - 60)
        x = (view.clientWidth - scene.width * z) / 2 - scene.left * z
      if (scene.height * z < view.clientHeight - 60)
        y = (view.clientHeight - scene.height * z) / 2 - scene.top * z
      transform()
    }
  $('locate').onclick = () => {
    const node = findActive()
    if (!node) return
    z = Math.max(0.55, z)
    render()
    const p = scene.points.get(node.id)
    x = view.clientWidth / 2 - (p.x + p.w / 2) * z
    y = view.clientHeight / 2 - (p.y + p.h / 2) * z
    transform()
    surface.querySelector('[data-id="' + node.id + '"] :is(.jump,.node)')?.focus({ preventScroll: true })
  }
  $('in').onclick = () => zoom(1.2)
  $('out').onclick = () => zoom(1 / 1.2)
  $('fit').onclick = fit
  view.onpointerdown = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return
    drag = { x: e.clientX - x, y: e.clientY - y }
    view.setPointerCapture(e.pointerId)
    view.classList.add('dragging')
  }
  view.onpointermove = (e) => {
    if (drag) {
      x = e.clientX - drag.x
      y = e.clientY - drag.y
      transform()
    }
  }
  view.onlostpointercapture = () => {
    drag = null
    view.classList.remove('dragging')
  }
  view.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (view.classList.contains('movingTree')) return
      const box = view.getBoundingClientRect()
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - box.left, e.clientY - box.top)
    },
    { passive: false }
  )
  view.ondblclick = (e) => {
    if (!e.target.closest('button')) fit()
  }

  return {
    get mode() {
      return level(z)
    },
    draw,
    fit,
    pan(dx, dy) {
      x += dx
      y += dy
      transform()
    }
  }
}
