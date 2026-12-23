// A child receives a snapshot of its opener's inheritance rule. Page overrides
// affect this tab only. A missing rule continues to follow the global value.
export const features = ['auto', 'lock']
export function effective(defaults = {}, overrides = {}) {
  return Object.fromEntries(
    features.map((name) => [
      name,
      overrides.page?.[name] ?? overrides.inherited?.[name] ?? defaults[name] ?? false
    ])
  )
}

export function childRules(parent = {}) {
  const inherited = { ...parent.inherited, ...parent.children }
  return Object.keys(inherited).length ? { inherited } : {}
}

export function createPreferences(storage) {
  const key = (tab) => 'sidebar-prefs-' + tab
  const read = async (tab) => (await storage.session.get(key(tab)))[key(tab)] || {}
  async function snapshot(tab) {
    const [global, local] = await Promise.all([storage.local.get('sidebarDefaults'), read(tab)])
    const defaults = global.sidebarDefaults ?? {}
    return { defaults, ...local, values: effective(defaults, local) }
  }
  async function set({ tab, name, scope, value }) {
    if (
      !features.includes(name) ||
      !['global', 'children', 'page'].includes(scope) ||
      !(typeof value === 'boolean' || (scope !== 'global' && value === null))
    )
      throw Error('Invalid sidebar setting.')
    if (scope === 'global') {
      const { sidebarDefaults } = await storage.local.get('sidebarDefaults')
      await storage.local.set({ sidebarDefaults: { ...sidebarDefaults, [name]: value } })
    } else {
      const local = await read(tab)
      local[scope] ??= {}
      if (value === null) delete local[scope][name]
      else local[scope][name] = value
      await storage.session.set({ [key(tab)]: local })
    }
  }
  async function inherit(parent, tab) {
    const child = childRules(await read(parent))
    if (child.inherited) await storage.session.set({ [key(tab)]: child })
  }
  async function replace(old, tab, keepChild = false) {
    const parent = await read(old)
    if (Object.keys(parent).length) await storage.session.set({ [key(tab)]: parent })
    if (keepChild) await storage.session.set({ [key(old)]: childRules(parent) })
    else await storage.session.remove(key(old))
  }
  return { snapshot, set, inherit, replace, remove: (tabs) => storage.session.remove(tabs.map(key)) }
}
