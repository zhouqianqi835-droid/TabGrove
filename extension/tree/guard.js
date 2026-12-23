// Injected only on tracked parents. Browser close and navigation share this event.
;(() => {
  if (globalThis.__groveGuard) return
  const warn = (e) => {
    e.preventDefault()
    e.returnValue = true
  }
  let chip, timer
  const remove = () => {
    clearTimeout(timer)
    chip?.remove()
    chip = null
  }
  function explain() {
    if (!document.documentElement || document.hidden || chip) return
    chip = document.createElement('div')
    chip.style.cssText =
      'all:initial!important;position:fixed!important;right:calc(16px + var(--tabgrove-right,0px))!important;bottom:16px!important;max-width:calc(var(--tabgrove-room,100vw) - 32px)!important;z-index:2147483647!important;pointer-events:none!important'
    const text = document.createElement('span')
    text.style.cssText =
      'display:block;max-width:min(340px,85vw);padding:9px 13px;border-radius:10px;background:#483310;color:#fff5d4;font:13px/1.45 system-ui,sans-serif;box-shadow:0 3px 14px #0002'
    text.textContent = 'TabGrove · Closing this tab will orphan its direct children. They’ll stay open.'
    chip.attachShadow({ mode: 'closed' }).append(text)
    document.documentElement.append(chip)
    timer = setTimeout(remove, 3500)
  }
  const leave = (e) => {
    if (e.clientY <= 2 && !e.relatedTarget) explain()
  }
  const clear = () => {
    window.removeEventListener('beforeunload', warn)
    window.removeEventListener('mouseout', leave)
    window.removeEventListener('pagehide', clear)
    remove()
    delete globalThis.__groveGuard
  }
  globalThis.__groveGuard = clear
  window.addEventListener('beforeunload', warn)
  window.addEventListener('mouseout', leave)
  window.addEventListener('pagehide', clear)
  explain()
})()
