import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGateway } from './gateway.ts'

const host = process.env.NODE_API_HOST ?? '127.0.0.1'
const port = Number(process.env.NODE_API_PORT ?? '3102')
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('NODE_API_PORT must be between 1 and 65535')
}

const mode = process.env.NODE_API_MODE ?? (process.env.LEGACY_API_URL ? 'gateway' : 'standalone')
let server
if (mode === 'gateway') {
  const upstream = new URL(process.env.LEGACY_API_URL ?? 'http://127.0.0.1:3002')
  if (
    upstream.protocol !== 'http:' || upstream.pathname !== '/' ||
    upstream.search || upstream.hash || upstream.username || upstream.password
  ) {
    throw new Error('LEGACY_API_URL must be an HTTP origin without credentials')
  }
  server = createGateway(upstream)
} else if (mode === 'standalone') {
  if (host !== '127.0.0.1' && host !== '::1') {
    throw new Error('Standalone mode listens on a loopback address only')
  }
  const { createStandalone } = await import('./standalone.ts')
  const database = process.env.NODE_API_DATABASE ?? fileURLToPath(new URL('../.data/accounts.sqlite', import.meta.url))
  if (database !== ':memory:') mkdirSync(dirname(resolve(database)), { recursive: true })
  server = createStandalone(database, process.env.ASSET_HOST ?? null)
} else {
  throw new Error('NODE_API_MODE must be standalone or gateway')
}

server.listen(port, host, () => {
  console.log('Arkham Node API (' + mode + ') listening on ' + host + ':' + port)
})
