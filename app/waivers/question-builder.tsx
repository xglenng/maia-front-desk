'use client';
import {useState,type RefObject,type ReactNode} from 'react';
import NativeFields from '../waiver/native-fields';
import SignaturePad from '../waiver/signature-pad';
import type {RequestField} from '@/packages/waivers/request-forms';
const elements:{type:RequestField['type'];name:string;icon:string;description:string}[]=[
 {type:'PHOTO_ID',name:'Photo ID',icon:'ID',description:'A private identity image upload'},
 {type:'IMAGE',name:'Image upload',icon:'▧',description:'A private inspiration image'},
 {type:'HEADING',name:'Heading',icon:'H',description:'Introduce a section'},
 {type:'PARAGRAPH',name:'Text block',icon:'¶',description:'Instructions or consent wording'},
 {type:'FULL_NAME',name:'Full name',icon:'Aa',description:'A client or guardian name'},
 {type:'EMAIL',name:'Email',icon:'@',description:'An email address'},
 {type:'PHONE',name:'Phone',icon:'☎',description:'A phone number'},
 {type:'ADDRESS',name:'Address',icon:'⌂',description:'A mailing or street address'},
 {type:'DATE',name:'Date',icon:'▦',description:'A date picker'},
 {type:'NUMBER',name:'Number',icon:'#',description:'A numeric answer'},
 {type:'TEXT',name:'Short text',icon:'T',description:'A single-line answer'},
 {type:'LONG_TEXT',name:'Long text',icon:'≡',description:'A paragraph answer'},
 {type:'CHOICE',name:'Dropdown',icon:'⌄',description:'Choose one from a list'},
 {type:'RADIO',name:'Single choice',icon:'◉',description:'Choose one visible option'},
 {type:'MULTI_CHOICE',name:'Multiple choice',icon:'☑',description:'Choose several options'},
 {type:'ACKNOWLEDGMENT',name:'Acknowledgment',icon:'✓',description:'Agree to a statement'},
 {type:'DIVIDER',name:'Divider',icon:'—',description:'Separate form sections'},
];
function makeField(type:RequestField['type'],id=crypto.randomUUID()):RequestField{
 const label=elements.find(element=>element.type===type)?.name||'Question';
 const base={id,label,required:!['HEADING','PARAGRAPH','DIVIDER'].includes(type)};
 return type==='CHOICE'||type==='RADIO'||type==='MULTI_CHOICE'?{...base,type,options:['Yes','No']}:{...base,type};
}
export default function QuestionBuilder({fields,onChange,name,onNameChange,nameInput,nameError,body,onBodyChange,onUseTemplate,onPreview,previewDisabled,templateDisabled,logoAssetId,availableLogoAssetId,logoAvailable,logoUrl,onLogoChange,logoUpload,minorSigner,isRequest=false,previewLabel}:{fields:RequestField[];onChange:(fields:RequestField[])=>void;name:string;onNameChange:(value:string)=>void;nameInput:RefObject<HTMLInputElement|null>;nameError:boolean;body:string;onBodyChange:(value:string)=>void;onUseTemplate:()=>void;onPreview:()=>void;previewDisabled:boolean;templateDisabled:boolean;logoAssetId:string|null;availableLogoAssetId:string|null;logoAvailable:boolean;logoUrl:string|null;onLogoChange:(assetId:string|null)=>void;logoUpload:ReactNode;minorSigner:boolean;isRequest?:boolean;previewLabel?:string}){
 const [search,setSearch]=useState(''),[selectedId,setSelectedId]=useState<string|null>(null),[selectedLogo,setSelectedLogo]=useState(false);
 const index=fields.findIndex(field=>field.id===selectedId),selected=fields[index];
 const display=selected&&['HEADING','PARAGRAPH','DIVIDER'].includes(selected.type);
 const availableElements=elements.filter(element=>isRequest?element.type!=='PHOTO_ID':element.type!=='IMAGE');
 const query=search.trim().toLowerCase();
 const matchingElements=availableElements.filter(element=>`${element.name} ${element.description}`.toLowerCase().includes(query));
 const fixedField=Boolean(isRequest&&selected&&['first_name','last_name','phone'].includes(selected.id));
 function update(field:RequestField){onChange(fields.map(current=>current.id===field.id?field:current));}
 function move(direction:number){const next=[...fields];[next[index],next[index+direction]]=[next[index+direction],next[index]];onChange(next);}
 function add(type:RequestField['type']){const field=makeField(type);onChange([...fields,field]);setSelectedId(field.id);setSelectedLogo(false);}
 return <section className="question-builder live-builder"><div className="section-heading"><div><h3>Build your form</h3><p>Add elements to the live form. Select any element to edit its settings.</p></div><div className="builder-heading-actions"><div className="builder-preview-actions"><button type="button" className="template-picker-trigger" disabled={templateDisabled} onClick={onUseTemplate}>Use a template</button>{!isRequest&&<button type="button" className="template-picker-trigger preview-pdf-trigger" disabled={previewDisabled} onClick={onPreview}>{previewLabel||(previewDisabled?'Generating PDF…':'Preview PDF')}</button>}</div><span>{fields.length}/40 elements</span></div></div><div className="live-workspace">
 <aside className="element-palette" aria-label="Form elements">
  <h4>Add element</h4>
  <input type="search" aria-label="Search form elements" placeholder="Search elements" value={search} onChange={event=>setSearch(event.target.value)} />
  <div className="element-options">
   {matchingElements.map(element=>
    <button type="button" key={element.type} title={element.description}
     disabled={fields.length>=40||(element.type==='PHOTO_ID'&&fields.some(field=>field.type==='PHOTO_ID'))||(element.type==='IMAGE'&&fields.filter(field=>field.type==='IMAGE').length>=3)}
     onClick={()=>add(element.type)}>
     <span className="element-icon" aria-hidden="true">{element.icon}</span>
     <strong>{element.name}</strong>
     <span className="element-add" aria-hidden="true">+</span>
    </button>)}
   {query&&!matchingElements.length&&
    <p className="element-no-results">No matching elements.</p>}
  </div>
  <details className="builder-branding">
   <summary>Studio logo</summary>
   {logoAssetId ? <p>Included at the top of this form.</p> : logoUrl &&
    <button type="button" onClick={()=>{if(availableLogoAssetId){onLogoChange(availableLogoAssetId);setSelectedLogo(true);setSelectedId(null);}}}>Add saved logo</button>}
   {logoAvailable ? logoUpload || (!logoUrl&&<p><a href="/settings/studio#studio-branding">Add a logo in Studio branding</a>.</p>) :
    <p role="status">Studio logos are temporarily unavailable. You can continue building your form.</p>}
  </details>
 </aside>
 <div className="live-form native-preview"><div className="live-form-label">Live form · Click an element to edit</div>{logoAssetId&&logoUrl&&<button type="button" className={`live-studio-logo ${selectedLogo?'selected':''}`} aria-label="Edit studio logo" onClick={()=>{setSelectedLogo(true);setSelectedId(null);}}><img src={logoUrl} alt="Studio logo"/></button>}<input ref={nameInput} className="live-form-name" aria-label="Form name" aria-invalid={nameError||undefined} aria-describedby={nameError?'form-name-preview-error':undefined} placeholder="Name your form" required maxLength={160} value={name} onChange={event=>onNameChange(event.target.value)}/>{nameError&&<p id="form-name-preview-error" className="form-name-preview-error" role="alert">Enter a form name to preview the PDF</p>}<textarea className="live-consent-text" aria-label={isRequest?"Form introduction":"Consent text"} placeholder={isRequest?"Introduce your request form…":"Write or paste your studio-approved consent text…"} required maxLength={30000} rows={6} value={body} onChange={event=>onBodyChange(event.target.value)}/>
 {!fields.length&&<div className="element-empty">Your form starts here. Add an element from the list.</div>}
 {fields.map((field,i)=><div key={field.id} className={`live-element ${selectedId===field.id?'selected':''}`} role="button" tabIndex={0} aria-label={`Edit element ${i+1}: ${field.label}`} aria-pressed={selectedId===field.id} onClick={()=>{setSelectedId(field.id);setSelectedLogo(false);}} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setSelectedId(field.id);setSelectedLogo(false);}}}><span className="live-element-edit">Edit</span><div className="live-element-content"><NativeFields fields={[field]} answers={{}} onChange={()=>{}} disabled compact/></div></div>)}
 {isRequest?<div className="live-signature"><span className="live-submit">Submit request</span></div>:<div className="live-signature"><span className="live-fixed-label">Included on every form</span><label>{minorSigner?'Parent or legal guardian’s full legal name':'Full legal name'}<input disabled placeholder={minorSigner?'Parent or legal guardian’s name':'Client’s full legal name'}/></label><h4>{minorSigner?'Parent or legal guardian':'Client'} drawn signature</h4><SignaturePad value={null} onChange={()=>{}} disabled/><label className="live-agreement"><input type="checkbox" disabled/> {minorSigner?'I have read this form and agree that the drawing above is my signature as the parent or legal guardian.':'I have read this form and agree that the drawing above is my electronic signature.'}</label><span className="live-submit">Sign form</span></div>}</div>
 <aside className="element-inspector" aria-label="Element settings"><h4>{selected||selectedLogo?'Element settings':'Select an element'}</h4>{selectedLogo&&logoAssetId?<><div className="question-toolbar"><span>Studio logo · displayed above form text</span><button type="button" className="remove-element" onClick={()=>{onLogoChange(null);setSelectedLogo(false);}}>Remove logo</button></div><p>The logo uses the current image saved in Studio settings.</p></>:selected?<><div className="question-toolbar"><span>Element {index+1}</span><div><button type="button" disabled={index===0} onClick={()=>move(-1)} aria-label="Move selected element up">↑</button><button type="button" disabled={index===fields.length-1} onClick={()=>move(1)} aria-label="Move selected element down">↓</button></div></div><label>Element type<select disabled={fixedField} value={selected.type} onChange={event=>{const next=makeField(event.target.value as RequestField['type'],selected.id);update({...next,label:selected.label});}}>{availableElements.map(element=><option key={element.type} value={element.type}>{element.name}</option>)}</select></label>
 {selected.type!=='DIVIDER'&&<label>{display?'Display text':'Question or label'}<textarea required maxLength={300} rows={3} value={selected.label} onChange={event=>update({...selected,label:event.target.value})}/></label>}
 {(selected.type==='CHOICE'||selected.type==='RADIO'||selected.type==='MULTI_CHOICE')&&<label>Choices (one per line)<textarea required rows={5} value={selected.options.join('\n')} onChange={event=>update({...selected,options:event.target.value.split('\n')})}/></label>}
 {!display&&<label className="question-required"><input type="checkbox" disabled={fixedField} checked={selected.required} onChange={event=>update({...selected,required:event.target.checked})}/> Required</label>}
 <button type="button" className="remove-element" disabled={fixedField} onClick={()=>{onChange(fields.filter(field=>field.id!==selected.id));setSelectedId(null);}}>Remove element</button></>:<p>Choose an element on the form to change its wording, choices, or required setting.</p>}</aside>
 </div></section>;
}
