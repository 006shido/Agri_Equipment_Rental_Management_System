import React,{useEffect,useRef,useState} from 'react';
import {Mic,Square,LoaderCircle,X} from 'lucide-react';
import {api} from './api';

export default function VoiceDictation({token,language,disabled,onTranscript,onError,onBusyChange}:{token:string,language:string,disabled:boolean,onTranscript:(text:string)=>void,onError:(text:string)=>void,onBusyChange:(value:boolean)=>void}){
 const[status,setStatus]=useState<'idle'|'starting'|'recording'|'transcribing'>('idle');
 const[seconds,setSeconds]=useState(0);
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),chunks=useRef<Blob[]>([]),limit=useRef<ReturnType<typeof setTimeout>|null>(null),clock=useRef<ReturnType<typeof setInterval>|null>(null),controller=useRef<AbortController|null>(null),discard=useRef(false),mounted=useRef(true),starting=useRef(false);
 function release(){stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;if(limit.current)clearTimeout(limit.current);if(clock.current)clearInterval(clock.current)}
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;discard.current=true;controller.current?.abort();if(recorder.current?.state==='recording')recorder.current.stop();release()}},[]);
 useEffect(()=>{onBusyChange(status!=='idle')},[status,onBusyChange]);
 function stop(cancel=false){discard.current=cancel;if(recorder.current?.state==='recording')recorder.current.stop()}
 async function start(){
  if(disabled||starting.current||status!=='idle')return;
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){onError('Microphone access needs HTTPS or localhost. Open the secure forwarded link and allow the microphone.');return}
  if(typeof MediaRecorder==='undefined'){onError('Audio recording is not supported in this browser. Use a current Chrome, Edge, Safari or Firefox browser.');return}
  starting.current=true;discard.current=false;setStatus('starting');onError('');
  try{
   const media=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
   if(!mounted.current){media.getTracks().forEach(t=>t.stop());return}
   stream.current=media;chunks.current=[];
   const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
   const recording=new MediaRecorder(media,mimeType?{mimeType}:undefined);recorder.current=recording;
   recording.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data)};
   recording.onstop=async()=>{
    release();recorder.current=null;
    if(!mounted.current)return;
    if(discard.current){setStatus('idle');return}
    const blob=new Blob(chunks.current,{type:recording.mimeType||'audio/webm'});chunks.current=[];
    if(!blob.size){onError('No audio was recorded. Please try again.');setStatus('idle');return}
    setStatus('transcribing');controller.current=new AbortController();
    try{
     const result=await api('/public/whatsapp/transcribe?language='+encodeURIComponent(language),{method:'POST',headers:{'Content-Type':blob.type,'X-WhatsApp-Session':token},body:blob,signal:controller.current.signal});
     if(mounted.current)onTranscript(result.text);
    }catch(e){if(mounted.current&&(e as Error).name!=='AbortError')onError((e as Error).message)}
    finally{controller.current=null;if(mounted.current)setStatus('idle')}
   };
   recording.onerror=()=>{discard.current=true;release();if(mounted.current){onError('Microphone recording failed. Please try again.');setStatus('idle')}};
   recording.start(1000);setSeconds(0);setStatus('recording');
   clock.current=setInterval(()=>setSeconds(s=>s+1),1000);
   limit.current=setTimeout(()=>stop(),40000);
  }catch(e){release();if(mounted.current){onError((e as Error).name==='NotAllowedError'?'Microphone permission was denied. Allow it in your browser settings and retry.':'Unable to access the microphone. Check that a microphone is connected and available.');setStatus('idle')}}
  finally{starting.current=false}
 }
 return <div className={'wa-dictation '+status}>
  <button type="button" className="wa-mic-button" aria-label={status==='recording'?'Stop dictation':'Dictate a message'} title={status==='recording'?'Stop and transcribe':'Dictate in English, Hindi or Hinglish'} aria-pressed={status==='recording'} disabled={status==='transcribing'||status==='starting'||(disabled&&status==='idle')} onClick={()=>status==='recording'?stop():start()}>{status==='recording'?<Square size={18}/>:status==='transcribing'||status==='starting'?<LoaderCircle size={19}/>:<Mic size={21}/>}</button>
  {status!=='idle'&&<div className="wa-dictation-status" role="status"><span>{status==='recording'?`Listening · ${seconds}s / 40s`:status==='starting'?'Opening microphone…':'Transcribing locally…'}</span>{status==='recording'&&<button type="button" onClick={()=>stop(true)} aria-label="Discard recording"><X size={14}/></button>}</div>}
 </div>;
}
