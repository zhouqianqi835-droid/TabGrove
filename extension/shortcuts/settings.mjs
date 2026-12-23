import { el, button } from '../shared/dom.mjs'
import { controls, featureNames, defaultKeys, binding } from './bindings.mjs'
export function createShortcuts({
  api,
  $,
  root,
  getState,
  surface,
  selectedNode,
  act,
  send,
  notice,
  initial,
  firefox
}) {
  const settings = $('settings'),
    menu = $('nodeMenu')
  let options = controls(initial)
  let recording,
    commands = []

  const saveOptions = () => api.storage.local.set({ controls: options }).catch((e) => notice(e.message))
  function setShortcut(op, key) {
    options.keys[op] = key
    recording = null
    $('keyFeedback').textContent = key
      ? 'Shortcut saved.'
      : 'Shortcut cleared. Feature settings are unchanged.'
    saveOptions()
    showControls()
  }
  function showControls() {
    $('features').replaceChildren()
    for (const [op, title] of Object.entries(featureNames)) {
      const label = el('label', '', title),
        toggle = el('input')
      toggle.type = 'checkbox'
      toggle.id = 'enable-' + op
      toggle.checked = options.enabled[op]
      toggle.onchange = () => {
        options.enabled[op] = toggle.checked
        saveOptions()
      }
      label.append(toggle)
      $('features').append(label)
    }
    $('mods').value = options.modifier
    $('keyList').replaceChildren()
    for (const op of Object.keys(defaultKeys)) {
      const label = el('div', 'keyRow', featureNames[op])
      const b = button(
        '',
        recording === op ? 'Press keys…' : options.keys[op] || 'No shortcut',
        'Change ' + featureNames[op],
        () => {
          $('keyFeedback').textContent = ''
          recording = op
          showControls()
          $('bind-' + op).focus()
        }
      )
      b.id = 'bind-' + op
      const clear = button('', 'Clear', 'Clear shortcut for ' + featureNames[op], () => setShortcut(op, ''))
      clear.id = 'clear-' + op
      clear.disabled = !options.keys[op] && recording !== op
      const group = el('span')
      group.append(b, clear)
      label.append(group)
      $('keyList').append(label)
    }
    $('commandList').replaceChildren()
    for (const c of commands.filter((c) => ['map', 'sidebar', 'track'].includes(c.name))) {
      const line = el('label', '', { map: 'Open map', sidebar: 'Sidebar', track: 'Track tab' }[c.name])
      line.append(el('b', '', c.shortcut || 'No shortcut'))
      $('commandList').append(line)
    }
  }
  $('controlsButton').onclick = async () => {
    settings.close()
    $('controls').showModal()
    $('keyFeedback').textContent = ''
    showControls()
    try {
      commands = await send('commands')
    } catch (e) {
      $('keyFeedback').textContent = e.message
    }
    showControls()
  }
  $('exitControls').onclick = () => $('controls').close()
  $('controls').onclose = () => {
    recording = null
  }
  $('mods').onchange = () => {
    options.modifier = $('mods').value
    saveOptions()
  }
  $('defaults').onclick = () => {
    $('keyFeedback').textContent = 'Default shortcuts restored. Feature settings are unchanged.'
    recording = null
    options.keys = { ...defaultKeys }
    options.modifier = 'Ctrl+Shift'
    saveOptions()
    showControls()
  }
  $('manageKeys').onclick = () =>
    send('shortcuts', { win: getState()?.browser }).catch(
      () =>
        ($('keyFeedback').textContent = firefox
          ? 'Open about:addons and choose Manage Extension Shortcuts from the gear menu.'
          : 'Open the extension shortcut editor in your browser.')
    )
  function hotkey(e) {
    const state = getState()
    if (!e.isTrusted || e.repeat) return
    if ($('controls').open && recording) {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        recording = null
        showControls()
        return
      }
      const key = binding(e)
      if (!key && e.key !== 'Backspace') return
      if (
        key &&
        (commands.some((c) => c.shortcut === key) ||
          Object.entries(options.keys).some(([k, v]) => k !== recording && v === key))
      ) {
        $('keyFeedback').textContent = 'That shortcut is already assigned.'
        return
      }
      setShortcut(recording, key)
      return
    }
    if (
      !state ||
      $('controls').open ||
      $('sidebarRules').open ||
      settings.open ||
      $('confirm').open ||
      e.target.matches?.('input,select,textarea')
    )
      return
    const op = Object.keys(defaultKeys).find(
      (k) => options.enabled[k] && options.keys[k] && options.keys[k] === binding(e)
    )
    if (!op) return
    const id = menu.open
      ? selectedNode()
      : Number(
          root.activeElement?.closest('.row')?.dataset.id || surface.querySelector('.row:hover')?.dataset.id
        )
    const node = state.nodes.find((node) => node.id === id)
    if (!node) return
    e.preventDefault()
    e.stopPropagation()
    if (menu.open) menu.close()
    act(op, node)
  }
  root.addEventListener('keydown', hotkey, true)

  return {
    get options() {
      return options
    },
    update(value) {
      options = controls(value)
      if ($('confirm').open) $('confirm').close()
      showControls()
    },
    dispose() {
      root.removeEventListener('keydown', hotkey, true)
    }
  }
}
