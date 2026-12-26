const $ = id => document.getElementById(id);
const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
function read(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
let me = read('lamma-person', null) || { personId: uid(), name: 'ضيف ' + Math.floor(1000 + Math.random() * 9000) };
write('lamma-person', me);
let rooms = read('lamma-rooms', [{ id: 'lobby', name: 'الساحة العامة' }]);
if (!rooms.some(r => r.id === 'lobby')) rooms.unshift({ id: 'lobby', name: 'الساحة العامة' });
let current = 'lobby', stream = null, generation = 0, known = new Set(), mode = '', toastTimer;
function toast(s) { $('toast').textContent = s; $('toast').style.display = 'block'; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').style.display = 'none', 3000); }
async function api(url, data) {
  const res = await fetch(url, data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {});
  const out = await res.json();
  if (!res.ok) throw Error(out.error || 'تعذر الاتصال');
  return out;
}
function profile() { $('myName').textContent = me.name; $('myAvatar').textContent = me.name[0]; }
function renderRooms() {
  $('rooms').replaceChildren();
  $('roomCount').textContent = rooms.length.toLocaleString('ar');
  for (const r of rooms) {
    const b = document.createElement('button'); b.className = 'room-link' + (r.id === current ? ' active' : '');
    const h = document.createElement('span'); h.className = 'hash'; h.textContent = '#';
    const title = document.createElement('span'); title.className = 'room-title'; title.textContent = r.name;
    b.append(h, title); b.onclick = () => openRoom(r.id); $('rooms').append(b);
  }
}
function remember(r) {
  const old = rooms.find(x => x.id === r.id);
  if (old) old.name = r.name; else rooms.push({ id: r.id, name: r.name });
  write('lamma-rooms', rooms);
}
function appendMessage(m) {
  if (known.has(m.id)) return;
  known.add(m.id); $('welcome').hidden = true;
  const row = document.createElement('article'); row.className = 'message' + (m.person.id === me.personId ? ' mine' : '');
  const av = document.createElement('div'); av.className = 'avatar'; av.textContent = m.person.name[0];
  const bubble = document.createElement('div'); bubble.className = 'bubble';
  const meta = document.createElement('div'); meta.className = 'meta';
  const name = document.createElement('span'); name.textContent = m.person.id === me.personId ? 'أنت' : m.person.name;
  const time = document.createElement('time'); time.textContent = new Date(m.time).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
  meta.append(name, time);
  const content = document.createElement('div'); content.className = 'message-text'; content.textContent = m.text;
  bubble.append(meta, content); row.append(av, bubble); $('messages').append(row);
  $('timeline').scrollTop = $('timeline').scrollHeight;
}
function connect(gen) {
  const params = new URLSearchParams({ room: current, ...me });
  stream = new EventSource('/api/events?' + params);
  stream.onopen = () => { if (gen === generation) $('connection').textContent = 'متصل بمساحة لَمّة'; };
  stream.onerror = () => { if (gen === generation) { $('connection').textContent = 'جارٍ إعادة الاتصال'; $('online').textContent = 'جارٍ إعادة الاتصال'; } };
  stream.addEventListener('presence', e => {
    if (gen !== generation) return;
    const n = JSON.parse(e.data).length;
    $('online').textContent = n.toLocaleString('ar') + ' متصل في الغرفة';
  });
  stream.addEventListener('message', e => { if (gen === generation) appendMessage(JSON.parse(e.data)); });
}
async function openRoom(id) {
  const gen = ++generation;
  if (stream) stream.close();
  $('sidebar').classList.remove('open');
  $('online').textContent = 'جارٍ الاتصال';
  current = id; renderRooms();
  $('roomName').textContent = rooms.find(r => r.id === id)?.name || 'الغرفة';
  $('messages').replaceChildren(); known = new Set(); $('welcome').hidden = false;
  try {
    const r = await api('/api/room?id=' + encodeURIComponent(id));
    if (gen !== generation) return;
    remember(r); renderRooms(); $('roomName').textContent = r.name;
    for (const m of r.messages) appendMessage(m);
    connect(gen);
  } catch (e) {
    if (gen !== generation) return;
    toast(e.message);
    if (id !== 'lobby') { rooms = rooms.filter(r => r.id !== id); write('lamma-rooms', rooms); openRoom('lobby'); }
    else $('connection').textContent = 'تعذر الاتصال بالخادم';
  }
}
function dialog(kind) {
  mode = kind; $('error').textContent = ''; $('dialogInput').readOnly = false;
  $('dialogInput').value = ''; $('dialogInput').maxLength = 40;
  const config = {
    create: ['إنشاء غرفة', 'اختر اسماً للغرفة وشاركها مع أصدقائك.', 'اسم الغرفة', 'إنشاء'],
    join: ['الانضمام إلى غرفة', 'الصق رمز الغرفة أو رابط الدعوة الذي وصلك.', 'رمز الغرفة أو الرابط', 'انضمام'],
    name: ['تعديل اسمك', 'سيظهر هذا الاسم للأشخاص في الغرفة.', 'اسمك', 'حفظ'],
    invite: ['دعوة صديق', 'انسخ الرابط وشاركه مع أصدقائك. يجب أن يكون الموقع متاحاً لهم عبر الشبكة نفسها أو عبر استضافة عامة.', '', 'نسخ الرابط']
  }[kind];
  $('dialogTitle').textContent = config[0]; $('dialogDesc').textContent = config[1];
  $('dialogInput').placeholder = config[2]; $('confirm').textContent = config[3];
  $('dialogInput').dir = kind === 'invite' ? 'ltr' : 'auto';
  if (kind === 'name') $('dialogInput').value = me.name;
  if (kind === 'join') $('dialogInput').maxLength = 500;
  if (kind === 'invite') {
    const u = new URL(location.href); u.search = ''; u.searchParams.set('room', current);
    $('dialogInput').value = u.href; $('dialogInput').readOnly = true; $('dialogInput').maxLength = 500;
  }
  $('dialog').showModal(); $('dialogInput').focus(); if (kind === 'invite') $('dialogInput').select();
}
$('dialogForm').onsubmit = async e => {
  e.preventDefault();
  const value = $('dialogInput').value.trim();
  if (!value) { $('error').textContent = 'يرجى إدخال قيمة'; return; }
  try {
    if (mode === 'create') {
      const r = await api('/api/rooms', { name: value }); remember(r); $('dialog').close(); openRoom(r.id); return;
    }
    if (mode === 'join') {
      let id = value;
      try { id = new URL(value).searchParams.get('room') || ''; } catch {}
      const r = await api('/api/room?id=' + encodeURIComponent(id)); remember(r); $('dialog').close(); openRoom(r.id); return;
    }
    if (mode === 'name') {
      me.name = value.slice(0, 32); write('lamma-person', me); profile(); $('dialog').close(); openRoom(current); return;
    }
    if (mode === 'invite') {
      try { await navigator.clipboard.writeText(value); }
      catch { $('dialogInput').select(); if (!document.execCommand('copy')) { $('error').textContent = 'حدد الرابط وانسخه يدوياً'; return; } }
      $('dialog').close(); toast('تم نسخ رابط الدعوة');
    }
  } catch (err) { $('error').textContent = err.message; }
};
$('cancel').onclick = () => $('dialog').close();
$('newRoom').onclick = () => dialog('create'); $('joinRoom').onclick = () => dialog('join');
$('editName').onclick = () => dialog('name'); $('invite').onclick = $('welcomeInvite').onclick = () => dialog('invite');
$('menu').onclick = () => $('sidebar').classList.toggle('open');
$('composer').onsubmit = async e => {
  e.preventDefault(); const text = $('text').value.trim(); if (!text) return;
  const room = current; $('text').value = '';
  try { const m = await api('/api/messages', { room, ...me, text }); if (current === room) appendMessage(m); }
  catch (err) { if (!$('text').value) $('text').value = text; toast(err.message); }
};
$('text').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('composer').requestSubmit(); } };
profile();
openRoom(new URL(location.href).searchParams.get('room') || 'lobby');
