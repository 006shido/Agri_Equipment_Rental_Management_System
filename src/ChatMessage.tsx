import React from 'react';
// Render common model formatting as React nodes, never raw HTML.
export default function ChatMessage({text}:{text:string}){return <>{text.split('\n').map((line,i)=><div className={line.trim()?'chat-text-line':'chat-text-gap'} key={i}>{line.split(/(\*\*[^*]+\*\*)/g).map((part,j)=>part.startsWith('**')&&part.endsWith('**')?<strong key={j}>{part.slice(2,-2)}</strong>:part)}</div>)}</>}
