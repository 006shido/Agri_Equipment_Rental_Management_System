const $ = id => document.getElementById(id);
let data = { messages:[], bookings:[], machines:[], settings:{} };
let selected = 'demo-farmer-1';
const farmers = [{id:'demo-farmer-1',name:'Farmer 1',initial:'F1'},{id:'demo-farmer-2',name:'Farmer 2',initial:'F2'}];
function element(tag, text, className) {
  const el = document.createElement(tag); if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg','use');
  use.setAttribute('href','#'+name); svg.append(use); svg.setAttribute('aria-hidden','true'); return svg;
}
function time(iso) {
  return new Date(iso).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
}
function bubble(text, direction, at) {
  const box = element('div',undefined,'message '+direction);
  box.append(element('p',text));
  const meta = element('div',undefined,'message-meta');
  meta.append(element('span',time(at)));
  if (direction === 'outgoing') meta.append(icon('check'));
  box.append(meta); return box;
}
function renderContacts() {
  const list = $('contacts'); list.replaceChildren();
  const search = $('search-input').value.trim().toLowerCase();
  for (const [i, f] of farmers.entries()) {
    if (!f.name.toLowerCase().includes(search)) continue;
    const history = data.messages.filter(m => m.from === f.id);
    const last = history.at(-1);
    const btn = element('button',undefined,'contact'+(selected === f.id ? ' selected' : ''));
    btn.type = 'button'; btn.setAttribute('aria-pressed',String(selected === f.id));
    const avatar = element('span',f.initial,'avatar'+(i ? ' alt' : ''));
    const copy = element('div',undefined,'contact-copy');
    const title = element('div',undefined,'contact-title');
    title.append(element('span',f.name),element('span',last ? time(last.at) : '', 'contact-time'));
    copy.append(title,element('div',last ? last.text : 'Start a conversation','preview'));
    btn.append(avatar,copy);
    btn.addEventListener('click',()=>{ selected=f.id; document.querySelector('.app-shell').dataset.view='chat'; render(); if (!matchMedia('(max-width:650px)').matches) $('input').focus(); });
    list.append(btn);
  }
  if (!list.children.length) list.append(element('p','No matching chats','list-footer'));
}
function render() {
  renderContacts();
  $('bot-name').textContent = data.settings.name || 'Dharti Agri Rentals';
  const farmer = farmers.find(f=>f.id === selected);
  $('chat-subtitle').textContent = 'Bot · Chatting as '+farmer.name;
  const chat = $('chat'); chat.replaceChildren();
  const messages = data.messages.filter(m=>m.from === selected);
  chat.append(element('div','LOCAL DEMO','day-label'));
  if (!messages.length) {
    chat.append(element('p','This is a local WhatsApp-style simulation. Send hi to start the bot conversation.','notice'));
    const quick = element('button','Send hi','quick');
    quick.type='button'; quick.addEventListener('click',()=>send('hi')); chat.append(quick);
  }
  for (const m of messages) chat.append(bubble(m.text,'outgoing',m.at),bubble(m.reply,'incoming',m.at));
  chat.scrollTop = chat.scrollHeight;
}
async function refresh() {
  const res = await fetch('/api/state');
  if (!res.ok) throw new Error('Could not load demo');
  data = await res.json(); data.settings ||= {}; render();
}
async function post(url, body) {
  const res = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Request failed'); return result;
}
let sending = false;
async function send(text) {
  if (sending || !text.trim()) return;
  sending=true; $('error').textContent='';
  try {
    await post('/webhook',{object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{messages:[{id:crypto.randomUUID(),from:selected,type:'text',text:{body:text}}]}}]}]});
    $('input').value=''; await refresh();
  } catch(e) { $('error').textContent=e.message; }
  finally { sending=false; }
}
$('form').addEventListener('submit',e=>{e.preventDefault(); send($('input').value.trim());});
$('search-input').addEventListener('input',renderContacts);
$('mobile-back').addEventListener('click',()=>{ document.querySelector('.app-shell').dataset.view='list'; renderContacts(); });
$('mobile-setup').addEventListener('click',()=>setup(true));
function setup(open) {
  $('setup-panel').hidden=!open;
  $('setup-toggle').setAttribute('aria-expanded',String(open));
  $('rail-setup').classList.toggle('active',open);
  document.querySelector('.rail-btn[title="Chats"]').classList.toggle('active',!open);
  if(open) {
    $('setting-name').value=data.settings.name || '';
    $('setting-welcome').value=data.settings.welcome || '';
    $('setting-menu').value=data.settings.menu || '';
    $('settings-status').textContent='';
    $('setting-name').focus();
  }
}
$('setup-toggle').addEventListener('click',()=>setup($('setup-panel').hidden));
$('rail-setup').addEventListener('click',()=>setup($('setup-panel').hidden));
$('close-setup').addEventListener('click',()=>setup(false));
document.querySelector('.rail-btn[title="Chats"]').addEventListener('click',()=>setup(false));
$('settings-form').addEventListener('submit',async e=>{
  e.preventDefault(); $('settings-status').textContent='';
  try {
    await post('/api/settings',{name:$('setting-name').value,welcome:$('setting-welcome').value,menu:$('setting-menu').value});
    await refresh(); $('settings-status').textContent='Settings saved. Send hi to see the new greeting.';
  } catch(e) { $('settings-status').textContent=e.message; }
});
$('reset').addEventListener('click',()=>{
  $('reset-settings').checked=false; $('clear-error').textContent=''; $('clear-dialog').showModal();
});
$('cancel-clear').addEventListener('click',()=>$('clear-dialog').close());
$('confirm-clear').addEventListener('click',async()=>{
  $('confirm-clear').disabled=true;
  try {
    await post('/api/reset',{resetSettings:$('reset-settings').checked});
    selected='demo-farmer-1'; $('input').value=''; $('search-input').value='';
    setup(false); await refresh(); $('clear-dialog').close();
  } catch(e) { $('clear-error').textContent=e.message; }
  finally { $('confirm-clear').disabled=false; }
});
refresh().catch(e=>{ $('error').textContent=e.message; });
