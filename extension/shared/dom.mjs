export function el(name, cls, text) {
  const e = document.createElement(name)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}
export function button(cls, text, title, fn) {
  const b = el('button', cls, text)
  b.title = title
  b.setAttribute('aria-label', title)
  b.onclick = fn
  return b
}
export function pathText(url) {
  try {
    const u = new URL(url)
    return decodeURIComponent(
      u.protocol === 'file:' ? u.pathname.split('/').pop() + u.hash : u.host + u.pathname
    )
  } catch {
    return url
  }
}
