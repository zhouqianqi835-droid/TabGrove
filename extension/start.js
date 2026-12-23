const api=globalThis.browser ?? globalThis.chrome
import {start} from './panel.js'
const win=(await api.windows.getCurrent()).id
if(api.sidebarAction && location.search!=='?map'){
  // Opening TabGrove via Firefox's sidebar menu also replaces any in-page view.
  await api.runtime.sendMessage({op:'undock',win})
}
await start(document,win)
