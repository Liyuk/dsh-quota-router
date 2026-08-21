import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)))
const outputPath = join(root, 'lib', 'client.js')
const stripMap = (source) => source.replace(/\n?\/\/# sourceMappingURL=.*$/u, '')
const rewriteRequire = (source) => stripMap(source).replaceAll('require(', '__quotaRequire(')
const moduleNames = ['catalog', 'SettingsStyles', 'Settings', 'receipt-store', 'RouteReceiptView']
const modules = await Promise.all(moduleNames.map(async (name) => [name, rewriteRequire(await readFile(join(root, '.client-build', `${name}.js`), 'utf8'))]))
const entry = rewriteRequire(await readFile(join(root, '.client-build', 'index.js'), 'utf8'))
const factories = modules.map(([name, source]) => `"./${name}": (module, exports) => {\n${source}\n}`).join(',\n')
const wrapped = [
  'window.__ModuleLoader__.load({ id: "@liyuk/dsh-quota-router", factory: (require) => {',
  'var module = { exports: {} }; var exports = module.exports;',
  `var __quotaFactories = {${factories}};`,
  'var __quotaModules = {};',
  'var __quotaRequire = (id) => {',
  '  if (!Object.hasOwn(__quotaFactories, id)) return require(id);',
  '  if (!Object.hasOwn(__quotaModules, id)) {',
  '    var local = { exports: {} }; __quotaModules[id] = local;',
  '    __quotaFactories[id](local, local.exports);',
  '  }',
  '  return __quotaModules[id].exports;',
  '};',
  entry,
  'return module.exports; } });',
  '//# sourceMappingURL=client.js.map',
  '',
].join('\n')

await mkdir(dirname(outputPath), { recursive: true })
await writeFile(outputPath, wrapped)

const rawMap = JSON.parse(await readFile(join(root, '.client-build', 'index.js.map'), 'utf8'))
rawMap.file = 'client.js'
rawMap.sources = rawMap.sources.map((sourcePath) => {
  const normalized = sourcePath.replace(/^\.\.\//u, '')
  return normalized.startsWith('src/client/') ? `../${normalized}` : `../src/client/${normalized}`
})
await writeFile(`${outputPath}.map`, `${JSON.stringify(rawMap)}\n`)
await rm(join(root, '.client-build'), { recursive: true, force: true })
