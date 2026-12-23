import { el, button } from '../shared/dom.mjs'
import { fields, palettes, palette, ink } from './colors.mjs'
export function createAppearance({ api, $, container, initial, render, notice }) {
  let colors = { ...palette('Grove'), ...initial }
  const settings = $('settings')
  $('version').textContent = 'v' + api.runtime.getManifest().version
  function applyColors() {
    for (const key of Object.keys(fields)) {
      container.style.setProperty('--c-' + key, colors[key])
      $('color-' + key).value = colors[key]
    }
    container.style.setProperty('--active-ink', ink(colors.active))
    for (const item of $('presets').children)
      item.setAttribute(
        'aria-pressed',
        Object.keys(fields).every((k) => colors[k] === palette(item.title)[k])
      )
    render()
  }
  function saveColors(next) {
    colors = next
    applyColors()
    api.storage.local.set({ colors }).catch((e) => notice(e.message))
  }
  for (const [key, title] of Object.entries(fields)) {
    const label = el('label', 'swatch', title),
      input = el('input')
    input.type = 'color'
    input.id = 'color-' + key
    input.oninput = () => saveColors({ ...colors, [key]: input.value })
    label.append(input)
    $('swatches').append(label)
  }
  for (const [name, values] of Object.entries(palettes)) {
    const b = button('', '', name, () => saveColors(palette(name)))
    for (const c of values.slice(0, 3)) {
      const sw = el('i')
      sw.style.background = c
      b.append(sw)
    }
    $('presets').append(b)
  }
  $('appearance').onclick = () => settings.showModal()
  $('done').onclick = () => settings.close()
  $('resetColors').onclick = () => saveColors(palette('Grove'))

  applyColors()
  return {
    get colors() {
      return colors
    },
    update(value) {
      colors = { ...palette('Grove'), ...value }
      applyColors()
    }
  }
}
