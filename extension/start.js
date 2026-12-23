import {start} from './panel.js'
await start(document,(await chrome.windows.getCurrent()).id)
