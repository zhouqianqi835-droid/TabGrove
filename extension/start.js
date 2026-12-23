const api = globalThis.browser ?? globalThis.chrome
import { start } from './panel.js'
const win = (await api.windows.getCurrent()).id
if (location.search !== '?map') {
  // Opening TabGrove via the browser's sidebar menu replaces any in-page view.
  await api.runtime.sendMessage({ op: 'undock', win })
}
await start(document, win)
