import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { rmSync } from 'node:fs';
import { createCustomApp } from '../src/custom-app.js';
import { isSafeMediaPath, rewriteMediaUrl, rewriteReport, sanitizeRentalContext } from '../src/inspection-routes.js';

function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('inspection helpers validate paths and rewrite media URLs', () => {
  assert.equal(isSafeMediaPath('annotated_after.jpg'), true);
  assert.equal(isSafeMediaPath('crops/region_1_before.jpg'), true);
  assert.equal(isSafeMediaPath('../secret.txt'), false);
  assert.equal(isSafeMediaPath('crops\\region_1.jpg'), false);
  assert.equal(isSafeMediaPath('/etc/passwd'), false);

  assert.equal(
    rewriteMediaUrl('/api/media/run_1/annotated_after.jpg', 'run_1'),
    '/api/integrations/inspection/media/run_1/annotated_after.jpg'
  );

  const rewritten = rewriteReport({
    run_id: 'run_1',
    artifact_urls: { annotated_after: '/api/media/run_1/annotated_after.jpg' },
    new_damage: [{ id: 1, crop_urls: { before: '/api/media/run_1/crops/region_1_before.jpg' } }],
  }, { rentalId: 'AF-1001' });

  assert.equal(rewritten.artifact_urls.annotated_after, '/api/integrations/inspection/media/run_1/annotated_after.jpg');
  assert.equal(rewritten.new_damage[0].crop_urls.before, '/api/integrations/inspection/media/run_1/crops/region_1_before.jpg');
  assert.equal(rewritten.rental_context.rentalId, 'AF-1001');

  assert.equal(sanitizeRentalContext({}), null);
  assert.equal(sanitizeRentalContext({ rentalKind: 'invalid', rentalId: ' B1 ' }).rentalKind, '');
  assert.equal(sanitizeRentalContext({ rentalKind: 'tool', rentalId: 'T-1' }).rentalKind, 'tool');
});

test('inspection routes enforce auth, role guard, large upload limit, and metadata linking', async () => {
  const tokenCustomer = 'a'.repeat(64);
  const tokenStaff = 'b'.repeat(64);
  const metaFile = path.join(os.tmpdir(), `agri-inspect-test-${Date.now()}.json`);

  const repo = {
    async session(hash) {
      if (!hash) return null;
      const crypto = await import('node:crypto');
      const d = (t) => crypto.createHash('sha256').update(t).digest('hex');
      if (hash === d(tokenCustomer)) return { id: 'u1', name: 'Customer', role: 'customer' };
      if (hash === d(tokenStaff)) return { id: 'u2', name: 'Staff Member', role: 'staff' };
      return null;
    },
  };

  let lastInspectBody = null;
  const fakeFetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/api/status')) {
      return new Response(JSON.stringify({ ok: true, engine: { dinov2: { loaded: true } }, sample_available: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.endsWith('/api/inspect')) {
      lastInspectBody = JSON.parse(init.body);
      return new Response(JSON.stringify({
        run_id: '20261219_test01',
        inspection_status: 'NO_SIGNIFICANT_CHANGE',
        change_percentage: 0.1,
        artifact_urls: { annotated_after: '/api/media/20261219_test01/annotated_after.jpg' },
        new_damage: [],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.endsWith('/api/history')) {
      return new Response(JSON.stringify({
        history: [{
          run_id: '20261219_test01',
          inspection_status: 'NO_SIGNIFICANT_CHANGE',
          thumb_url: '/api/media/20261219_test01/annotated_after.jpg',
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('/api/media/20261219_test01/annotated_after.jpg')) {
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }
    return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  };

  const app = createCustomApp(
    { AGRIVISION_URL: 'http://vision.local:8000', INSPECTION_META_FILE: metaFile },
    fakeFetch,
    repo
  );
  const { server, url } = await startServer(app);
  try {
    // 1. Unauthenticated rejected
    let res = await fetch(`${url}/api/integrations/inspection/status`);
    assert.equal(res.status, 401);

    // 2. Customer rejected
    res = await fetch(`${url}/api/integrations/inspection/status`, {
      headers: { Authorization: `Bearer ${tokenCustomer}` },
    });
    assert.equal(res.status, 403);

    // 3. Staff status succeeds
    res = await fetch(`${url}/api/integrations/inspection/status`, {
      headers: { Authorization: `Bearer ${tokenStaff}` },
    });
    assert.equal(res.status, 200);
    let data = await res.json();
    assert.equal(data.online, true);
    assert.equal(data.sample_available, true);

    // 4. Staff inspect with payload > 32kb succeeds and saves rental context
    const bigDataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(45000);
    res = await fetch(`${url}/api/integrations/inspection/inspect`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenStaff}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        before_b64: bigDataUrl,
        after_b64: bigDataUrl,
        before_name: 'checkout.jpg',
        after_name: 'return.jpg',
        options: { sensitivity: 'high', use_crack_detection: true },
        rental_context: { rentalKind: 'tool', rentalId: 'TOOL-99', equipmentName: 'Battery Sprayer', farmerName: 'Ramesh' },
      }),
    });
    assert.equal(res.status, 200);
    data = await res.json();
    assert.equal(data.artifact_urls.annotated_after, '/api/integrations/inspection/media/20261219_test01/annotated_after.jpg');
    assert.equal(data.rental_context.rentalId, 'TOOL-99');
    assert.equal(data.rental_context.inspectedBy, 'Staff Member');
    assert.equal(lastInspectBody.options.sensitivity, 'high');

    // 5. History includes rewritten URL and persisted rental context
    res = await fetch(`${url}/api/integrations/inspection/history`, {
      headers: { Authorization: `Bearer ${tokenStaff}` },
    });
    assert.equal(res.status, 200);
    data = await res.json();
    assert.equal(data.history[0].thumb_url, '/api/integrations/inspection/media/20261219_test01/annotated_after.jpg');
    assert.equal(data.history[0].rental_context.equipmentName, 'Battery Sprayer');

    // 6. Media path traversal blocked
    res = await fetch(`${url}/api/integrations/inspection/media/20261219_test01/..%2Fsecret.txt`, {
      headers: { Authorization: `Bearer ${tokenStaff}` },
    });
    assert.equal(res.status, 400);

    // 7. Valid media served
    res = await fetch(`${url}/api/integrations/inspection/media/20261219_test01/annotated_after.jpg`, {
      headers: { Authorization: `Bearer ${tokenStaff}` },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
  } finally {
    server.close();
    rmSync(metaFile, { force: true });
  }
});


test('Supabase inspection checks the authenticated profile role', async () => {
  const { createApp } = await import('../src/app.js');
  let role = 'customer';
  const request = async (url) => {
    const target = String(url);
    if(target.endsWith('/auth/v1/user'))return Response.json({id:'user-1'});
    if(target.includes('/rest/v1/agri_profiles?'))return Response.json([{role}]);
    if(target.endsWith('/api/status'))return Response.json({ok:true});
    throw Error('Unexpected request');
  };
  const {server,url} = await startServer(createApp({SUPABASE_URL:'http://supabase.local',SUPABASE_PUBLISHABLE_KEY:'test'},request));
  try {
    const headers={Authorization:'Bearer session-token'};
    assert.equal((await fetch(url+'/api/integrations/inspection/status',{headers})).status,403);
    role='staff';
    const response=await fetch(url+'/api/integrations/inspection/status',{headers});
    assert.equal(response.status,200);
    assert.equal((await response.json()).online,true);
  } finally {server.close();}
});
