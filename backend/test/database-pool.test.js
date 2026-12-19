import {EventEmitter} from 'node:events';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDatabasePool} from '../src/database-pool.js';

test('idle Supabase ECONNRESET cannot crash the backend or leak connection credentials',()=>{
 class Pool extends EventEmitter{constructor(options){super();this.options=options}}
 let warning;
 const pool=createDatabasePool({connectionString:'private-connection'},Pool,message=>warning=message);
 assert.doesNotThrow(()=>pool.emit('error',Object.assign(Error('private-connection'),{code:'ECONNRESET'})));
 assert.match(warning,/ECONNRESET/);assert.doesNotMatch(warning,/private-connection/);
});

test('connection resets on a checked-out client are handled while awaiting a local model',()=>{
 class Pool extends EventEmitter{}
 const pool=createDatabasePool({},Pool,()=>{}),client=new EventEmitter();
 pool.emit('connect',client);
 assert.doesNotThrow(()=>client.emit('error',Object.assign(Error('read ECONNRESET'),{code:'ECONNRESET'})));
 assert.equal(client.agriConnectionFailed,true);
});
