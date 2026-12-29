'use client';
import {useEffect,useState} from 'react';
import {websiteDesignSchema,defaultWebsiteDesign,websiteCoverSource,coverStyles,websiteSocialLabels,type WebsiteDesign} from '@/packages/studio/website-design';
import './website-design-editor.css';
type State={draft:WebsiteDesign|null;published:WebsiteDesign|null;version:number;slug:string;name:string;industries:string[];aiEnabled:boolean};
export default function WebsiteDesignEditor(){
 const [state,setState]=useState<State|null>(null),[design,setDesign]=useState<WebsiteDesign>(defaultWebsiteDesign),[ideas,setIdeas]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[dirty,setDirty]=useState(false),[preview,setPreview]=useState<number|null>(null),[reviewed,setReviewed]=useState<number|null>(null);
 const [customizing,setCustomizing]=useState(false);
 const [device,setDevice]=useState<'desktop'|'mobile'>('desktop');
 const [copied,setCopied]=useState(false);
 const sitePath=state?.published?.bookingSlug ? `/booking/${encodeURIComponent(state.published.bookingSlug)}` : state? `/a/${encodeURIComponent(state.slug)}` : '';
 const cover=websiteCoverSource(design.cover);
 async function copySite(){
  try{await navigator.clipboard.writeText(new URL(sitePath,window.location.origin).href);setCopied(true);}
  catch{setError('Could not copy automatically. Open the live site and copy its address.');}
 }
 async function replaceCover(file?:File){
  if(!file||busy)return;
  if(file.size>2*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){
   setError('Choose a JPEG, PNG, or WebP up to 2 MB.');return;
  }
  setBusy(true);setError('');
  try{
   const image=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onerror=reject;
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);
   });
   const response=await fetch('/api/studio/website/design',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'PREPARE_COVER',image})});
   const data=await response.json();if(!response.ok)throw Error(data.error);
   change({...design,cover:data.cover});
  }catch(reason){setError(reason instanceof Error?reason.message:'Unable to prepare the cover photo.');}
  finally{setBusy(false);}
 }
 async function load(){setError('');try{const response=await fetch('/api/studio/website/design',{cache:'no-store'}),data=await response.json();if(!response.ok)throw Error(data.error);setState(data);setDesign(websiteDesignSchema.parse(data.draft||data.published||defaultWebsiteDesign));setDirty(false);}catch(reason){setError(reason instanceof Error?reason.message:'Unable to load website design.');}}
 useEffect(()=>{void load();},[]);
 function change(next:WebsiteDesign){setDesign(next);setDirty(true);setReviewed(null);setPreview(null);setNotice('');}
 async function mutate(action:'GENERATE'|'SAVE_DRAFT'|'PUBLISH',showPreview=false){if(!state||busy)return;setBusy(true);setError('');setNotice('');try{
  const response=await fetch('/api/studio/website/design',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,version:state.version,...(action==='GENERATE'?{colors:design.colors,ideas}:action==='SAVE_DRAFT'?{design}:{reviewed:true})})});const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to update website design.');setState(data);setDesign(websiteDesignSchema.parse(data.draft||data.published));setDirty(false);setReviewed(null);setPreview(showPreview||action==='GENERATE'?data.version:null);setNotice(action==='PUBLISH'?'Website design published.':'Design draft saved. Your live website has not changed.');
 }catch(reason){setError(reason instanceof Error?reason.message:'Unable to update website design.');}finally{setBusy(false);}}
 async function openPreview(){if(!state)return;const parsed=websiteDesignSchema.safeParse(design);if(!parsed.success){setError(parsed.error.issues[0]?.path[0]==='bookingSlug'?'Use 3–50 letters or numbers, with single hyphens between words.':'Check the website title, links, and design options.');return;}if(dirty||!state.draft){await mutate('SAVE_DRAFT',true);}else{setReviewed(null);setPreview(state.version);}}
 return <section className="website-design-editor" aria-labelledby="website-design-heading"><h2 id="website-design-heading">Booking website</h2>

  {!state&&!error&&<p role="status">Loading website design…</p>}
  {error&&<p role="alert">{error} <button type="button" disabled={busy} onClick={()=>void load()}>Reload design</button></p>}
  {state&&<>
   <div className="website-site-summary">
    <div className="website-cover-preview" style={{backgroundColor:design.colors[0]}}>{cover&&<img src={cover} alt=""/>}<strong>{state.name}</strong></div>
    <a href={sitePath} target="_blank" rel="noreferrer">{sitePath}</a>
    <div className="website-design-actions">
     <a className="website-action-link" href={sitePath} target="_blank" rel="noreferrer">View live site</a>
     <button type="button" onClick={()=>void copySite()}>{copied?'Link copied':'Copy link'}</button>
     <button type="button" onClick={()=>setCustomizing(value=>!value)} aria-expanded={customizing}>{customizing?'Hide customization':'Customize site'}</button>
    </div>
   </div>
   {customizing&&<>
   <fieldset disabled={busy}><legend>Cover photo</legend>
    <div className="website-cover-options">
     <button type="button" aria-pressed={!design.cover} onClick={()=>change({...design,cover:undefined})}>Solid color</button>
     {coverStyles.map(option=><button key={option} type="button" aria-pressed={design.cover===option} onClick={()=>change({...design,cover:option})}><img src={websiteCoverSource(option)} alt="" loading="lazy"/>{option==='other'?'Studio':option}</button>)}
    </div>
    <label>Upload or replace image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>{const file=event.target.files?.[0];event.target.value='';void replaceCover(file);}}/></label>
   </fieldset>
   <fieldset disabled={busy}><legend>Website content</legend>
    <label>Booking URL slug<input maxLength={50} value={design.bookingSlug||''}
      placeholder="your-studio" onChange={event=>change({...design,bookingSlug:event.target.value.toLowerCase()})}/>
      <small>{design.bookingSlug ? `New link after publishing: /booking/${design.bookingSlug}` : 'Leave blank to share the original studio link.'} Use 3–50 lowercase letters, numbers, or hyphens.</small></label>
    <label>Page title <input maxLength={50} value={design.title||''} placeholder={state.name} onChange={event=>change({...design,title:event.target.value})}/></label>
    <label>About your business<textarea rows={4} maxLength={2000} value={design.about||''} onChange={event=>change({...design,about:event.target.value})}/></label>
    <div className="website-design-options">{Object.entries(websiteSocialLabels).map(([key,label])=><label key={key}>{label}<input type="url" value={design.links?.[key as keyof typeof websiteSocialLabels]||''} maxLength={500} placeholder="https://" onChange={event=>change({...design,links:{...design.links,[key]:event.target.value}})}/></label>)}</div>
   </fieldset>
   <fieldset disabled={busy}><legend>Choose up to 3 colors</legend><p>Primary, background and accent. With fewer colors, Maia supplies a neutral background or reuses your primary color. Text contrast is automatic.</p>
   <div className="website-color-list">{design.colors.map((color,index)=><div className="website-color" key={index}><label>{['Primary color','Background color','Accent color'][index]}<input aria-label={['Primary color','Background color','Accent color'][index]} type="color" value={color} onChange={event=>change({...design,colors:design.colors.map((c,i)=>i===index?event.target.value:c)})}/><span>{color.toUpperCase()}</span></label>{design.colors.length>1&&<button type="button" aria-label={`Remove color ${index+1}`} onClick={()=>change({...design,colors:design.colors.filter((_,i)=>i!==index)})}>Remove</button>}</div>)}</div>
   {design.colors.length<3&&<button type="button" onClick={()=>change({...design,colors:[...design.colors,design.colors.length===1?'#f7f4ef':'#eceddc']})}>+ Add color</button>}
   <label>Design ideas (optional)<textarea maxLength={400} rows={2} value={ideas} onChange={event=>setIdeas(event.target.value)} placeholder="e.g. A calm, spacious look for massage therapy"/></label>
   <div className="website-design-options"><label>Layout<select value={design.layout} onChange={event=>change({...design,layout:event.target.value as WebsiteDesign['layout']})}><option value="editorial">Editorial</option><option value="minimal">Minimal</option><option value="bold">Bold</option></select></label><label>Typography<select value={design.typography} onChange={event=>change({...design,typography:event.target.value as WebsiteDesign['typography']})}><option value="serif">Serif</option><option value="sans">Sans serif</option></select></label><label>Hero alignment<select value={design.alignment} onChange={event=>change({...design,alignment:event.target.value as WebsiteDesign['alignment']})}><option value="left">Left</option><option value="center">Centered</option></select></label><label>Corners<select value={design.corners} onChange={event=>change({...design,corners:event.target.value as WebsiteDesign['corners']})}><option value="soft">Rounded</option><option value="square">Square</option></select></label></div>
  </fieldset>
  <div className="website-design-actions"><button type="button" disabled={busy||!state.aiEnabled||dirty} onClick={()=>void mutate('GENERATE')}>{busy?'Working…':'Generate design with AI'}</button><button type="button" disabled={busy} onClick={()=>void openPreview()}>Save &amp; preview design</button><button type="button" disabled={busy} onClick={()=>change(defaultWebsiteDesign)}>Reset draft to default</button></div>
  <p>{state.aiEnabled?'Up to three AI design previews per 24 hours. Save any edits before generating.':'AI generation requires an AI-enabled plan. You can still customize the design and colors manually.'}</p>
  {busy&&<p role="status">Preparing your design…</p>}{notice&&<p role="status">{notice}</p>}
  {preview!==null&&state.draft&&<div className="website-design-preview"><h3>Draft website preview</h3><p>This uses your actual studio content. The preview is read-only; request forms cannot be submitted here.</p><div className="website-design-actions" aria-label="Preview size">
   <button type="button" aria-pressed={device==='desktop'} onClick={()=>setDevice('desktop')}>Desktop</button>
   <button type="button" aria-pressed={device==='mobile'} onClick={()=>setDevice('mobile')}>Mobile</button>
   </div><iframe data-device={device} key={preview} title="Draft studio website preview" src={`/a/${encodeURIComponent(state.slug)}?designPreview=1&v=${preview}`} onLoad={event=>{if(event.currentTarget.contentDocument?.querySelector('[data-design-preview="true"]'))setReviewed(preview);else setError('The preview could not be loaded. Reload the design and try again.');}} sandbox="allow-same-origin allow-scripts"/>
   <div className="website-design-actions"><button type="button" disabled={busy||dirty||reviewed!==state.version} onClick={()=>void mutate('PUBLISH')}>Publish website design</button><button type="button" disabled={busy} onClick={()=>{setPreview(null);setReviewed(null);}}>Close preview</button></div><p>Publishing changes the public website’s appearance. It does not send messages or approve bookings.</p>
  </div>}
  </>}
  </>}
 </section>;
}
