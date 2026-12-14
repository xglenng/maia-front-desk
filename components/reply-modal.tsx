'use client';
import {useEffect,useId,useRef,type ReactNode} from 'react';
/** Native modal gives focus containment, keyboard dismissal and a top-layer backdrop. */
export default function ReplyModal({title,busy,onClose,children,error,className=''}:{title:string;busy:boolean;onClose:()=>void;children:ReactNode;error?:string|null;className?:string}){
 const dialog=useRef<HTMLDialogElement>(null),heading=useId();
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  dialog.current?.showModal();
  return()=>{dialog.current?.close();if(previous?.isConnected)previous.focus({preventScroll:true});};
 },[]);
 return <dialog ref={dialog} className={`reply-modal ${className}`} aria-labelledby={heading} onCancel={event=>{event.preventDefault();if(!busy)onClose();}} onClick={event=>{if(event.target!==event.currentTarget||busy)return;const rect=event.currentTarget.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)onClose();}}>
  <header><h2 id={heading}>{title}</h2><button type="button" aria-label={`Close ${title}`} disabled={busy} onClick={onClose}>×</button></header>
  {error&&<p className="reply-modal-error" role="alert">{error}</p>}
  {children}
 </dialog>;
}
