'use client';
import {useEffect,useId,useRef,useState,type KeyboardEvent} from 'react';
type Option={value:string;label:string};
export default function PaymentSelect({label,value,options,disabled=false,placeholder='Select an option',onChange}:{label:string;value:string;options:Option[];disabled?:boolean;placeholder?:string;onChange:(value:string)=>void}){
 const id=useId(),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const [open,setOpen]=useState(false),[active,setActive]=useState(0);
 const selected=options.findIndex(o=>o.value===value);
 useEffect(()=>{if(!open)return;const close=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[open]);
 useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
 const choose=(index:number)=>{if(!options[index])return;onChange(options[index].value);setOpen(false);trigger.current?.focus();};
 function keys(e:KeyboardEvent<HTMLButtonElement>){
  if(e.key==='Escape'){setOpen(false);return;}
  if(e.key==='Tab'){setOpen(false);return;}
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault();const start=open?active:Math.max(0,selected);setOpen(true);
   setActive(e.key==='Home'?0:e.key==='End'?Math.max(0,options.length-1):open?(start+(e.key==='ArrowDown'?1:-1)+options.length)%Math.max(1,options.length):start);return;
  }
  if(e.key==='Enter'||e.key===' '){e.preventDefault();if(open)choose(active);else{setActive(Math.max(0,selected));setOpen(true);}return;}
  if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const index=options.findIndex(o=>o.label.toLowerCase().startsWith(e.key.toLowerCase()));if(index>=0){setOpen(true);setActive(index);}}
 }
 return <div className="payment-choice" ref={root}><span id={id+'-label'} className="payment-choice-label">{label}</span>
 <button ref={trigger} type="button" role="combobox" aria-label={label} aria-expanded={open} aria-controls={id+'-list'} aria-haspopup="listbox" aria-activedescendant={open&&options.length?id+'-option-'+active:undefined} disabled={disabled||!options.length} className="payment-choice-trigger" onKeyDown={keys} onClick={()=>{setActive(Math.max(0,selected));setOpen(!open);}}>
 <span>{options[selected]?.label||placeholder}</span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
 {open&&!disabled&&<ul id={id+'-list'} role="listbox" aria-labelledby={id+'-label'} className="payment-choice-list">{options.map((option,index)=><li id={id+'-option-'+index} key={option.value} role="option" aria-selected={option.value===value} data-active={index===active} onPointerMove={()=>setActive(index)} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(index)}><span>{option.label}</span>{option.value===value&&<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="m5 12 4 4L19 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}</li>)}</ul>}
 </div>;
}
