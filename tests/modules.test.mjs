import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path/posix'

const read = (path) => readFileSync(new URL('../extension/' + path, import.meta.url), 'utf8')

test('embedded sidebar can import its whole UI without exposing worker modules', () => {
  const manifest = JSON.parse(read('manifest.json'))
  const resources = manifest.web_accessible_resources.flatMap((group) => group.resources)
  const visited = new Set()
  function visit(file) {
    if (visited.has(file)) return
    visited.add(file)
    const source = read(file)
    for (const [, path] of source.matchAll(/\bfrom\s+['"](\.[^'"]+)['"]/g)) {
      visit(join(dirname(file), path))
    }
  }
  visit('sidebar/rail.mjs')
  assert.deepEqual(resources.sort(), [...visited].sort())
  for (const file of [
    'worker.js',
    'tree/actions.mjs',
    'tree/guard.js',
    'sidebar/dock.mjs',
    'sidebar/background.mjs'
  ]) {
    assert(!visited.has(file), file + ' must remain private')
  }
})
