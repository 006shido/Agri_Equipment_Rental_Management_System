import {resolveApiBase} from './api-base.js';
const base=resolveApiBase(import.meta.env.VITE_API_URL,typeof location==='undefined'?'localhost':location.hostname);
export function savedSession(){try{const s=JSON.parse(sessionStorage.getItem('agrirent-session')||'null');return s&&s.expires_at>Date.now()/1000?s:null}catch{return null}}
export async function api(path:string,options:RequestInit={}){
  const session=savedSession();
  let response:Response;
  try{
    response=await fetch(base+path,{...options,headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session.access_token}`} :{}),...options.headers},signal:options.signal||AbortSignal.timeout(130000)});
  }catch(e){
    if((e as Error).name==='AbortError'||(e as Error).name==='TimeoutError')throw e;
    throw Error('Unable to reach the API through this page. Refresh the forwarded link and check that the backend is running on port 3001.');
  }
  let data:any;
  const contentType=response.headers.get('content-type')||'';
  try{
    if(!contentType.includes('application/json')){
      const body=(await response.text()).trim();
      const proxyFailure=response.status>=500||!body||/^<!doctype|^<html/i.test(body);
      throw Object.assign(Error(proxyFailure?'The API server is not reachable. Start the backend on port 3001 and refresh this page.':'The API returned an invalid response.'),{status:response.status,retryAfter:Number(response.headers.get('retry-after'))||0});
    }
    data=await response.json();
  }catch(error){
    if(error instanceof Error&&'status' in error)throw error;
    throw Object.assign(Error(response.status===429?'Too many requests. Wait before retrying.':'The API returned an invalid response. Start the backend on port 3001 and refresh this page.'),{status:response.status,retryAfter:Number(response.headers.get('retry-after'))||0});
  }
  if(!response.ok)throw Object.assign(Error(data.error||'Request failed'),{code:data.code,status:response.status,retryAfter:Number(data.retryAfter)||Number(response.headers.get('retry-after'))||0});
  return data;
}

export async function apiBlob(path:string,options:RequestInit={}){
  const session=savedSession();
  const relative=path.startsWith('/api/')?path.slice(4):path;
  if(!relative.startsWith('/integrations/inspection/'))throw Error('Invalid inspection media path.');
  const response=await fetch(base+relative,{...options,headers:{...(session?{Authorization:`Bearer ${session.access_token}`} :{}),...options.headers},signal:options.signal||AbortSignal.timeout(30000)});
  if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.error||'Could not load inspection image.');}
  return response.blob();
}
