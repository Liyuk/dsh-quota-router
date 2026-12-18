import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)))
const entryPath = join(root, 'web', 'src', 'app.ts')
const cssPath = join(root, 'web', 'src', 'styles.css')
const docsDir = join(root, 'docs')
const htmlPath = join(docsDir, 'index.html')
const nojekyllPath = join(docsDir, '.nojekyll')

const [cssRaw, bundleResult] = await Promise.all([
  readFile(cssPath, 'utf8'),
  build({
    entryPoints: [entryPath],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    minify: true,
    write: false,
    logLevel: 'silent',
  }),
])

const jsOutput = bundleResult.outputFiles[0]
if (jsOutput === undefined) {
  throw new Error('esbuild produced no output file')
}

const jsCode = jsOutput.text.replaceAll('</script>', '<\\/script>')
const cssCode = cssRaw.replaceAll('</style>', '<\\/style>')

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="Interactive zero-CDN routing simulator for @liyuk/dsh-quota-router: peak scheduling, failover, cooldown, budget guard, and vertical escalation." />
  <title>Quota Router Simulator — @liyuk/dsh-quota-router</title>
  <style>${cssCode}</style>
</head>
<body>
  <div id="app"></div>
  <script>${jsCode}</script>
</body>
</html>
`

await mkdir(docsDir, { recursive: true })
await Promise.all([
  writeFile(htmlPath, html, 'utf8'),
  writeFile(nojekyllPath, '', 'utf8'),
])

const bytes = Buffer.byteLength(html, 'utf8')
const kb = (bytes / 1024).toFixed(1)
console.log(`Built ${htmlPath} (${kb} KB, ${bytes} bytes) + ${nojekyllPath}`)
