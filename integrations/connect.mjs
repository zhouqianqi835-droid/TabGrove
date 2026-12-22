// Optional. Run with the path to an unpacked Open Anyway 0.2.1 extension
// and its current browser extension ID. Back up that folder before running.
import {readFileSync as read,writeFileSync as write,copyFileSync} from 'node:fs'
import {resolve} from 'node:path'
const [dir,id]=process.argv.slice(2)
if (!dir || !/^[a-p]{32}$/.test(id||'')) throw Error('Usage: node integrations/connect.mjs <folder> <Open-Anyway-ID>')
const oa=file=>resolve(dir,file)
const manifest=new URL('../extension/manifest.json',import.meta.url)
const conf=JSON.parse(read(manifest,'utf8'))
const peer=JSON.parse(read(oa('manifest.json'),'utf8'))
if(!peer.name.startsWith('Open Anyway') || peer.version!=='0.2.1') throw Error('Expected Open Anyway 0.2.1.')
let bg=read(oa('background.js'),'utf8'), content=read(oa('content.js'),'utf8')
function insert(src,needle,addition){
  if(src.includes(addition)) return src
  if(src.split(needle).length!==2) throw Error('Unexpected source near '+needle)
  return src.replace(needle,needle+'\n'+addition)
}
bg=insert(bg,"import { Clicker } from './clicker.js';","import { reportBranch } from './tabgrove.js';")
bg=insert(bg,'await clicker.protect(description.frameKey, token);','    await reportBranch(tabId, copy.id, description.label);')
bg=insert(bg,'const copy = await keepSourceCopy(tab);','    await reportBranch(tabId, copy.id);')
if(!content.includes('return { token, frameKey, label };')){
  const needle='return { token, frameKey };'
  if(content.split(needle).length!==2) throw Error('Unexpected target description')
  content=content.replace(needle,[
    'const item = target.element.closest(\'button,a,[role="button"],[role="link"]\') || target.element;',
    "    const label = (item.getAttribute('aria-label') || item.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 72);",
    '    return { token, frameKey, label };'
  ].join('\n'))
}
copyFileSync(new URL('./tabgrove.js',import.meta.url),oa('tabgrove.js'))
write(oa('background.js'),bg)
write(oa('content.js'),content)
if(conf.externally_connectable.ids[0]!==id){
  conf.externally_connectable.ids=[id]
  write(manifest,JSON.stringify(conf,null,2)+'\n')
}
console.log('Connected. Reload both extensions, then refresh any local HTML tabs.')
