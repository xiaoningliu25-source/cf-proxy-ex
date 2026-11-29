// Server entry for Prisma Compute: wraps the worker's fetch handler
// (_worker.js) in a Node HTTP server bound to the service's port.
import http from 'node:http';

import worker from './_worker.js';
import service from './service.mjs';

const handleFetch = worker.fetch;

// The worker builds self-referencing proxy URLs from the request URL's
// protocol. On Compute the ingress terminates TLS, so it is taken from
// X-Forwarded-Proto when present (http locally under `prisma dev`).
function requestScheme(req) {
  const forwarded = req.headers['x-forwarded-proto'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return 'http';
}

function requestFrom(req) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }

  const host = req.headers.host ?? 'localhost';
  const url = `${requestScheme(req)}://${host}${req.url}`;
  const method = req.method ?? 'GET';
  const hasBody = method !== 'GET' && method !== 'HEAD';

  let body;
  if (hasBody && req.readable) {
    body = new ReadableStream({
      start(controller) {
        req.on('data', (chunk) => controller.enqueue(new Uint8Array(chunk)));
        req.on('end', () => controller.close());
        req.on('error', (error) => controller.error(error));
      },
      cancel() {
        req.destroy();
      },
    });
  }

  return new Request(url, {
    method,
    headers,
    body,
    duplex: 'half',
  });
}

async function respond(res, response) {
  const headers = {};
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    if (key in headers) headers[key] += `, ${value}`;
    else headers[key] = value;
  });
  const cookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  if (cookies.length > 0) headers['set-cookie'] = cookies;

  res.writeHead(response.status, headers);

  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
  }
  res.end();
}

const server = http.createServer((req, res) => {
  let request;
  try {
    request = requestFrom(req);
  } catch (error) {
    console.error('Bad request:', error);
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad request');
    return;
  }

  handleFetch
    .call(worker, request)
    .then((response) => respond(res, response))
    .catch((error) => {
      console.error('Proxy error:', error);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
      }
      res.end('Internal error');
    });
});

const port = service.port();
server.listen(port, '0.0.0.0', () => {
  console.log(`cf-proxy-ex listening on 0.0.0.0:${port}`);
});
