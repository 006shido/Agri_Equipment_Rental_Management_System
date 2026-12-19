import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freshState, handleMessage, machines, getSettings } from './engine.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const dataFile = process.env.DEMO_STATE_FILE || path.join(dir, '.demo-state.json');
let state = fs.existsSync(dataFile) ? JSON.parse(fs.readFileSync(dataFile, 'utf8')) : freshState();
function save() {
  fs.writeFileSync(dataFile + '.tmp', JSON.stringify(state, null, 2));
  fs.renameSync(dataFile + '.tmp', dataFile);
}
const assets = { '/': ['index.html','text/html; charset=utf-8'], '/app.js': ['app.js','text/javascript; charset=utf-8'], '/style.css': ['style.css','text/css; charset=utf-8'] };
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 8192) throw new Error('Request too large');
  }
  return JSON.parse(body);
}
function validMessage(m) {
  return m && typeof m.text === 'string' && m.text.length <= 500 && !!m.text.trim() &&
    /^demo-farmer-[12]$/.test(m.from) && typeof m.id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(m.id);
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && assets[url.pathname]) {
      const [file, type] = assets[url.pathname];
      res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
      return res.end(fs.readFileSync(path.join(dir, file)));
    }
    if (req.method === 'GET' && url.pathname === '/api/state') {
      return json(res, 200, { messages: state.messages, bookings: state.bookings, machines, settings: getSettings(state) });
    }
    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && origin !== 'http://' + req.headers.host) return json(res, 403, { error: 'Origin rejected' });
      if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'JSON required' });
      const body = await readBody(req);
      if (url.pathname === '/webhook') {
        // Local simulation of Meta's envelope. No production credentials are accepted.
        const messages = body?.object === 'whatsapp_business_account'
          ? body.entry?.[0]?.changes?.[0]?.value?.messages : null;
        if (!Array.isArray(messages) || messages.length !== 1) return json(res, 400, { error: 'Expected one simulated message' });
        const m = messages[0];
        const normalized = { id: m?.id, from: m?.from, text: m?.text?.body };
        if (m?.type !== 'text' || !validMessage(normalized)) return json(res, 400, { error: 'Invalid demo message' });
        const result = handleMessage(state, normalized); save();
        return json(res, 200, result);
      }
      if (url.pathname === '/api/settings') {
        const limits = { name:60, welcome:300, menu:350 };
        if (!body || Object.entries(limits).some(([key,max]) => typeof body[key] !== 'string' || !body[key].trim() || body[key].length > max)) return json(res, 400, { error:'Enter valid bot settings' });
        state.settings = Object.fromEntries(Object.keys(limits).map(key => [key, body[key].trim()]));
        save(); return json(res, 200, { settings:state.settings });
      }
      if (url.pathname === '/api/reset') { if (!body || (body.resetSettings !== undefined && typeof body.resetSettings !== 'boolean')) return json(res, 400, { error:'Invalid reset option' }); const settings = getSettings(state); state = freshState(); if (!body.resetSettings) state.settings = settings; save(); return json(res, 200, { ok: true }); }
    }
    json(res, 404, { error: 'Not found' });
  } catch { json(res, 400, { error: 'Unable to process request' }); }
});
const port = Number(process.env.PORT ?? 3001);
server.listen(port, '127.0.0.1', () => console.log('Local WhatsApp demo: http://127.0.0.1:' + server.address().port));
