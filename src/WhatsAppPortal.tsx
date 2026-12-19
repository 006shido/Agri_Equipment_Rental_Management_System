import React,{useEffect,useRef,useState} from 'react';
import {CheckCheck,Leaf,Send} from 'lucide-react';
import {api} from './api';
import VoiceDictation from './VoiceDictation';
import './whatsapp-portal.css';
import './whatsapp-customer.css';

type ChatMessage={id:string,role:'user'|'assistant',text:string};
const greeting='नमस्ते! Welcome to Dharti Agri Rentals. I can help you request farm equipment. What is your name?';
const storageKey='agrirent-whatsapp-guest';
export default function WhatsAppPortal(){
 const[token,setToken]=useState('');
 const[messages,setMessages]=useState<ChatMessage[]>([{id:'welcome',role:'assistant',text:greeting}]);
 const[text,setText]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const[attempt,setAttempt]=useState(0);
 const[dictating,setDictating]=useState(false),[language,setLanguage]=useState('auto');
 const pending=useRef<{id:string,text:string}|null>(null),bottom=useRef<HTMLDivElement>(null),page=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const viewport=window.visualViewport;if(!viewport)return;
  const resize=()=>page.current?.style.setProperty('--wa-page-height',viewport.height+'px');
  resize();viewport.addEventListener('resize',resize);
  return()=>viewport.removeEventListener('resize',resize);
 },[]);
 useEffect(()=>{
  let active=true;
  async function connect(){
   setLoading(true);setError('');
   try{
    let key=sessionStorage.getItem(storageKey)||'',data;
    if(key){
     try{data=await api('/public/whatsapp/messages',{headers:{'X-WhatsApp-Session':key}})}
     catch(e){if((e as any).status!==410)throw e;key='';sessionStorage.removeItem(storageKey)}
    }
    if(!key){data=await api('/public/whatsapp/session',{method:'POST'});key=data.token;sessionStorage.setItem(storageKey,key)}
    if(!active)return;
    setToken(key);
    const history:ChatMessage[]=(data.messages||[]).flatMap((m:any)=>[{id:m.message_id+'-user',role:'user',text:m.message_text},{id:m.message_id+'-reply',role:'assistant',text:m.reply_text}]);
    setMessages([{id:'welcome',role:'assistant',text:data.welcome||greeting},...history]);
   }catch(e){if(active)setError((e as Error).message)}finally{if(active)setLoading(false)}
  }
  connect();return()=>{active=false};
 },[attempt]);
 useEffect(()=>{const history=bottom.current?.parentElement;history?.scrollTo({top:history.scrollHeight,behavior:'smooth'})},[messages,busy]);
 async function send(value:string){
  const content=value.trim();if(!content||busy||loading||dictating||!token)return;
  setBusy(true);setError('');
  const message=pending.current?.text===content?pending.current:{id:'guest-'+crypto.randomUUID(),text:content};pending.current=message;
  try{
   const result=await api('/public/whatsapp/messages',{method:'POST',headers:{'X-WhatsApp-Session':token},body:JSON.stringify(message)});
   if(result.requestId){try{localStorage.setItem('agrirent-workspace-updated',Date.now()+'-'+message.id)}catch{}}
   setMessages(current=>current.some(m=>m.id===message.id+'-reply')?current:[...current,{id:message.id+'-user',role:'user',text:content},{id:message.id+'-reply',role:'assistant',text:result.reply}]);
   setText('');pending.current=null;
  }catch(e){setError((e as Error).message);if((e as any).status===410){sessionStorage.removeItem(storageKey);setToken('')}}
  finally{setBusy(false)}
 }
 const showMachines=messages.at(-1)?.text.includes('मशीन चुनें');
 return <div className="wa-customer-page" ref={page}>
  <main className="wa-customer-layout">
   <section className="wa-customer-chat" aria-label="Customer rental chat">
    <div className="wa-customer-chathead"><span className="wa-customer-avatar"><Leaf size={25}/></span><div><h2>Dharti Agri Rentals</h2><p><span/> Rental assistance · Local AI</p></div><span className="wa-chat-badge">WhatsApp chat</span></div>
    <div className="wa-customer-history" aria-live="polite" aria-label="Conversation">{messages.map(m=><div className={'wa-customer-bubble '+m.role} key={m.id}><p>{m.text}</p>{m.role==='user'&&<CheckCheck size={13}/>}</div>)}{busy&&<div className="wa-customer-typing" role="status">Typing<span>…</span></div>}<div ref={bottom}/></div>
    {showMachines&&<div className="wa-customer-choices">{[['1','Seed drill'],['2','Tractor'],['3','Harvester']].map(([value,label])=><button key={value} disabled={busy||loading||dictating} onClick={()=>send(value)}>{label}</button>)}</div>}
    {error&&<div className="wa-customer-error" role="alert"><p>{error}</p>{(!token||loading)&&<button onClick={()=>setAttempt(a=>a+1)}>Reconnect</button>}</div>}
    <div className="wa-speech-options"><label>Voice language <select aria-label="Dictation language" value={language} disabled={dictating} onChange={e=>setLanguage(e.target.value)}><option value="auto">Auto · English / Hindi</option><option value="en">English</option><option value="hi">हिन्दी</option><option value="hinglish">Hinglish · हिन्दी + English</option></select></label><small>Dictate, review, then send</small></div>
    <form className="wa-customer-composer" onSubmit={e=>{e.preventDefault();send(text)}}><input aria-label="Your message" placeholder={loading?'Connecting…':messages.length===1?'Type your name to get started…':'Type or dictate a message…'} value={text} maxLength={500} disabled={busy||loading||dictating||!token} onChange={e=>{setText(e.target.value);pending.current=null}}/><VoiceDictation token={token} language={language} disabled={busy||loading||!token} onTranscript={transcript=>{setText(current=>(current.trim()?current.trim()+' '+transcript:transcript).slice(0,500));pending.current=null}} onError={setError} onBusyChange={setDictating}/><button aria-label="Send message" disabled={busy||loading||dictating||!token||!text.trim()}><Send size={20}/></button></form>
    <p className="wa-customer-caption">Rental requests are reviewed by our team before confirmation.</p>
   </section>
  </main>
 </div>;
}
