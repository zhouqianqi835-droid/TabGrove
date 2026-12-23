import { createAutoFit } from './fit.mjs'
import { outline } from './layout.mjs'
import { createReorder } from './reorder.mjs'

export function createOutline({
  api,
  $,
  container,
  view,
  surface,
  folded,
  render,
  findActive,
  initial,
  rail,
  arrange
}) {
  const isNarrow = () => container.clientWidth < 186
  let density = initial ?? 1

  const reorder = createReorder(view, arrange)
  const fit = createAutoFit({ view, rail, folded })
  const detail = () => (isNarrow() ? 0 : fit.density(density))
  let width, height
  const observer = new ResizeObserver(() => {
    const heightChanged = height !== container.clientHeight
    height = container.clientHeight
    if (heightChanged || (!rail && width !== container.clientWidth)) fit.invalidate()
    if (heightChanged || width !== container.clientWidth) {
      width = container.clientWidth
      render()
    }
  })
  observer.observe(container)
  function changeDensity(value) {
    fit.invalidate()
    density = Math.min(2, Math.max(0, value))
    api.storage.local.set({ density })
    render()
  }
  $('less').onclick = () => changeDensity(detail() - 1)
  $('more').onclick = () => changeDensity(detail() + 1)
  $('densityLabel').onclick = () => changeDensity((detail() + 1) % 3)
  $('here').onclick = () => {
    const node = findActive()
    if (!node) return
    render()
    const row = surface.querySelector('[data-id="' + node.id + '"]')
    view.scrollTop =
      row.parentElement.offsetTop + row.offsetTop - view.clientHeight / 2 + row.offsetHeight / 2
    row.querySelector('.node,.jump').focus({ preventScroll: true })
  }
  view.addEventListener(
    'wheel',
    (e) => {
      if (!e.altKey) return
      e.preventDefault()
      changeDensity(detail() - Math.sign(e.deltaY))
    },
    { passive: false }
  )

  function draw({ nodes, dots, tracked, card, styles, focused }) {
    reorder.reset()
    const narrow = isNarrow()
    $('map').setAttribute('aria-label', 'Open tree map')
    $('track').setAttribute('aria-label', tracked ? 'Tracking this tab' : 'Track this tab')
    container.dataset.density = dots ? 'nodes' : detail() === 1 ? 'titles' : 'full'
    container.classList.toggle('slim', narrow)
    $('densityLabel').textContent = dots ? 'Nodes' : detail() === 1 ? 'Titles' : 'Full titles'
    $('less').disabled = dots
    $('more').disabled = narrow || detail() === 2
    $('here').disabled = !nodes.some((node) => node.active)
    const budget = Math.max(0, view.clientWidth - (dots ? 42 : 184))
    const list = document.createDocumentFragment()
    const visible = outline(nodes, folded)
    const groups = []
    const multiple = nodes.filter((node) => node.parent === null).length > 1
    let group
    for (const { node, depth, indent } of visible) {
      if (!depth) {
        group = { root: node, entries: [] }
        groups.push(group)
      }
      group.entries.push({ node, depth, indent })
    }
    const rows = new Map()
    for (const { root, entries } of groups) {
      const element = reorder.create(root, entries.length, multiple, styles.get(root.id).line)
      list.append(element)
      for (const { node, depth, indent } of entries) {
        const row = card(node)
        row.style.marginLeft = Math.min(indent * (dots ? 19 : 13), budget) + 'px'
        row.dataset.depth = depth
        row.title = 'Level ' + (depth + 1) + ' · ' + (node.label || node.title)
        if (depth) row.classList.add('linked')
        rows.set(node.id, row)
        element.append(row)
      }
    }
    // Keep the old scroll range until the new rows are ready. Reading the
    // viewport with an empty surface would clamp scrollTop back to zero.
    surface.replaceChildren(list)
    if (fit.afterDraw(rows, detail())) return render()
    const positions = new Map()
    const ns = 'http://www.w3.org/2000/svg'
    const layers = new Map()
    for (const row of rows.values()) {
      const id = Number(row.dataset.id)
      positions.set(id, { x: row.offsetLeft + 13, y: row.offsetTop, h: row.offsetHeight })
    }
    for (const { node } of visible) {
      const a = positions.get(node.parent),
        b = positions.get(node.id)
      if (!a) continue
      const group = rows.get(node.id).parentElement
      let lines = layers.get(group)
      if (!lines) {
        lines = document.createElementNS(ns, 'svg')
        lines.classList.add('stems')
        layers.set(group, lines)
      }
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
    for (const [group, lines] of layers) group.prepend(lines)
    if (focused)
      surface.querySelector('[data-id="' + focused + '"] :is(.node,.jump)')?.focus({ preventScroll: true })
  }
  return {
    prepare: (state) => fit.prepare(state, density),
    refocus: fit.invalidate,
    get mode() {
      return ['nodes', 'titles', 'detail'][detail()]
    },
    setDensity(value) {
      fit.invalidate()
      density = value ?? 1
    },
    draw,
    pan(_dx, dy) {
      view.scrollTop -= dy
    },
    dispose() {
      reorder.cancel()
      observer.disconnect()
    }
  }
}
