import express from 'express';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_META_FILE=path.resolve(__dirname,'..','.local','inspection-links.json');
const RUN_ID_RE=/^[A-Za-z0-9_-]{1,64}$/;
const ALLOWED_DECISIONS=new Set(['confirmed_damage','false_positive','needs_check','clear']);
const ALLOWED_SENSITIVITIES=new Set(['low','balanced','high']);
const fail=(status,message)=>Object.assign(Error(message),{status});

export function isSafeMediaPath(fileRel){
 if(typeof fileRel!=='string'||!fileRel||fileRel.length>200)return false;
 if(fileRel.includes('..')||fileRel.includes('\\')||fileRel.includes('\0')||fileRel.startsWith('/'))return false;
 return /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(fileRel);
}

export function rewriteMediaUrl(url,runId){
 if(typeof url!=='string'||!url)return url;
 const prefix='/api/media/';
 if(url.startsWith(prefix))return '/api/integrations/inspection/media/'+url.slice(prefix.length);
 if(runId&&!url.startsWith('/'))return `/api/integrations/inspection/media/${runId}/${url}`;
 return url;
}

export function rewriteReport(report,meta){
 if(!report||typeof report!=='object')return report;
 const runId=report.run_id;
 const out={...report};
 if(report.artifact_urls&&typeof report.artifact_urls==='object'){
  out.artifact_urls=Object.fromEntries(Object.entries(report.artifact_urls).map(([k,v])=>[k,rewriteMediaUrl(v,runId)]));
 }
 if(Array.isArray(report.new_damage)){
  out.new_damage=report.new_damage.map(item=>({
   ...item,
   ...(item.crop_urls&&typeof item.crop_urls==='object'?{crop_urls:Object.fromEntries(Object.entries(item.crop_urls).map(([k,v])=>[k,rewriteMediaUrl(v,runId)]))}:{})
  }));
 }
 if(meta)out.rental_context=meta;
 return out;
}

export function sanitizeRentalContext(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const str=(v,max=120)=>typeof v==='string'?v.trim().slice(0,max):'';
 const kind=str(raw.rentalKind,32);
 const clean={
  rentalKind:['booking','tool','equipment'].includes(kind)?kind:'',
  rentalId:str(raw.rentalId,80),
  equipmentId:str(raw.equipmentId,80),
  equipmentName:str(raw.equipmentName,120),
  farmerId:str(raw.farmerId,80),
  farmerName:str(raw.farmerName,120),
  note:str(raw.note,300),
 };
 return Object.values(clean).some(Boolean)?clean:null;
}

function createMetaStore(metaFile){
 const readAll=()=>{
  if(!metaFile||!existsSync(metaFile))return{};
  try{const parsed=JSON.parse(readFileSync(metaFile,'utf8'));return parsed&&typeof parsed==='object'?parsed:{}}catch{return{}}
 };
 const writeAll=data=>{
  if(!metaFile)return;
  try{
   mkdirSync(path.dirname(metaFile),{recursive:true});
   writeFileSync(metaFile,JSON.stringify(data,null,2),'utf8');
  }catch{}
 };
 return{
  get(runId){return readAll()[runId]||null},
  all(){return readAll()},
  set(runId,meta){
   if(!RUN_ID_RE.test(runId)||!meta)return;
   const data=readAll();
   data[runId]=meta;
   writeAll(data);
  }
 };
}

export function mountInspection(app,{env=process.env,auth,requireStaff,limited,request=fetch,metaFile=env.INSPECTION_META_FILE||DEFAULT_META_FILE}){
 const base=(env.AGRIVISION_URL||'http://127.0.0.1:8000').replace(/\/$/,'');
 const timeoutMs=Math.max(10000,Number(env.AGRIVISION_TIMEOUT_MS)||180000);
 const metaStore=createMetaStore(metaFile);
 const guard=requireStaff||((req,res,next)=>['staff','admin'].includes(req.identity?.role)?next():next(fail(403,'Return inspection is available to staff and administrators.')));
 const limitInspect=limited?limited(20):(req,res,next)=>next();

 async function callVision(endpoint,{method='GET',body,timeout=15000}={}){
  let response;
  try{
   response=await request(base+endpoint,{
    method,
    headers:body!==undefined?{'Content-Type':'application/json'}:{},
    body:body!==undefined?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(timeout)
   });
  }catch(e){
   if(e?.name==='TimeoutError'||e?.name==='AbortError')throw fail(504,'AgriVision AI took too long to respond. Retry with smaller photos or check the Python server.');
   throw fail(503,`AgriVision AI service is not reachable at ${base}. Start it with start-inspection.ps1 or C:\\Users\\Abel\\Desktop\\Opencv\\opencv\\start_app.bat.`);
  }
  return response;
 }

 app.get('/api/integrations/inspection/status',auth,guard,async(req,res)=>{
  try{
   const response=await callVision('/api/status',{timeout:10000});
   const data=await response.json();
   if(!response.ok)throw fail(response.status,data.error||'AgriVision AI status error.');
   res.json({...data,online:true,service_url:base});
  }catch(e){
   res.json({ok:false,online:false,service_url:base,sample_available:false,error:e.message||'AgriVision AI offline'});
  }
 });

 app.get('/api/integrations/inspection/history',auth,guard,async(req,res)=>{
  const response=await callVision('/api/history',{timeout:15000});
  const data=await response.json();
  if(!response.ok)throw fail(response.status,data.error||'Could not load inspection history.');
  const links=metaStore.all();
  const history=(Array.isArray(data.history)?data.history:[]).map(entry=>({
   ...entry,
   thumb_url:rewriteMediaUrl(entry.thumb_url,entry.run_id),
   rental_context:links[entry.run_id]||null,
  }));
  res.json({history});
 });

 app.get('/api/integrations/inspection/sample/image/:side',auth,guard,async(req,res)=>{
  const side=req.params.side;
  if(!['before','after'].includes(side))throw fail(400,'Sample side must be before or after.');
  const response=await callVision(`/api/sample/image/${side}`,{timeout:15000});
  if(!response.ok)throw fail(response.status,'Sample image not available.');
  const buf=Buffer.from(await response.arrayBuffer());
  res.setHeader('Content-Type',response.headers.get('content-type')||'image/jpeg');
  res.setHeader('Cache-Control','private, max-age=3600');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.send(buf);
 });

 app.get('/api/integrations/inspection/inspections/:runId',auth,guard,async(req,res)=>{
  const runId=req.params.runId;
  if(!RUN_ID_RE.test(runId))throw fail(400,'Invalid inspection ID.');
  const response=await callVision(`/api/inspections/${encodeURIComponent(runId)}`,{timeout:15000});
  const data=await response.json();
  if(!response.ok)throw fail(response.status,data.error||'Inspection not found.');
  res.json(rewriteReport(data,metaStore.get(runId)));
 });

 app.get(/^\/api\/integrations\/inspection\/media\/([A-Za-z0-9_-]{1,64})\/(.+)$/,auth,guard,async(req,res)=>{
  const runId=req.params[0];
  let fileRel;
  try{fileRel=decodeURIComponent(req.params[1])}catch{throw fail(400,'Invalid media path.');}
  if(!RUN_ID_RE.test(runId)||!isSafeMediaPath(fileRel))throw fail(400,'Invalid media path.');
  const response=await callVision(`/api/media/${encodeURIComponent(runId)}/${fileRel.split('/').map(encodeURIComponent).join('/')}`,{timeout:20000});
  if(!response.ok)throw fail(response.status,'Media file not found.');
  const buf=Buffer.from(await response.arrayBuffer());
  res.setHeader('Content-Type',response.headers.get('content-type')||'application/octet-stream');
  res.setHeader('Cache-Control','private, max-age=3600');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.send(buf);
 });

 // Dedicated large JSON limit only for image comparison uploads.
 app.post('/api/integrations/inspection/inspect',auth,guard,limitInspect,express.json({limit:'60mb'}),async(req,res)=>{
  const payload=req.body||{};
  const useSample=Boolean(payload.use_sample);
  if(!useSample&&(typeof payload.before_b64!=='string'||typeof payload.after_b64!=='string'||!payload.before_b64||!payload.after_b64)){
   throw fail(400,'Upload both BEFORE and AFTER photos, or use the built-in sample.');
  }
  const rawOpts=payload.options||{};
  const options={
   sensitivity:ALLOWED_SENSITIVITIES.has(rawOpts.sensitivity)?rawOpts.sensitivity:'balanced',
   use_dinov2:rawOpts.use_dinov2!==false,
   ignore_dirt:Boolean(rawOpts.ignore_dirt),
   use_yolo_damage:Boolean(rawOpts.use_yolo_damage),
   enable_ecc:rawOpts.enable_ecc!==false,
   use_zero_dce:Boolean(rawOpts.use_zero_dce),
   use_crack_detection:rawOpts.use_crack_detection!==false,
  };
  const forward={
   use_sample:useSample,
   ...(!useSample?{
    before_b64:payload.before_b64,
    after_b64:payload.after_b64,
    before_name:typeof payload.before_name==='string'?payload.before_name.slice(0,80):'before.jpg',
    after_name:typeof payload.after_name==='string'?payload.after_name.slice(0,80):'after.jpg',
   }:{}),
   options,
  };
  const response=await callVision('/api/inspect',{method:'POST',body:forward,timeout:timeoutMs});
  const data=await response.json();
  if(!response.ok)throw fail(response.status,data.error||'Inspection failed.');
  const rentalContext=sanitizeRentalContext(payload.rental_context);
  if(rentalContext&&data.run_id){
   metaStore.set(data.run_id,{
    ...rentalContext,
    inspectedBy:req.identity?.name||req.identity?.user?.email||req.identity?.role||'Staff',
    linkedAt:new Date().toISOString(),
   });
  }
  res.json(rewriteReport(data,rentalContext?metaStore.get(data.run_id):null));
 });

 app.post('/api/integrations/inspection/inspections/:runId/review',auth,guard,express.json({limit:'16kb'}),async(req,res)=>{
  const runId=req.params.runId;
  if(!RUN_ID_RE.test(runId))throw fail(400,'Invalid inspection ID.');
  const{region_id,decision,note}=req.body||{};
  if(!Number.isInteger(region_id)||!ALLOWED_DECISIONS.has(decision))throw fail(400,'Provide a valid region ID and review decision.');
  const response=await callVision(`/api/inspections/${encodeURIComponent(runId)}/review`,{
   method:'POST',
   body:{region_id,decision,note:typeof note==='string'?note.slice(0,400):''},
   timeout:15000
  });
  const data=await response.json();
  if(!response.ok)throw fail(response.status,data.error||'Could not save review decision.');
  res.json({ok:true,report:rewriteReport(data.report,metaStore.get(runId))});
 });
}
