import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { WebSocket, WebSocketServer } from 'ws'
import { Accounts, currentUser, type Preferences } from './accounts.ts'
import { catalog } from './catalog.ts'
import { TableError, Tables, tablePath } from './tables.ts'

const loopbackHost = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i
const tokenPattern = /^[A-Za-z0-9_-]{43}$/

class RequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readObject(req: IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Expected application/json')
  }
  const chunks: Buffer[] = []
  let bytes = 0
  // Stop reading and return 413 without immediately destroying the response socket.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > 16_384) {
      req.resume()
      throw new RequestError(413, 'Request body too large')
    }
    chunks.push(chunk)
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value as Record<string, unknown>
  } catch {
    throw new RequestError(400, 'Expected a JSON object')
  }
}

function requiredText(body: Record<string, unknown>, field: string, maxLength: number) {
  const value = body[field]
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new RequestError(400, 'Invalid ' + field)
  }
  return value
}

export function createStandalone(database: string, assetHost: string | null, createGame?: ConstructorParameters<typeof Tables>[1]) {
  const db = new DatabaseSync(database)
  const accounts = new Accounts(db)
  const tables = new Tables(db, createGame)
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 })
  const rooms = new Map<string, Set<WebSocket>>()

  function broadcast(id: string, message: unknown) {
    const payload = JSON.stringify(message)
    for (const socket of rooms.get(id) ?? []) {
      if (socket.readyState === WebSocket.OPEN) socket.send(payload)
    }
  }

  function closeRoom(id: string) {
    broadcast(id, { tag: 'TableClosed' })
    for (const socket of rooms.get(id) ?? []) socket.close(1000)
  }

  function authenticatedAccount(req: IncomingMessage) {
    const token = /^Token ([A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization ?? '')?.[1]
    const account = token && accounts.lookup(token)
    if (!account) throw new RequestError(401, 'Authentication required')
    return account
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const path = req.url?.split('?')[0]
    const route = req.method + ' ' + path
    switch (route) {
      case 'GET /health':
      case 'GET /health/node':
        return json(res, 200, { status: 'ok' })
      case 'GET /api/v1/site-settings':
        return json(res, 200, { assetHost, maintenance: false, inviteOnly: false, localAccounts: true })
      case 'GET /api/v1/3ed/catalog':
        return json(res, 200, catalog)
      case 'GET /api/v1/3ed/tables':
        return json(res, 200, tables.list(authenticatedAccount(req).id))
      case 'POST /api/v1/3ed/tables': {
        const body = await readObject(req)
        return json(res, 200, tables.create(authenticatedAccount(req), body))
      }
      case 'POST /api/v1/register':
      case 'POST /api/v1/authenticate': {
        const body = await readObject(req)
        const email = requiredText(body, 'email', 254).trim()
        const password = requiredText(body, 'password', 1024)
        if (route.endsWith('/register')) {
          const username = requiredText(body, 'username', 100).trim()
          const token = await accounts.register(username, email, password)
          if (!token) throw new RequestError(409, 'Email is already registered')
          return json(res, 200, { token })
        }
        const token = await accounts.authenticate(email, password)
        if (!token) throw new RequestError(401, 'Invalid email or password')
        return json(res, 200, { token })
      }
      case 'GET /api/v1/whoami':
        return json(res, 200, currentUser(authenticatedAccount(req)))
      case 'PUT /api/v1/settings': {
        const body = await readObject(req)
        const account = authenticatedAccount(req)
        const preferences: Preferences = {}
        for (const key of ['beta', 'phaseTransitionNotifications', 'allowSpectatorsByDefault'] as const) {
          const value = body[key]
          if (value == null) continue
          if (typeof value !== 'boolean') throw new RequestError(400, 'Invalid ' + key)
          preferences[key] = value
        }
        const updated = accounts.update(account.id, preferences)
        if (!updated) throw new RequestError(401, 'Authentication required')
        const { admin: _admin, features: _features, ...settings } = currentUser(updated)
        return json(res, 200, settings)
      }
      case 'DELETE /api/v1/account': {
        const { id } = authenticatedAccount(req)
        const { mine } = tables.list(id)
        accounts.delete(id)
        for (const table of mine) closeRoom(table.id)
        res.writeHead(204)
        res.end()
        return
      }
    }

    const match = path?.match(tablePath)
    if (match) {
      const [, id, action] = match
      if (req.method === 'GET' && action === undefined) {
        return json(res, 200, tables.view(tables.get(authenticatedAccount(req).id, id)))
      }
      if (req.method === 'DELETE' && action === undefined) {
        tables.delete(authenticatedAccount(req).id, id)
        closeRoom(id)
        res.writeHead(204)
        res.end()
        return
      }
      if (req.method === 'POST' && (action === 'start' || action === 'answer' || action === 'undo')) {
        const body = await readObject(req)
        const table = tables.get(authenticatedAccount(req).id, id)
        const view = tables.mutate(table, action, body)
        broadcast(id, { tag: 'TableUpdate', contents: view })
        return json(res, 200, view)
      }
    }
    if (path?.startsWith('/api/')) throw new RequestError(501, 'This API is not yet available in the TypeScript backend')
    throw new RequestError(404, 'Not found')
  }

  const server = createServer((req, res) => {
    if (!loopbackHost.test(req.headers.host ?? '')) {
      json(res, 421, { error: 'Expected a loopback host' })
      return
    }
    void handle(req, res).catch(error => {
      if (res.destroyed) return
      if (error instanceof RequestError || error instanceof TableError) {
        json(res, error.status, { error: error.message })
      } else {
        console.error(error)
        json(res, 500, { error: 'Internal server error' })
      }
    })
  })
  server.on('upgrade', (req, socket, head) => {
    let id: string
    try {
      if (!loopbackHost.test(req.headers.host ?? '')) throw new RequestError(421, 'Expected a loopback host')
      const url = new URL(req.url ?? '', 'http://localhost')
      const match = url.pathname.match(tablePath)
      if (!match || match[2]) throw new RequestError(404, 'No such live feed')
      id = match[1]
      const token = url.searchParams.get('token') ?? ''
      const account = tokenPattern.test(token) && accounts.lookup(token)
      if (!account) throw new RequestError(401, 'Authentication required')
      tables.get(account.id, id)
    } catch (error) {
      const status = error instanceof RequestError || error instanceof TableError ? error.status : 500
      socket.end('HTTP/1.1 ' + status + ' Upgrade Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
      return
    }
    sockets.handleUpgrade(req, socket, head, client => {
      const room = rooms.get(id) ?? new Set<WebSocket>()
      rooms.set(id, room)
      room.add(client)
      client.on('error', () => client.terminate())
      client.on('close', () => {
        room.delete(client)
        if (!room.size) rooms.delete(id)
      })
    })
  })
  server.on('close', () => {
    for (const client of sockets.clients) client.terminate()
    sockets.close()
    accounts.close()
  })
  return server
}
