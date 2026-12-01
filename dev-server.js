// Local / LAN server: serves the static app and runs the same /api handlers Vercel runs.
// Usage: npm run dev   (reads .env)   -> open http://<this-computer-ip>:3000 from any device on the same Wi-Fi.
import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./public/', import.meta.url));
const port = Number(process.env.PORT) || 3000;
// Only these files are public; nothing else (such as .env) can ever be served.
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/script.js': ['script.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8']
};

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5).replace(/\/$/, '');
      if (!/^[a-z]+$/.test(name)) return json(res, 404, { error: 'Not found' });
      let handler;
      try { handler = (await import(`./api/${name}.js`)).default; } catch { return json(res, 404, { error: 'Not found' }); }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString();
      try { req.body = raw ? JSON.parse(raw) : {}; } catch { return json(res, 400, { error: 'Request body must be valid JSON.' }); }
      req.query = Object.fromEntries(url.searchParams);
      return await handler(req, res);
    }
    const file = files[url.pathname];
    if (!file) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', file[1]);
    res.end(await readFile(root + file[0]));
  } catch (error) {
    console.error(error);
    if (!res.headersSent) json(res, 500, { error: 'Server error' });
  }
}).listen(port, '0.0.0.0', () => {
  console.log(`Ledger running:\n  This computer:  http://localhost:${port}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log(`  Other devices:  http://${i.address}:${port}`);
});
