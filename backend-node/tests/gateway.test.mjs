import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { createGateway } from '../src/gateway.ts'

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  return new URL('http://127.0.0.1:' + server.address().port)
}

test('streams API requests and preserves auth, query strings, status, and cookies', async t => {
  const upstream = await listen(t, createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    res.writeHead(201, { 'set-cookie': ['one=1', 'two=2'] })
    res.end(JSON.stringify({
      method: req.method,
      path: req.url,
      auth: req.headers.authorization,
      body: Buffer.concat(chunks).toString(),
    }))
  }))
  const url = await listen(t, createGateway(upstream))
  const response = await fetch(new URL('/api/example?key=a%2Fb', url), {
    method: 'POST',
    headers: { authorization: 'Bearer fixture' },
    body: 'payload',
  })
  assert.equal(response.status, 201)
  assert.deepEqual(response.headers.getSetCookie(), ['one=1', 'two=2'])
  assert.deepEqual(await response.json(), {
    method: 'POST', path: '/api/example?key=a%2Fb', auth: 'Bearer fixture', body: 'payload',
  })
})

test('serves its own health route and reports unavailable upstream', async t => {
  const unavailable = createServer()
  unavailable.listen(0, '127.0.0.1')
  await once(unavailable, 'listening')
  const upstream = new URL('http://127.0.0.1:' + unavailable.address().port)
  await new Promise(resolve => unavailable.close(resolve))
  const url = await listen(t, createGateway(upstream))
  assert.deepEqual(await (await fetch(new URL('/health/node', url))).json(), { status: 'ok' })
  assert.equal((await fetch(new URL('/health', url))).status, 502)
})

test('relays a websocket upgrade and frames in both directions', async t => {
  const legacy = createServer()
  legacy.on('upgrade', (req, socket) => {
    const accept = createHash('sha1')
      .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64')
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n')
    socket.once('data', () => {
      socket.end(Buffer.from([0x81, 2, 0x6f, 0x6b, 0x88, 0]))
    })
  })
  const upstream = await listen(t, legacy)
  const url = await listen(t, createGateway(upstream))
  url.protocol = 'ws:'
  url.pathname = '/api/example'
  const socket = new WebSocket(url)
  t.after(() => socket.close())
  await once(socket, 'open')
  const message = once(socket, 'message')
  const closed = once(socket, 'close')
  socket.send('ping')
  assert.equal((await message)[0].data, 'ok')
  await closed
})
