export const fields = {
  line: 'Branch lines',
  node: 'Nodes',
  active: 'Active tabs',
  orphan: 'Orphans',
  canvas: 'Map background'
}
export const palettes = {
  Grove: ['#84a99b', '#68998b', '#087960', '#bd751a', '#f3f7f4'],
  Coast: ['#7194c7', '#426db4', '#0744ae', '#bd520e', '#f0f5ff'],
  Iris: ['#ae94ce', '#9161c2', '#632b9e', '#b4435f', '#f8f4fe'],
  Ember: ['#c49479', '#b86b43', '#a13518', '#7259bb', '#fff7ee']
}
export const palette = (name) =>
  Object.fromEntries(Object.keys(fields).map((key, i) => [key, palettes[name][i]]))
export function colorsFor(nodes, colors) {
  const styles = new Map()
  for (const n of nodes) {
    const inherited = n.branchColor || styles.get(n.parent)?.branch
    styles.set(n.id, {
      branch: inherited,
      node: n.nodeColor || inherited || colors.node,
      line: inherited || colors.line
    })
  }
  return styles
}
export function ink(hex) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((s) => parseInt(s, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#101514' : '#ffffff'
}
