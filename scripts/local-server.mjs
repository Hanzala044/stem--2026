import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createProxyServer } from 'http-proxy-3';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const gateway = process.env.CODE_HEIST_GATEWAY;
const anonKey = process.env.CODE_HEIST_ANON_KEY;
const lan = process.argv.includes('--lan');

const app = express();
app.disable('x-powered-by');
const proxy = createProxyServer({ target: gateway, changeOrigin: true });
proxy.on('error', (error, _request, response) => {
  console.error(`Local Supabase proxy: ${error.message}`);
  if ('writeHead' in response && !response.headersSent) {
    response.writeHead(502).end('Local Supabase is unavailable.');
  } else {
    response.destroy();
  }
});

app.get('/local-config.js', (_request, response) => {
  response.set('Cache-Control', 'no-store').type('js')
    .send(`window.codeHeistAnonKey = ${JSON.stringify(anonKey)};\n`);
});
app.use('/supabase', (request, response) => {
  // The mounted route strips /supabase before forwarding to Kong.
  const allowed = /^\/(?:rest\/v1(?:\/(?:rpc\/)?[\w-]+)?\/?|auth\/v1\/(?:token|user|logout))(?=\?|$)/;
  if (!allowed.test(request.url)) return response.sendStatus(404);
  proxy.web(request, response);
});
app.use(express.static(dist));
app.get('*', (request, response) => {
  if (request.path.includes('.')) return response.sendStatus(404);
  response.sendFile('index.html', { root: dist });
});

const port = Number(process.env.CODE_HEIST_PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('CODE_HEIST_PORT must be a valid TCP port.');
const server = app.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Code Heist is available at http://localhost:${port}`);
  if (lan) {
    for (const address of Object.values(networkInterfaces()).flat()) {
      if (address.family === 'IPv4' && !address.internal) console.log(`LAN: http://${address.address}:${port}`);
    }
  }
});
server.on('upgrade', (request, socket, head) => {
  const prefix = '/supabase';
  if (!/^\/supabase\/realtime\/v1\/websocket(?=\?|$)/.test(request.url)) return socket.destroy();
  request.url = request.url.slice(prefix.length);
  proxy.ws(request, socket, head);
});
