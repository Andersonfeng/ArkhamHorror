import { readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const configured = JSON.parse(await readFile(new URL('module-map.json', import.meta.url), 'utf8'))
const statuses = ['pending', 'in-progress', 'partial', 'implemented', 'verified', 'blocked', 'not-applicable']
const ignored = new Set(['.git', '.stack-work', 'dist-newstyle', 'node_modules', 'dist', '.hie'])
const moduleName = '[A-Z][\\w\\x27]*(?:\\.[A-Z][\\w\\x27]*)*'
const header = new RegExp('^\\s*module\\s+(' + moduleName + ')\\b', 'm')
const imported = new RegExp(
  '^\\s*import\\s+(?:(?:\\{-#\\s*SOURCE\\s*#-\\}|safe|qualified|"[^"\\r\\n]+")\\s+)*(' + moduleName + ')\\b',
  'gm',
)

async function list(path) {
  const entries = await readdir(resolve(root, path), { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue
    const child = path + '/' + entry.name
    if (entry.isDirectory()) files.push(...await list(child))
    else if (entry.isFile() && /\.(?:l?hs|hs-boot)$/.test(child)) files.push(child)
  }
  return files
}

function responsibility(path, name) {
  if (path.includes('/tests/')) return 'behavior-test'
  if (path.includes('/app') || path.includes('/dev/')) return 'entrypoint'
  if (path.includes('/cards-discover/')) return 'build-tooling'
  if (/^(AH3e\.Content|Arkham\..*\.(?:Cards|CardDefs|Assets|Events|Skills|Scenarios|Campaigns))\./.test(name)) return 'game-content'
  if (/^(AH3e|Arkham)\./.test(name)) return 'rules-or-domain'
  return 'service-or-integration'
}

const manifestUrl = new URL('manifest.json', import.meta.url)
let existing
if (!process.argv.includes('--rescan')) {
  try {
    existing = JSON.parse(await readFile(manifestUrl, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT' || process.argv.includes('--check')) throw error
  }
}
const files = existing?.modules.map(entry => entry.hs) ?? (await list('backend')).sort()
const cached = new Map(existing?.modules.map(entry => [entry.hs, entry]))
const indexed = new Set(files)
for (const path of Object.keys(configured)) {
  if (!indexed.has(path)) throw new Error('Unknown Haskell source in module map: ' + path)
}
const records = []
for (const hs of files) {
  const previous = cached.get(hs)
  const source = previous ? null : await readFile(resolve(root, hs), 'utf8')
  const name = previous?.module ?? header.exec(source)?.[1] ?? 'Main'
  const dependencies = previous?.imports ?? [...new Set(Array.from(source.matchAll(imported), match => match[1]))].sort()
  const entry = {
    hs, module: name, responsibility: responsibility(hs, name),
    imports: dependencies, ts: [], status: 'pending', runtime: 'pending',
    tests: 'pending', equivalence: 'pending', remaining: [],
    ...configured[hs],
  }
  if (!statuses.includes(entry.status)) throw new Error('Invalid status for ' + hs)
  if (entry.status === 'verified' && (
    entry.runtime !== 'integrated' || entry.tests !== 'passing' ||
    entry.equivalence !== 'verified' || entry.remaining.length || !entry.ts.length
  )) throw new Error('Missing verification evidence for ' + hs)
  if (configured[hs]) {
    for (const ts of entry.ts) await readFile(resolve(root, ts))
  }
  records.push(entry)
}
const totals = Object.fromEntries(statuses.map(status => [status, 0]))
for (const entry of records) totals[entry.status]++
const manifest = '{"schemaVersion":1,"scope":"backend","modules":[\n' +
  records.map(entry => '  ' + JSON.stringify(entry)).join(',\n') + '\n]}\n'
const progress = JSON.stringify({
  schemaVersion: 1, modules: records.length, statuses: totals,
  runtimeIntegrated: records.filter(entry => entry.runtime === 'integrated').length,
  equivalenceVerified: records.filter(entry => entry.equivalence === 'verified').length,
}, null, 2) + '\n'

for (const [file, expected] of [['manifest.json', manifest], ['progress.json', progress]]) {
  const url = new URL(file, import.meta.url)
  if (process.argv.includes('--check')) {
    if (await readFile(url, 'utf8') !== expected) throw new Error(file + ' is stale')
  } else {
    await writeFile(url, expected)
  }
}
console.log(JSON.stringify(totals))
