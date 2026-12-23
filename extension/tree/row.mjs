import { button, el, pathText } from '../shared/dom.mjs'
import { ink } from '../appearance/colors.mjs'
import { actionFor, featureNames } from '../shortcuts/bindings.mjs'

// Both the outline and the map use this renderer for node clicks and action buttons.
export function createRowRenderer({
  nodes,
  kids,
  styles,
  windows,
  folded,
  nodeActions,
  dots,
  options,
  act,
  notice,
  isMap,
  toggle
}) {
  const hasActive = new Set()
  // Window numbers and tree numbers are independent. Number the current
  // roots in display order, including roots whose descendants are folded.
  const treeNumbers = new Map()
  let rootCount = 0
  for (const node of nodes)
    treeNumbers.set(node.id, node.parent === null ? ++rootCount : treeNumbers.get(node.parent))
  for (const node of nodes.slice().reverse())
    if (node.active || hasActive.has(node.id)) hasActive.add(node.parent)
  return function card(node) {
    const treeLabel = 'Tree ' + treeNumbers.get(node.id)
    const windowLabel = 'Window ' + (windows.indexOf(node.windowId) + 1)
    const row = el(
      'div',
      'row' +
        (node.active ? ' active' : '') +
        (node.focused ? ' focused' : '') +
        (node.orphan ? ' orphan' : '')
    )
    row.dataset.id = node.id
    const style = styles.get(node.id)
    row.style.setProperty('--node', style.node)
    row.style.setProperty('--node-ink', ink(style.node))
    row.style.setProperty('--branch', style.line)
    row.classList.toggle('customNode', Boolean(node.nodeColor || style.branch))
    const childCount = kids.get(node.id)?.length || 0,
      closed = folded.has(node.id)
    row.oncontextmenu = (e) => {
      e.preventDefault()
      nodeActions(node, childCount)
    }
    if (dots) {
      const info = [
        node.label,
        node.title,
        treeLabel,
        windowLabel,
        node.active ? 'Active' : '',
        node.orphan ? 'Orphan' : ''
      ]
        .filter(Boolean)
        .join(' · ')
      const dot = button(
        'node',
        closed ? '+' : '',
        info +
          ' · Click to go to tab · Right-click for actions' +
          (isMap ? ' · Drag onto a tab to move branch' : ''),
        () => act('jump', node)
      )
      if (closed && hasActive.has(node.id)) row.classList.add('containsActive')
      row.append(dot)
      return row
    }
    const fold = button(
      'fold',
      childCount ? (closed ? '▸' : '▾') : '•',
      childCount ? (closed ? 'Expand branch' : 'Collapse branch') : 'Leaf',
      () => toggle(node.id)
    )
    fold.disabled = !childCount
    if (childCount) fold.setAttribute('aria-expanded', !closed)
    const go = button('jump', '', [node.label, node.title, node.url].filter(Boolean).join('\n'), () =>
      act('jump', node)
    )
    if (isMap) go.title += '\nDrag onto another tab to move this branch'
    go.append(el('span', 'title', node.label || node.title))
    if (isMap) go.append(el('span', 'url', node.label ? node.title : pathText(node.url)))
    const tags = el('span', 'tagline')
    if (node.active) tags.append(el('span', 'dot'))
    tags.append(treeLabel + ' · ' + windowLabel + (node.active ? ' active' : ''))
    if (childCount) {
      const countLabel = childCount + (childCount === 1 ? ' child' : ' children')
      tags.append(' · ' + countLabel + (closed && hasActive.has(node.id) ? ' • active inside' : ''))
    }
    if (node.orphan) tags.append(el('span', 'orphanText', '◇ Orphan'))
    go.append(tags)
    const actions = el('div', 'actions')
    for (const [op, symbol, title] of [
      ['forget', '−', 'Stop tracking, keep tab open'],
      ['close', '×', 'Close tab']
    ]) {
      if (!options.enabled[op]) continue
      const hint =
        options.modifier && options.enabled[op + 'Tree']
          ? ' · ' + options.modifier + ' + click: ' + featureNames[op + 'Tree']
          : ''
      actions.append(
        button(op, symbol, title + hint, (e) => {
          const action = actionFor(op, e, options)
          if (action) act(action, node)
          else notice('This modified action is off. Check Controls & shortcuts.')
        })
      )
    }
    row.append(fold, go, actions)
    return row
  }
}
