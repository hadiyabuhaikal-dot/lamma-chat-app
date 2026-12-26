const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = __dirname;
const dataFile = process.env.DATA_FILE || path.join(root, 'data.json');
let data = { rooms: [{ id: 'lobby', name: 'الساحة العامة', messages: [] }] };
try { data = JSON.parse(fs.readFileSync(dataFile, 'utf8')); } catch {}
const clients = new Set();
function save() {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  fs.writeFileSync(dataFile + '.tmp', JSON.stringify(data));
  fs.renameSync(dataFile + '.tmp', dataFile);
}
function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function publish(room, event, payload) {
  for (const c of clients) if (c.room === room) c.res.write('event: ' + event + '\ndata: ' + JSON.stringify(payload) + '\n\n');
}
function presence(room) {
  const people = [...new Map([...clients].filter(c => c.room === room).map(c => [c.person.id, c.person])).values()];
  publish(room, 'presence', people);
  return people;
}
function body(req) {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', chunk => { s += chunk; if (s.length > 12000) { reject(Error('too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(s)); } catch { reject(Error('invalid')); } });
    req.on('error', reject);
  });
}
function personOf(b) {
  const name = String(b.name || '').trim().slice(0, 32);
  const id = String(b.personId || '').slice(0, 80);
  return name && id ? { name, id } : null;
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/events' && req.method === 'GET') {
      const room = url.searchParams.get('room');
      const person = personOf(Object.fromEntries(url.searchParams));
      if (!person || !data.rooms.some(r => r.id === room)) return send(res, 404, { error: 'الغرفة غير موجودة' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
      res.write(': connected\n\n');
      const client = { room, person, res };
      clients.add(client);
      presence(room);
      const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => { clearInterval(heartbeat); clients.delete(client); presence(room); });
      return;
    }
    if (url.pathname === '/api/room' && req.method === 'GET') {
      const room = data.rooms.find(r => r.id === url.searchParams.get('id'));
      return room ? send(res, 200, room) : send(res, 404, { error: 'الغرفة غير موجودة' });
    }
    if (url.pathname === '/api/rooms' && req.method === 'POST') {
      const b = await body(req);
      const name = String(b.name || '').trim().slice(0, 40);
      if (!name) return send(res, 400, { error: 'اكتب اسم الغرفة' });
      const room = { id: crypto.randomBytes(12).toString('hex'), name, messages: [] };
      data.rooms.push(room); save(); return send(res, 201, room);
    }
    if (url.pathname === '/api/messages' && req.method === 'POST') {
      const b = await body(req);
      const room = data.rooms.find(r => r.id === b.room);
      const person = personOf(b);
      const text = String(b.text || '').trim().slice(0, 2000);
      if (!room || !person || !text) return send(res, 400, { error: 'تعذر إرسال الرسالة' });
      const message = { id: crypto.randomUUID(), person, text, time: new Date().toISOString() };
      room.messages.push(message);
      if (room.messages.length > 500) room.messages.shift();
      save(); publish(room.id, 'message', message);
      return send(res, 201, message);
    }
    const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
    const file = files[url.pathname];
    if (req.method === 'GET' && file) {
      res.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8' });
      return fs.createReadStream(path.join(root, 'public', file[0])).pipe(res);
    }
    send(res, 404, { error: 'غير موجود' });
  } catch { if (!res.headersSent && !res.destroyed) send(res, 400, { error: 'تعذر إتمام الطلب' }); }
});
const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => console.log('Lamma: http://localhost:' + port));
