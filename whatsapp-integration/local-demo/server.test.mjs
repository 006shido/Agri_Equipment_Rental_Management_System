import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
test('HTTP webhook confirms a booking and deduplicates retries', async () => {
  const temp = mkdtempSync(path.join(tmpdir(), 'agri-demo-'));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: dir, env: { ...process.env, PORT: '0', DEMO_STATE_FILE: path.join(temp, 'state.json') },
    stdio: ['ignore','pipe','pipe']
  });
  try {
    const url = await new Promise((resolve, reject) => {
      child.stdout.on('data', chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) resolve(match[0]);
      });
      child.once('error', reject);
      child.once('exit', code => reject(new Error('Server exited: ' + code)));
    });
    const page = await fetch(url); assert.equal(page.status, 200);
    assert.match(await page.text(), /Dharti WhatsApp Bot/);
    const send = async (text, id) => {
      const body = { object:'whatsapp_business_account', entry:[{ changes:[{ field:'messages',
        value:{ messages:[{ id, from:'demo-farmer-1', type:'text', text:{body:text} }] } }] }] };
      const res = await fetch(url + '/webhook', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      assert.equal(res.status,200); return res.json();
    };
    for (const [i, text] of ['hi','1','Sehore','3','2099-01-01','YES'].entries()) await send(text,'test-' + i);
    assert.equal((await send('YES','test-5')).duplicate,true);
    const state = await (await fetch(url + '/api/state')).json();
    assert.equal(state.bookings.length,1); assert.equal(state.bookings[0].amount,2700);
    const settings = { name:'Farm Bot', welcome:'Welcome farmer', menu:'1. Seed Drill' };
    const saved = await fetch(url + '/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(settings)});
    assert.equal(saved.status,200);
    assert.match((await send('hi','test-7')).reply,/Welcome farmer/);
    const invalid = await fetch(url + '/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    assert.equal(invalid.status,400);
    const reset = async resetSettings => fetch(url + '/api/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resetSettings})});
    assert.equal((await reset(false)).status,200);
    let cleared = await (await fetch(url + '/api/state')).json();
    assert.equal(cleared.messages.length,0); assert.equal(cleared.bookings.length,0); assert.equal(cleared.settings.name,'Farm Bot');
    assert.equal((await reset(true)).status,200);
    cleared = await (await fetch(url + '/api/state')).json();
    assert.equal(cleared.settings.name,'Dharti Agri Rentals');
  } finally {
    child.kill();
    if (child.exitCode === null && child.signalCode === null) await new Promise(resolve => child.once('exit',resolve));
    rmSync(temp,{recursive:true,force:true});
  }
});
