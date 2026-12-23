import { el, button } from '../shared/dom.mjs'

const features = {
  auto: {
    title: 'Auto-adjust sidebar',
    description:
      'Fit the active tree in this window. Left and Right can resize. Detail drops only when needed.'
  },
  lock: {
    title: 'Lock sidebar width',
    description:
      'Freeze Left or Right width, including automatic resizing. Your browser controls Native width.'
  }
}
const scopes = [
  ['global', 'Global default', 'For tabs without another rule.'],
  ['children', 'Inheritance default', 'For new child tabs opened from this tab.'],
  ['page', 'Choice on this page', 'Overrides both defaults for this tab.']
]

export function createSidebarControls({ $, getState, send, notice, refresh, embedded, isMap }) {
  const dialog = $('sidebarRules')
  const choices = $('ruleChoices')
  let selected,
    openedFor,
    busy = false
  function showRules() {
    const { current, sidebarPrefs: prefs } = getState()
    if (current !== openedFor) return dialog.close()
    $('ruleHeading').textContent = features[selected].title
    $('ruleDescription').textContent = features[selected].description
    for (const group of choices.children) {
      const scope = group.dataset.scope
      const value =
        scope === 'global' ? (prefs.defaults[selected] ?? false) : (prefs[scope]?.[selected] ?? null)
      for (const item of group.querySelectorAll('button')) {
        item.setAttribute('aria-pressed', item.dataset.value === String(value))
        item.disabled = busy
      }
    }
    const source =
      prefs.page?.[selected] != null
        ? 'this page'
        : prefs.inherited?.[selected] != null
          ? 'inherited from parent'
          : 'global default'
    $('ruleCurrent').textContent = 'Now ' + (prefs.values[selected] ? 'on' : 'off') + ' · ' + source
  }
  async function change(name, scope, value) {
    if (busy) return
    busy = true
    const { browser: win, current: tab } = getState()
    try {
      const prefs = await send('sidebarPreference', { name, scope, value, win, tab })
      if (getState().current === tab) {
        getState().sidebarPrefs = prefs
        update()
        if (name === 'lock' && scope === 'page' && value && !embedded && !isMap)
          notice('Width lock applies to Left and Right. The browser controls Native width.')
      }
    } catch (error) {
      notice(error.message)
    } finally {
      busy = false
      refresh()
      if (dialog.open) showRules()
    }
  }
  for (const [scope, title, help] of scopes) {
    const group = el('section', 'ruleGroup')
    group.dataset.scope = scope
    group.append(el('strong', '', title), el('p', '', help))
    const options = el('section', 'ruleOptions')
    options.setAttribute('role', 'group')
    options.setAttribute('aria-label', title)
    for (const value of scope === 'global' ? [true, false] : [true, false, null]) {
      const label = value === null ? 'Default' : value ? 'On' : 'Off'
      const item = button('', label, label, () => change(selected, scope, value))
      item.dataset.value = String(value)
      options.append(item)
    }
    group.append(options)
    choices.append(group)
  }
  $('ruleDone').onclick = () => dialog.close()
  for (const [name, { title }] of Object.entries(features)) {
    const control = $(name + 'Sidebar')
    control.onclick = () => change(name, 'page', !getState().sidebarPrefs.values[name])
    control.oncontextmenu = (event) => {
      event.preventDefault()
      selected = name
      openedFor = getState().current
      showRules()
      dialog.showModal()
    }
    control.title = title + ' · Right-click for defaults'
  }
  function update() {
    const { current, sidebarPrefs } = getState()
    for (const [name, { title }] of Object.entries(features)) {
      const control = $(name + 'Sidebar')
      control.disabled = current == null
      const enabled = sidebarPrefs.values[name]
      control.setAttribute('aria-pressed', enabled)
      control.title =
        title +
        (name === 'lock' ? ' (Left or Right only)' : '') +
        ' · ' +
        (enabled ? 'On' : 'Off') +
        ' · Right-click for defaults'
    }
    if (dialog.open) showRules()
  }
  return { update }
}
