export const featureNames = {
  pan: 'Middle-button panning',
  close: 'Close one tab',
  forget: 'Stop tracking one tab',
  closeTree: 'Close subtree',
  forgetTree: 'Stop tracking subtree'
}
export const defaultKeys = { closeTree: 'Alt+Shift+X', forgetTree: 'Alt+Shift+U' }
export function controls(raw = {}) {
  return {
    enabled: { pan: true, close: true, forget: true, closeTree: true, forgetTree: true, ...raw.enabled },
    keys: { ...defaultKeys, ...raw.keys },
    modifier: raw.modifier ?? 'Ctrl+Shift'
  }
}
export function chord(e) {
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta']
    .filter(Boolean)
    .join('+')
}
export function binding(e) {
  const key = e.code?.replace(/^(Key|Digit)/, '')
  if (!key || !/^(?:[A-Z0-9]|Backspace|Delete|F[1-9]|F1[0-2])$/.test(key) || !(e.ctrlKey || e.altKey))
    return ''
  return chord(e) + '+' + key
}
export function actionFor(op, event, options) {
  const mods = chord(event)
  if (!mods) return options.enabled[op] ? op : null
  const tree = op + 'Tree'
  return mods === options.modifier && options.enabled[tree] ? tree : null
}
