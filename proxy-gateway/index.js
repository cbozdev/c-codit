'use strict';

/**
 * C-codit HTTP/HTTPS → SOCKS5 Proxy Gateway
 *
 * Accepts standard HTTP proxy (and HTTPS CONNECT tunnel) connections.
 * Credentials passed via Proxy-Authorization Basic header are forwarded
 * as-is to BigMama's SOCKS5 endpoint, so users configure:
 *
 *   HTTP Proxy host:  <this server's domain>
 *   HTTP Proxy port:  PORT (default 8088)
 *   Username:         <BigMama SOCKS5 username from lease>
 *   Password:         <BigMama SOCKS5 password from lease>
 *
 * Works with: Chrome (via Proxy SwitchyOmega / FoxyProxy),
 *             Firefox, curl, any HTTP-proxy-aware tool.
 */

const http    = require('http');
const { SocksClient } = require('socks');

const PORT           = parseInt(process.env.PORT           || '8088');
const BIGMAMA_HOST   = process.env.BIGMAMA_HOST            || 'market.bigmama.network';
const BIGMAMA_PORT   = parseInt(process.env.BIGMAMA_PORT   || '1080');
const SOCKS_TIMEOUT  = parseInt(process.env.SOCKS_TIMEOUT  || '15000');

// ─── Auth helpers ─────────────────────────────────────────────────────────────

function parseAuth(req) {
  const h = req.headers['proxy-authorization'] || '';
  if (!h.startsWith('Basic ')) return null;
  try {
    const decoded = Buffer.from(h.slice(6), 'base64').toString('utf8');
    const i = decoded.indexOf(':');
    if (i < 0) return null;
    return { user: decoded.slice(0, i), pass: decoded.slice(i + 1) };
  } catch {
    return null;
  }
}

function require407(res) {
  res.writeHead(407, {
    'Proxy-Authenticate': 'Basic realm="C-codit Proxy"',
    'Content-Length': '0',
  });
  res.end();
}

function require407Socket(socket) {
  socket.write(
    'HTTP/1.1 407 Proxy Authentication Required\r\n' +
    'Proxy-Authenticate: Basic realm="C-codit Proxy"\r\n' +
    'Content-Length: 0\r\n\r\n'
  );
  socket.destroy();
}

// ─── SOCKS5 connect ───────────────────────────────────────────────────────────

async function socks5Connect(host, port, user, pass) {
  const { socket } = await SocksClient.createConnection({
    proxy: {
      host: BIGMAMA_HOST,
      port: BIGMAMA_PORT,
      type: 5,
      userId:   user,
      password: pass,
    },
    command: 'connect',
    destination: { host, port },
    timeout: SOCKS_TIMEOUT,
  });
  return socket;
}

// ─── HTTP proxy handler ───────────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  const auth = parseAuth(req);
  if (!auth) return require407(res);

  let hostname, port, path;
  try {
    const raw = req.url.startsWith('http') ? req.url : `http://${req.url}`;
    const u   = new URL(raw);
    hostname  = u.hostname;
    port      = parseInt(u.port) || (u.protocol === 'https:' ? 443 : 80);
    path      = u.pathname + u.search;
  } catch {
    res.writeHead(400); res.end('Bad Request'); return;
  }

  try {
    const remote = await socks5Connect(hostname, port, auth.user, auth.pass);

    // Build clean request without proxy-specific headers
    const filteredHeaders = Object.entries(req.headers)
      .filter(([k]) => !['proxy-authorization', 'proxy-connection'].includes(k.toLowerCase()))
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');

    remote.write(`${req.method} ${path} HTTP/1.1\r\n${filteredHeaders}\r\n\r\n`);
    req.pipe(remote, { end: false });
    req.on('end', () => {});

    // Stream remote response back to client via raw socket
    remote.on('data',  chunk => { try { res.socket?.write(chunk); } catch {} });
    remote.on('end',   ()    => { try { if (!res.writableEnded) res.end(); } catch {} });
    remote.on('error', ()    => { try { if (!res.writableEnded) { res.writeHead(502); res.end(); } } catch {} });
    res.on('close', () => remote.destroy());
  } catch (err) {
    try {
      if (!res.writableEnded) { res.writeHead(502); res.end('Bad Gateway: ' + err.message); }
    } catch {}
  }
});

// ─── HTTPS CONNECT tunnel ─────────────────────────────────────────────────────

server.on('connect', async (req, clientSocket, head) => {
  const auth = parseAuth(req);
  if (!auth) return require407Socket(clientSocket);

  const [hostname, portStr] = req.url.split(':');
  const port = parseInt(portStr) || 443;

  try {
    const remote = await socks5Connect(hostname, port, auth.user, auth.pass);

    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head?.length) remote.write(head);

    remote.pipe(clientSocket);
    clientSocket.pipe(remote);

    remote.on('error', () => { try { clientSocket.destroy(); } catch {} });
    clientSocket.on('error', () => { try { remote.destroy(); } catch {} });
  } catch (err) {
    try {
      clientSocket.write(`HTTP/1.1 502 Bad Gateway\r\n\r\n`);
      clientSocket.destroy();
    } catch {}
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────

server.on('error', err => console.error('[gateway] Server error:', err.message));
server.on('clientError', (err, socket) => { try { socket.destroy(); } catch {} });

server.listen(PORT, () => {
  console.log(`[gateway] HTTP/HTTPS proxy gateway running on port ${PORT}`);
  console.log(`[gateway] Tunneling to SOCKS5 ${BIGMAMA_HOST}:${BIGMAMA_PORT}`);
});
