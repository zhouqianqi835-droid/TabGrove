import { outline } from './layout.mjs'

export function createOutline({ api, $, container, view, surface, folded, render, findActive, initial }) {
  const isNarrow = () => container.clientWidth < 186
  let density = initial ?? 1

  let width
  const observer = new ResizeObserver(() => {
    if (width !== container.clientWidth) {
      width = container.clientWidth
      render()
    }
  })
  observer.observe(container)
  function changeDensity(value) {
    density = Math.min(2, Math.max(0, value))
    api.storage.local.set({ density })
    render()
  }
  $('less').onclick = () => changeDensity(density - 1)
  $('more').onclick = () => changeDensity(density + 1)
  $('densityLabel').onclick = () => changeDensity((density + 1) % 3)
  $('here').onclick = () => {
    const node = findActive()
    if (!node) return
    render()
    const row = surface.querySelector('[data-id="' + node.id + '"]')
    view.scrollTop = row.offsetTop - view.clientHeight / 2 + row.offsetHeight / 2
    row.querySelector('.node,.jump').focus({ preventScroll: true })
  }
  view.addEventListener(
    'wheel',
    (e) => {
      if (!e.altKey) return
      e.preventDefault()
      changeDensity(density - Math.sign(e.deltaY))
    },
    { passive: false }
  )

  function draw({ nodes, dots, tracked, card, styles, focused }) {
    const narrow = isNarrow()
    $('map').setAttribute('aria-label', 'Open tree map')
    $('track').setAttribute('aria-label', tracked ? 'Tracking this tab' : 'Track this tab')
    container.dataset.density = dots ? 'nodes' : density === 1 ? 'titles' : 'full'
    container.classList.toggle('slim', narrow)
    $('densityLabel').textContent = dots ? 'Nodes' : density === 1 ? 'Titles' : 'Full titles'
    $('less').disabled = dots
    $('more').disabled = narrow || density === 2
    $('here').disabled = !nodes.some((node) => node.active)
    const budget = Math.max(0, view.clientWidth - (dots ? 42 : 184))
    const list = document.createDocumentFragment()
    const visible = outline(nodes, folded)
    for (const { node, depth, indent } of visible) {
      const row = card(node)
      row.style.marginLeft = Math.min(indent * (dots ? 19 : 13), budget) + 'px'
      row.dataset.depth = depth
      row.title = 'Level ' + (depth + 1) + ' · ' + (node.label || node.title)
      if (depth) row.classList.add('linked')
      list.append(row)
    }
    surface.append(list)
    const positions = new Map()
    const ns = 'http://www.w3.org/2000/svg'
    const lines = document.createElementNS(ns, 'svg')
    lines.classList.add('stems')
    for (const row of surface.children) {
      const id = Number(row.dataset.id)
      positions.set(id, { x: row.offsetLeft + 13, y: row.offsetTop, h: row.offsetHeight })
    }
    for (const { node } of visible) {
      const a = positions.get(node.parent),
        b = positions.get(node.id)
      if (!a) continue
      const path = document.createElementNS(ns, 'path')
      const start = a.y + a.h - (dots ? 4 : 0)
      path.setAttribute(
        'd',
        a.x === b.x
          ? 'M' + a.x + ' ' + start + 'V' + (b.y + 4)
          : 'M' + a.x + ' ' + start + 'V' + (b.y + b.h / 2 - 4) + 'q0 4 4 4H' + b.x
      )
      path.setAttribute('stroke', styles.get(node.id).line)
      lines.append(path)
    }
    surface.prepend(lines)
    if (focused)
      surface.querySelector('[data-id="' + focused + '"] :is(.node,.jump)')?.focus({ preventScroll: true })
  }
  return {
    get mode() {
      return density === 0 || isNarrow() ? 'nodes' : density === 1 ? 'titles' : 'detail'
    },
    setDensity(value) {
      density = value ?? 1
    },
    draw,
    pan(_dx, dy) {
      view.scrollTop -= dy
    },
    dispose() {
      observer.disconnect()
    }
  }
}
