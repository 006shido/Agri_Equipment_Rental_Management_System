import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWhatsappAI,normalizeSpokenPhone} from '../src/whatsapp-ai.js';
import {guestConversation} from '../src/whatsapp-guest.js';
const rows={equipment:[{id:'T1',type:'Tractor',status:'Available'}],tariffs:[{equipment_type:'Tractor',rate:1000,billing_unit:'hour',effective_from:'2020-01-01'}],bookings:[]};
const saved={contact:{name:'Visitor',phone:'9876543210'},session:{step:'machine',draft:{}}};
test('WhatsApp uses the server-selected local model and only public rental context',async()=>{
 let requestBody;
 const ai=createWhatsappAI({OLLAMA_MODEL:'qwen2.5-coder:7b'},async(url,options)=>{assert.equal(url,'http://127.0.0.1:11434/api/chat');requestBody=JSON.parse(options.body);return Response.json({message:{content:JSON.stringify({kind:'question',reply:'Tractor rate is ₹1000 per hour.',input:''})}})});
 const reply=await ai(saved,rows,'tractor ka rate kya hai?');assert.match(reply.reply,/1000/);assert.equal(requestBody.model,'qwen2.5-coder:7b');assert.equal(requestBody.format.type,'object');assert.doesNotMatch(requestBody.messages[0].content,/9876543210/);
});
test('AI can normalize Hinglish requests but cannot synthesize a YES confirmation',async()=>{
 let content={kind:'booking',input:'tractor for 3 hours tomorrow',reply:''};
 const ai=createWhatsappAI({},async()=>Response.json({message:{content:JSON.stringify(content)}}));
 assert.equal((await ai(saved,rows,'mujhe kal teen ghante tractor chahiye')).input,'tractor for 3 hours tomorrow');
 content={kind:'input',input:'YES',reply:''};assert.equal(await ai({...saved,session:{step:'area'}},rows,'teen ghante'),null);
});
test('explicit confirmation bypasses the language model and questions cannot create requests',async()=>{
 const ai=createWhatsappAI({},()=>{throw Error('Explicit confirmation must not call the model')});assert.equal(await ai({...saved,session:{step:'confirm'}},rows,'YES'),null);
 const result=await guestConversation(saved,rows,{id:'1',text:'rate kya hai?'},()=>{throw Error('Questions must never create requests')},new Date(),async()=>({reply:'₹1000 per hour.'}));assert.equal(result.state,saved);assert.equal(result.requestId,undefined);
});
test('model downtime preserves guided input and explains an unavailable answer',async()=>{
 const ai=createWhatsappAI({},async()=>{throw Error('offline')});assert.equal(await ai(saved,rows,'1'),null);assert.equal((await ai(saved,rows,'rate kya hai?')).unavailable,true);
});
test('English and Hindi spoken digits are normalized without account lookup',()=>{
 assert.equal(normalizeSpokenPhone('nine eight seven six five four three two one zero'),'9876543210');
 assert.equal(normalizeSpokenPhone('नौ आठ सात छह पांच चार तीन दो एक शून्य'),'9876543210');
 assert.equal(normalizeSpokenPhone('+९१ ९८७६५४३२१०'),'9876543210');
});
