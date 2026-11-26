import { createServer, request, type IncomingHttpHeaders, type IncomingMessage } from 'node:http'
import { pipeline } from 'node:stream'

function forwardedHeaders(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  const result = { ...headers }
  const connectionHeaders = headers.connection?.split(',') ?? []
  for (const name of [
    ...connectionHeaders,
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
    'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade',
  ]) {
    delete result[name.trim().toLowerCase()]
  }
  return result
}

export function createGateway(upstream: URL) {
  function forward(req: IncomingMessage, headers: IncomingHttpHeaders) {
    return request(upstream, { method: req.method, path: req.url, headers })
  }

  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url?.split('?')[0] === '/health/node') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end('{"status":"ok"}')
      return
    }

    const proxy = forward(req, forwardedHeaders(req.headers))
    proxy.on('response', incoming => {
      res.writeHead(incoming.statusCode ?? 502, forwardedHeaders(incoming.headers))
      pipeline(incoming, res, () => {})
    })
    proxy.on('error', () => {
      if (res.headersSent) {
        res.destroy()
        return
      }
      res.writeHead(502, { 'content-type': 'application/json' })
      res.end('{"error":"Legacy API unavailable"}')
    })
    res.on('close', () => {
      if (!res.writableFinished) proxy.destroy()
    })
    req.on('error', () => proxy.destroy())
    req.pipe(proxy)
  })

  server.on('upgrade', (req, client, head) => {
    if (req.headers.upgrade?.toLowerCase() !== 'websocket') {
      client.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
      return
    }

    const proxy = forward(req, {
      ...forwardedHeaders(req.headers),
      connection: 'Upgrade',
      upgrade: 'websocket',
    })
    client.on('error', () => proxy.destroy())
    client.on('close', () => proxy.destroy())
    proxy.on('error', () => {
      client.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
    })
    proxy.on('response', incoming => {
      const headers = { ...forwardedHeaders(incoming.headers), connection: 'close' }
      const lines = Object.entries(headers).flatMap(([name, values]) =>
        [values].flat().map(value => name + ': ' + value),
      )
      client.write(['HTTP/1.1 ' + incoming.statusCode + ' ' + incoming.statusMessage, ...lines, '', ''].join('\r\n'))
      pipeline(incoming, client, () => {})
    })
    proxy.on('upgrade', (incoming, socket, upstreamHead) => {
      const lines = []
      for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
        lines.push(incoming.rawHeaders[index] + ': ' + incoming.rawHeaders[index + 1])
      }
      client.write(['HTTP/1.1 101 Switching Protocols', ...lines, '', ''].join('\r\n'))
      if (upstreamHead.length) client.write(upstreamHead)
      if (head.length) socket.write(head)
      socket.on('error', () => client.destroy())
      socket.on('close', () => client.destroy())
      client.on('close', () => socket.destroy())
      client.pipe(socket).pipe(client)
    })
    proxy.end()
  })

  return server
}
