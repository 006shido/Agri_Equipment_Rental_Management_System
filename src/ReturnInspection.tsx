import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {
  ShieldCheck,Upload,ArrowLeftRight,Play,RefreshCw,History,Download,
  AlertTriangle,CheckCircle2,XCircle,Sparkles,Wrench,ClipboardList,Package,X,Image as ImageIcon,
} from 'lucide-react';
import {api,apiBlob} from './api';
import {assessItemMatch,conditionMeta} from './item-match.js';
import './return-inspection.css';

type BlobCache=Map<string,string>;

function AuthImage({src,alt,cache,className,draggable}:{src?:string;alt:string;cache:React.MutableRefObject<BlobCache>;className?:string;draggable?:boolean}){
  const[url,setUrl]=useState<string>(()=>src&&cache.current.get(src)||'');
  useEffect(()=>{
    if(!src){setUrl('');return}
    if(src.startsWith('data:')||src.startsWith('blob:')){setUrl(src);return}
    const cached=cache.current.get(src);
    if(cached){setUrl(cached);return}
    let alive=true;
    const ctrl=new AbortController();
    apiBlob(src,{signal:ctrl.signal}).then(blob=>{
      const objUrl=URL.createObjectURL(blob);
      if(!alive){URL.revokeObjectURL(objUrl);return}
      cache.current.set(src,objUrl);
      setUrl(objUrl);
    }).catch(()=>{if(alive)setUrl('')});
    return()=>{alive=false;ctrl.abort()};
  },[src,cache]);
  if(!url)return null;
  return <img src={url} alt={alt} className={className} draggable={draggable}/>;
}

function readAsDataUrl(file:File):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result||''));
    reader.onerror=()=>reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

function formatPct(value:any,digits=0){
  if(!Number.isFinite(value))return'—';
  return`${(value*100).toFixed(digits)}%`;
}

function regionMatchesFilter(region:any,filter:string){
  if(filter==='all')return true;
  if(filter==='cracks')return region?.source==='structural_line_cue'||region?.source==='crack_model'||/crack/i.test(String(region?.label||''));
  if(filter==='damage')return region?.category==='damage'||region?.category==='visual_change';
  if(filter==='wear_or_dirt')return region?.category==='wear_or_dirt';
  return true;
}

export default function ReturnInspection({db,navigate}:{db:any;role:string;navigate:(page:string)=>void}){
  const blobCache=useRef<BlobCache>(new Map());
  useEffect(()=>()=>{
    for(const u of blobCache.current.values())URL.revokeObjectURL(u);
    blobCache.current.clear();
  },[]);

  const[status,setStatus]=useState<any>(null);
  const[statusLoading,setStatusLoading]=useState(true);
  const[history,setHistory]=useState<any[]>([]);
  const[showHistory,setShowHistory]=useState(false);

  const[beforeDataUrl,setBeforeDataUrl]=useState('');
  const[beforeName,setBeforeName]=useState('');
  const[afterDataUrl,setAfterDataUrl]=useState('');
  const[afterName,setAfterName]=useState('');
  const[usingSample,setUsingSample]=useState(false);
  const[dragSide,setDragSide]=useState<''|'before'|'after'>('');

  const[linkKey,setLinkKey]=useState('');
  const[linkNote,setLinkNote]=useState('');

  const[sensitivity,setSensitivity]=useState<'low'|'balanced'|'high'>('balanced');
  const[optCrack,setOptCrack]=useState(true);
  const[optZeroDce,setOptZeroDce]=useState(false);
  const[optDino,setOptDino]=useState(true);
  const[optIgnoreDirt,setOptIgnoreDirt]=useState(false);
  const[optYolo,setOptYolo]=useState(false);

  const[running,setRunning]=useState(false);
  const[error,setError]=useState('');
  const[report,setReport]=useState<any>(null);

  const[viewMode,setViewMode]=useState<'split'|'annotated'|'cracks'|'heatmap'|'mask'|'edges'|'side'>('split');
  const[splitPct,setSplitPct]=useState(50);
  const[showBoxes,setShowBoxes]=useState(true);
  const[showDirt,setShowDirt]=useState(true);
  const[filter,setFilter]=useState<'all'|'cracks'|'damage'|'wear_or_dirt'>('all');
  const[selectedId,setSelectedId]=useState<number|null>(null);
  const[reviewNote,setReviewNote]=useState('');
  const[reviewBusy,setReviewBusy]=useState(false);

  const beforeInput=useRef<HTMLInputElement>(null);
  const afterInput=useRef<HTMLInputElement>(null);
  const imageFrame=useRef<HTMLDivElement>(null);
  const draggingSplit=useRef(false);

  const loadStatusAndHistory=useCallback(async()=>{
    setStatusLoading(true);
    try{
      const st=await api('/integrations/inspection/status');
      setStatus(st);
      if(st.online){
        try{
          const h=await api('/integrations/inspection/history');
          setHistory(Array.isArray(h.history)?h.history:[]);
        }catch{}
      }
    }catch(e:any){
      setStatus({ok:false,online:false,error:e?.message||'Unable to reach AgriRent backend.'});
    }finally{
      setStatusLoading(false);
    }
  },[]);

  useEffect(()=>{loadStatusAndHistory()},[loadStatusAndHistory]);

  const linkOptions=useMemo(()=>{
    const items:{key:string;group:string;label:string;ctx:any}[]=[];
    const farmers=new Map<string,any>((db?.farmers||[]).map((f:any)=>[f.id,f]));
    const equipment=new Map<string,any>((db?.equipment||[]).map((e:any)=>[e.id,e]));

    for(const t of db?.tools||[]){
      if(t.status==='Settled')continue;
      const eq=equipment.get(t.equipmentId);
      const fr=farmers.get(t.farmerId);
      items.push({
        key:`tool:${t.id}`,
        group:'Tool Rentals',
        label:`Tool · ${eq?.name||t.equipmentId} — ${fr?.name||t.farmerId} (${t.status})`,
        ctx:{rentalKind:'tool',rentalId:t.id,equipmentId:t.equipmentId||'',equipmentName:eq?.name||'',farmerId:t.farmerId||'',farmerName:fr?.name||''},
      });
    }
    for(const b of db?.bookings||[]){
      if(b.status==='Cancelled')continue;
      const eq=equipment.get(b.equipmentId);
      const fr=farmers.get(b.farmerId);
      items.push({
        key:`booking:${b.id}`,
        group:'Bookings',
        label:`${b.id} · ${eq?.name||b.type} — ${fr?.name||b.farmerId} (${b.status})`,
        ctx:{rentalKind:'booking',rentalId:b.id,equipmentId:b.equipmentId||'',equipmentName:eq?.name||b.type||'',farmerId:b.farmerId||'',farmerName:fr?.name||''},
      });
    }
    for(const eq of db?.equipment||[]){
      items.push({
        key:`equipment:${eq.id}`,
        group:'Fleet Equipment',
        label:`${eq.id} · ${eq.name} (${eq.type} · ${eq.status})`,
        ctx:{rentalKind:'equipment',rentalId:eq.id,equipmentId:eq.id,equipmentName:eq.name||'',farmerId:'',farmerName:''},
      });
    }
    return items;
  },[db]);

  async function handleFile(side:'before'|'after',file:File|undefined){
    if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setError('Please select a valid image file (JPG, PNG, or WebP).');return}
    if(file.size>25*1024*1024){setError('Image exceeds the 25 MB limit.');return}
    try{
      const dataUrl=await readAsDataUrl(file);
      setUsingSample(false);
      setError('');
      if(side==='before'){setBeforeDataUrl(dataUrl);setBeforeName(file.name)}
      else{setAfterDataUrl(dataUrl);setAfterName(file.name)}
    }catch(e:any){setError(e.message)}
  }

  function swapPhotos(){
    if(usingSample){setError('Upload your own photos before swapping the before and after views.');return;}
    const bUrl=beforeDataUrl,bName=beforeName;
    setBeforeDataUrl(afterDataUrl);setBeforeName(afterName);
    setAfterDataUrl(bUrl);setAfterName(bName);
    setUsingSample(false);
  }

  async function loadSample(){
    setError('');
    setUsingSample(true);
    setBeforeName('sample_before.jpg');
    setAfterName('sample_after.jpg');
    setBeforeDataUrl('/api/integrations/inspection/sample/image/before');
    setAfterDataUrl('/api/integrations/inspection/sample/image/after');
  }

  async function runInspection(){
    if(running)return;
    if(!usingSample&&(!beforeDataUrl||!afterDataUrl)){
      setError('Upload both BEFORE and AFTER photos, or click Load Sample.');
      return;
    }
    setRunning(true);
    setError('');
    try{
      const chosen=linkOptions.find(o=>o.key===linkKey)?.ctx||null;
      const rental_context=chosen||linkNote.trim()?{...(chosen||{}),note:linkNote.trim()}:null;
      const payload={
        use_sample:usingSample,
        ...(!usingSample?{before_b64:beforeDataUrl,after_b64:afterDataUrl,before_name:beforeName||'before.jpg',after_name:afterName||'after.jpg'}:{}),
        options:{
          sensitivity,
          use_dinov2:optDino,
          ignore_dirt:optIgnoreDirt,
          use_yolo_damage:optYolo,
          enable_ecc:true,
          use_zero_dce:optZeroDce,
          use_crack_detection:optCrack,
        },
        ...(rental_context?{rental_context}:{}),
      };
      const result=await api('/integrations/inspection/inspect',{
        method:'POST',
        body:JSON.stringify(payload),
        signal:AbortSignal.timeout(185000),
      });
      setReport(result);
      setViewMode('split');
      setSelectedId(result?.new_damage?.[0]?.id??null);
      setReviewNote(result?.new_damage?.[0]?.human_note||'');
      try{
        const h=await api('/integrations/inspection/history');
        setHistory(Array.isArray(h.history)?h.history:[]);
      }catch{}
    }catch(e:any){
      setError(e?.message||'Inspection failed.');
    }finally{
      setRunning(false);
    }
  }

  async function openHistoryRun(runId:string){
    setError('');
    setRunning(true);
    try{
      const data=await api(`/integrations/inspection/inspections/${encodeURIComponent(runId)}`);
      setReport(data);
      setViewMode('split');
      setSelectedId(data?.new_damage?.[0]?.id??null);
      setReviewNote(data?.new_damage?.[0]?.human_note||'');
      setShowHistory(false);
    }catch(e:any){
      setError(e?.message||'Could not load saved inspection.');
    }finally{
      setRunning(false);
    }
  }

  async function submitReview(decision:'confirmed_damage'|'false_positive'|'needs_check'|'clear'){
    if(!report?.run_id||selectedId===null||reviewBusy)return;
    setReviewBusy(true);
    setError('');
    try{
      const res=await api(`/integrations/inspection/inspections/${encodeURIComponent(report.run_id)}/review`,{
        method:'POST',
        body:JSON.stringify({region_id:selectedId,decision,note:reviewNote.trim()}),
      });
      if(res?.report)setReport(res.report);
    }catch(e:any){
      setError(e?.message||'Could not save review decision.');
    }finally{
      setReviewBusy(false);
    }
  }

  async function downloadReportJpg(){
    const url=report?.artifact_urls?.visual_report;
    if(!url)return;
    try{
      const blob=await apiBlob(url);
      const a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download=`inspection-${report.run_id||'report'}.jpg`;
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1500);
    }catch(e:any){setError(e?.message||'Could not download report image.')}
  }

  function downloadJson(){
    if(!report)return;
    const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=`inspection-${report.run_id||'report'}.json`;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  }

  function updateSplitFromClientX(clientX:number){
    const el=imageFrame.current;
    if(!el)return;
    const rect=el.getBoundingClientRect();
    if(rect.width<=0)return;
    const pct=Math.max(0,Math.min(100,((clientX-rect.left)/rect.width)*100));
    setSplitPct(pct);
  }

  useEffect(()=>{
    const onMove=(e:PointerEvent)=>{if(draggingSplit.current)updateSplitFromClientX(e.clientX)};
    const onUp=()=>{draggingSplit.current=false};
    window.addEventListener('pointermove',onMove);
    window.addEventListener('pointerup',onUp);
    return()=>{window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp)};
  },[]);

  const match=useMemo(()=>assessItemMatch(report),[report]);
  const cond=useMemo(()=>report?conditionMeta(report.inspection_status):null,[report]);
  const allRegions:any[]=report?.new_damage||[];
  const filteredRegions=useMemo(()=>allRegions.filter(r=>regionMatchesFilter(r,filter)),[allRegions,filter]);
  const selectedRegion=useMemo(()=>allRegions.find(r=>r.id===selectedId)||null,[allRegions,selectedId]);

  const artifactUrls=report?.artifact_urls||{};
  const baseImageUrl=useMemo(()=>{
    if(!report)return'';
    switch(viewMode){
      case'split':return artifactUrls.before||'';
      case'annotated':return artifactUrls.annotated_after||artifactUrls.after||'';
      case'cracks':return artifactUrls.crack_candidates||artifactUrls.annotated_after||artifactUrls.after||'';
      case'heatmap':return artifactUrls.heatmap_overlay||artifactUrls.after||'';
      case'mask':return artifactUrls.equipment_mask_overlay||artifactUrls.after||'';
      case'edges':return artifactUrls.edge_alignment||artifactUrls.alignment_overlay||artifactUrls.after||'';
      case'side':return artifactUrls.visual_report||artifactUrls.annotated_after||'';
      default:return artifactUrls.before||'';
    }
  },[report,viewMode,artifactUrls]);

  const imgW=report?.image_size?.width||1;
  const imgH=report?.image_size?.height||1;
  const engine=status?.engine||{};
  const canRun=Boolean(status?.online&&!running&&(usingSample||(beforeDataUrl&&afterDataUrl)));

  const matchTone=match.level==='match'?'ok':match.level==='review'?'warn':match.level==='mismatch'?'danger':'muted';
  const showOverlayBoxes=showBoxes&&(viewMode==='split'||viewMode==='heatmap'||viewMode==='mask');

  return <section className="ri-shell">
    <article className="card ri-header">
      <div>
        <span className="ri-eyebrow">RETURN INSPECTION · AGRIVISION AI</span>
        <h2>Verify returned item &amp; check for new damage</h2>
        <p>Compare checkout (BEFORE) and post-rental (AFTER) photos to verify you received the same item back and flag any scratches, dents, cracks, or wear before closing the rental.</p>
        <div className="ri-pills">
          <span className={`ri-pill ${statusLoading?'':status?.online?'ok':'bad'}`}>
            {statusLoading?'Checking service…':status?.online?'Service online':'Service offline'}
          </span>
          {status?.online&&<>
            <span className={`ri-pill ${engine.dinov2?.cuda_available?'ok':'warn'}`}>
              {engine.dinov2?.cuda_available?'GPU: CUDA':'CPU mode'}
            </span>
            <span className={`ri-pill ${engine.dinov2?.cached_locally||engine.dinov2?.loaded?'ok':'warn'}`}>
              DINOv2 {engine.dinov2?.loaded?'ready':engine.dinov2?.cached_locally?'cached':'fallback'}
            </span>
            <span className={`ri-pill ${engine.crack_detector?.available?'ok':'warn'}`}>
              Cracks {engine.crack_detector?.available?'ready':'n/a'}
            </span>
            <span className={`ri-pill ${engine.zero_dce?.available?'ok':'warn'}`}>
              Zero-DCE {engine.zero_dce?.available?'ready':'n/a'}
            </span>
            <span className="ri-pill ok">YOLO11-Seg</span>
          </>}
        </div>
      </div>
      <div className="ri-header-actions">
        <button type="button" className="ri-btn" onClick={loadSample} disabled={!status?.online||!status?.sample_available}>
          <ImageIcon size={15}/> Load Sample
        </button>
        <button type="button" className="ri-btn" onClick={()=>setShowHistory(v=>!v)} disabled={!status?.online}>
          <History size={15}/> History <span className="ri-badge-count">{history.length}</span>
        </button>
        <button type="button" className="ri-btn" onClick={loadStatusAndHistory} disabled={statusLoading} aria-label="Refresh inspection service status">
          <RefreshCw size={15}/>
        </button>
      </div>
    </article>

    {!statusLoading&&!status?.online&&<div className="ri-offline" role="alert">
      <div>
        <strong>AgriVision AI inspection server is not running.</strong><br/>
        Start it with <code>./start-inspection.ps1</code> in the project root, or run <code>C:\Users\Abel\Desktop\Opencv\opencv\start_app.bat</code>, then click Refresh.<br/>
        <small>{status?.error}</small>
      </div>
      <button type="button" className="ri-btn sm" onClick={loadStatusAndHistory}><RefreshCw size={13}/> Retry</button>
    </div>}

    {showHistory&&<article className="card ri-history-panel">
      <div className="ri-insp-head">
        <h3>Recent Return Inspections</h3>
        <button type="button" className="ri-btn sm" onClick={()=>setShowHistory(false)}><X size={14}/> Close</button>
      </div>
      {!history.length?<p>No saved inspections yet.</p>:<div className="ri-history-grid">
        {history.map(item=><button key={item.run_id} type="button" className="ri-history-card" onClick={()=>openHistoryRun(item.run_id)}>
          {item.thumb_url?<AuthImage src={item.thumb_url} alt={item.after_label||item.run_id} cache={blobCache}/>:<div/>}
          <div className="ri-history-info">
            <strong>{item.rental_context?.equipmentName||item.after_label||item.run_id}</strong>
            <span>{item.inspection_status?.replaceAll('_',' ')||'UNKNOWN'} · {Number(item.change_percentage||0).toFixed(1)}% chg</span>
            {item.rental_context?.rentalId&&<small>Linked: {item.rental_context.rentalId}{item.rental_context.farmerName?' · '+item.rental_context.farmerName:''}</small>}
            <small>{item.timestamp?new Date(item.timestamp).toLocaleString('en-IN'):item.run_id}</small>
          </div>
        </button>)}
      </div>}
    </article>}

    <article className="card ri-upload-card">
      <div className="ri-link-bar">
        <label>
          Link to rental / equipment (optional)
          <select value={linkKey} onChange={e=>setLinkKey(e.target.value)}>
            <option value="">— Standalone inspection (not linked) —</option>
            {['Tool Rentals','Bookings','Fleet Equipment'].map(group=>{
              const opts=linkOptions.filter(o=>o.group===group);
              if(!opts.length)return null;
              return <optgroup key={group} label={group}>{opts.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}</optgroup>;
            })}
          </select>
        </label>
        <label>
          Inspector note (optional)
          <input type="text" maxLength={300} placeholder="e.g. Returned after 2 days soybean field work" value={linkNote} onChange={e=>setLinkNote(e.target.value)}/>
        </label>
      </div>

      <div className="ri-upload-grid">
        <div
          className={`ri-dropzone ${dragSide==='before'?'dragging':''}`}
          role="button"
          tabIndex={0}
          aria-label="Upload BEFORE checkout reference image"
          onClick={()=>beforeInput.current?.click()}
          onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')beforeInput.current?.click()}}
          onDragOver={e=>{e.preventDefault();setDragSide('before')}}
          onDragLeave={()=>setDragSide('')}
          onDrop={e=>{e.preventDefault();setDragSide('');handleFile('before',e.dataTransfer.files?.[0])}}
        >
          <input ref={beforeInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e=>handleFile('before',e.target.files?.[0])}/>
          <div className="ri-dz-head">
            <span className="ri-dz-tag before">BEFORE · CHECKOUT</span>
            <span className="ri-dz-meta" title={beforeName}>{beforeName||'Reference photo'}</span>
          </div>
          <div className="ri-dz-body">
            {beforeDataUrl?<AuthImage src={beforeDataUrl} alt="Before checkout preview" cache={blobCache}/>:<div className="ri-dz-empty"><Upload size={26}/><span>Drop checkout photo or click to browse</span></div>}
          </div>
        </div>

        <button type="button" className="ri-swap-btn" onClick={swapPhotos} title="Swap Before and After photos" aria-label="Swap Before and After photos">
          <ArrowLeftRight size={17}/>
        </button>

        <div
          className={`ri-dropzone ${dragSide==='after'?'dragging':''}`}
          role="button"
          tabIndex={0}
          aria-label="Upload AFTER return image"
          onClick={()=>afterInput.current?.click()}
          onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')afterInput.current?.click()}}
          onDragOver={e=>{e.preventDefault();setDragSide('after')}}
          onDragLeave={()=>setDragSide('')}
          onDrop={e=>{e.preventDefault();setDragSide('');handleFile('after',e.dataTransfer.files?.[0])}}
        >
          <input ref={afterInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e=>handleFile('after',e.target.files?.[0])}/>
          <div className="ri-dz-head">
            <span className="ri-dz-tag after">AFTER · RETURNED</span>
            <span className="ri-dz-meta" title={afterName}>{afterName||'Post-rental photo'}</span>
          </div>
          <div className="ri-dz-body">
            {afterDataUrl?<AuthImage src={afterDataUrl} alt="After return preview" cache={blobCache}/>:<div className="ri-dz-empty"><Upload size={26}/><span>Drop returned photo or click to browse</span></div>}
          </div>
        </div>

        <div className="ri-controls">
          <div>
            <span className="ri-control-label">Sensitivity</span>
            <div className="ri-segmented" role="radiogroup" aria-label="Detection sensitivity">
              {([['low','Strict'],['balanced','Balanced'],['high','Sensitive']] as const).map(([val,label])=>
                <button key={val} type="button" className={sensitivity===val?'active':''} onClick={()=>setSensitivity(val)}>{label}</button>
              )}
            </div>
          </div>

          <div className="ri-toggles">
            <label className="ri-toggle"><input type="checkbox" checked={optCrack} onChange={e=>setOptCrack(e.target.checked)}/>Crack Detection</label>
            <label className="ri-toggle"><input type="checkbox" checked={optZeroDce} onChange={e=>setOptZeroDce(e.target.checked)}/>Zero-DCE Low-Light</label>
            <label className="ri-toggle"><input type="checkbox" checked={optDino} onChange={e=>setOptDino(e.target.checked)}/>DINOv2 Semantic Matching</label>
            <label className="ri-toggle"><input type="checkbox" checked={optIgnoreDirt} onChange={e=>setOptIgnoreDirt(e.target.checked)}/>Suppress Mud / Dirt</label>
            <label className="ri-toggle"><input type="checkbox" checked={optYolo} onChange={e=>setOptYolo(e.target.checked)}/>Experimental Car-YOLO</label>
          </div>

          <button type="button" className="ri-btn lime ri-run-btn" disabled={!canRun} onClick={runInspection}>
            <Play size={16}/> {running?'Inspecting…':'Run Return Inspection'}
          </button>
        </div>
      </div>

      {running&&<div className="ri-banner progress" role="status">
        <span className="ri-spinner"/>
        <span>Segmenting equipment, aligning views, verifying item match, and checking for cracks &amp; surface changes…</span>
      </div>}

      {error&&<div className="ri-banner error" role="alert">
        <span>{error}</span>
        <button type="button" className="ri-btn sm" onClick={()=>setError('')} aria-label="Dismiss error"><X size={14}/></button>
      </div>}
    </article>

    {!report?<article className="card ri-welcome">
      <ShieldCheck size={38} strokeWidth={1.6}/>
      <h3>Ready to verify an equipment return</h3>
      <p>Upload the checkout photo as <strong>BEFORE</strong> and the return photo as <strong>AFTER</strong>, or click <strong>Load Sample</strong> to test AgriVision AI on the built-in Mahindra tractor inspection pair.</p>
      <button type="button" className="ri-btn primary" disabled={!status?.online||!status?.sample_available||running} onClick={loadSample}>
        <Sparkles size={15}/> Load Sample Tractor Pair
      </button>
    </article>:<>
      {report.rental_context&&<div className="ri-linked-meta">
        <ClipboardList size={15}/>
        <strong>Linked record:</strong>
        <span>{[report.rental_context.rentalId,report.rental_context.equipmentName,report.rental_context.farmerName].filter(Boolean).join(' · ')}</span>
        {report.rental_context.note&&<span>— “{report.rental_context.note}”</span>}
        {report.rental_context.inspectedBy&&<small>(checked by {report.rental_context.inspectedBy})</small>}
      </div>}

      <div className="ri-verdicts">
        <article className={`card ri-verdict-card tone-${matchTone}`}>
          <div className="ri-verdict-top">
            <span className="ri-verdict-pill">
              {match.level==='match'?<CheckCircle2 size={12} style={{verticalAlign:'-1px',marginRight:4}}/>:match.level==='mismatch'?<XCircle size={12} style={{verticalAlign:'-1px',marginRight:4}}/>:<AlertTriangle size={12} style={{verticalAlign:'-1px',marginRight:4}}/>}
              Item Check · {match.label}
            </span>
            {match.score!==null&&<strong className="ri-verdict-score">{match.score}% match</strong>}
          </div>
          <h3>{match.level==='match'?'Returned item matches reference':'Review returned item identity'}</h3>
          <p>{match.headline}</p>
          {match.reasons.length>0&&<ul className="ri-reasons">{match.reasons.map((r:string,i:number)=><li key={i}>{r}</li>)}</ul>}
          <span className="ri-verdict-note">Visual match assists verification — confirm serial plate or marking for high-value returns.</span>
        </article>

        {cond&&<article className={`card ri-verdict-card tone-${cond.tone}`}>
          <div className="ri-verdict-top">
            <span className="ri-verdict-pill">Condition · {cond.badge}</span>
            <strong className="ri-verdict-score">{Number(report.change_percentage||0).toFixed(2)}% changed</strong>
          </div>
          <h3>{cond.title}</h3>
          <p>{cond.subtitle}</p>
          <ul className="ri-reasons">
            <li>Total flagged regions: {report.summary?.total_regions??0} ({report.summary?.high_severity_regions??0} high severity)</li>
            <li>Visual changes requiring review: {report.summary?.visual_change_regions??0} · Minor wear/dirt: {report.summary?.wear_or_dirt_regions??0}</li>
            <li>Crack candidates flagged: {(report.crack_detections||[]).filter((c:any)=>c.is_new_vs_before).length} new</li>
          </ul>
          <span className="ri-verdict-note">Always confirm flagged regions manually before deducting deposits or billing damage.</span>
        </article>}
      </div>

      <article className="card ri-kpi-strip">
        <div className="ri-kpis">
          <div className="ri-kpi"><span>Damage Area</span><strong>{Number(report.damage_percentage||0).toFixed(2)}%</strong></div>
          <div className="ri-kpi"><span>Total Changed</span><strong>{Number(report.change_percentage||0).toFixed(2)}%</strong></div>
          <div className="ri-kpi"><span>Findings</span><strong>{report.summary?.total_regions??0}</strong></div>
          <div className="ri-kpi"><span>Align Quality</span><strong>{formatPct(report.view_matching?.quality_score)}</strong></div>
          <div className="ri-kpi"><span>Mask Overlap</span><strong>{formatPct(report.equipment_segmentation?.overlap_ratio)}</strong></div>
          <div className="ri-kpi"><span>Runtime</span><strong>{report.processing_time_ms?(report.processing_time_ms/1000).toFixed(1)+'s':'—'}</strong></div>
        </div>
        <div className="ri-kpi-actions">
          <button type="button" className="ri-btn sm" onClick={downloadReportJpg} disabled={!artifactUrls.visual_report}><Download size={13}/> Report JPG</button>
          <button type="button" className="ri-btn sm" onClick={downloadJson}><Download size={13}/> JSON</button>
          <button type="button" className="ri-btn sm" onClick={()=>navigate('Tool Rentals')}><Package size={13}/> Tool Rentals</button>
          <button type="button" className="ri-btn sm" onClick={()=>navigate('Maintenance & Parts')}><Wrench size={13}/> Maintenance</button>
        </div>
      </article>

      <div className="ri-studio">
        <article className="card ri-viewer">
          <div className="ri-toolbar">
            <div className="ri-tabs" role="tablist">
              {([
                ['split','Split Compare'],
                ['annotated','Annotated'],
                ['cracks','Cracks'],
                ['heatmap','Heatmap'],
                ['mask','Equipment Mask'],
                ['edges','Align Edges'],
                ['side','Side-by-Side'],
              ] as const).map(([mode,label])=>
                <button key={mode} type="button" role="tab" aria-selected={viewMode===mode} className={viewMode===mode?'active':''} onClick={()=>setViewMode(mode)}>{label}</button>
              )}
            </div>
            <div className="ri-overlays">
              <label><input type="checkbox" checked={showBoxes} onChange={e=>setShowBoxes(e.target.checked)}/>Boxes</label>
              <label><input type="checkbox" checked={showDirt} onChange={e=>setShowDirt(e.target.checked)}/>Dirt</label>
            </div>
          </div>

          <div className="ri-stage">
            <div ref={imageFrame} className="ri-frame">
              <AuthImage src={baseImageUrl} alt="Inspection result view" cache={blobCache} draggable={false}/>

              {viewMode==='split'&&artifactUrls.aligned_after&&<>
                <div className="ri-split-after" style={{clipPath:`inset(0 0 0 ${splitPct}%)`}}>
                  <AuthImage src={artifactUrls.aligned_after} alt="Aligned return photo" cache={blobCache} draggable={false}/>
                </div>
                <div
                  className="ri-split-handle"
                  role="slider"
                  tabIndex={0}
                  aria-label="Before and after comparison slider"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(splitPct)}
                  style={{left:`${splitPct}%`}}
                  onPointerDown={e=>{draggingSplit.current=true;updateSplitFromClientX(e.clientX)}}
                  onKeyDown={e=>{
                    if(e.key==='ArrowLeft')setSplitPct(p=>Math.max(0,p-4));
                    if(e.key==='ArrowRight')setSplitPct(p=>Math.min(100,p+4));
                  }}
                >
                  <div className="ri-split-knob"><ArrowLeftRight size={13}/></div>
                </div>
                <span className="ri-split-label l">BEFORE</span>
                <span className="ri-split-label r">AFTER (ALIGNED)</span>
              </>}

              {showOverlayBoxes&&allRegions.length>0&&<svg className="ri-bbox-svg" viewBox={`0 0 ${imgW} ${imgH}`} preserveAspectRatio="none">
                {allRegions.filter(r=>showDirt||r.category!=='wear_or_dirt').map(item=>{
                  const b=item.region;
                  if(!b)return null;
                  const active=item.id===selectedId;
                  const stroke=item.category==='wear_or_dirt'?'#57b5e8':item.human_review==='confirmed_damage'?'#ef4444':item.human_review==='false_positive'?'#22c55e':'#f59e0b';
                  return <g key={item.id} onClick={()=>{setSelectedId(item.id);setReviewNote(item.human_note||'')}}>
                    <rect x={b.x} y={b.y} width={b.width} height={b.height} fill={active?'rgba(245,158,11,0.18)':'transparent'} stroke={stroke} strokeWidth={active?5:3}/>
                    <text x={b.x+4} y={Math.max(18,b.y-6)} fill={stroke} fontSize={Math.max(18,Math.round(imgW*0.015))} fontWeight="700">#{item.id}</text>
                  </g>;
                })}
              </svg>}
            </div>
          </div>

          <div className="ri-footer-metrics">
            <span>Transform: <strong>{report.view_matching?.transform_type||'—'}</strong></span>
            <span>Inliers: <strong>{report.view_matching?.inlier_matches??'—'} ({formatPct(report.view_matching?.inlier_ratio)})</strong></span>
            <span>Reproj Error: <strong>{Number.isFinite(report.view_matching?.reproj_error_px)?report.view_matching.reproj_error_px.toFixed(2)+' px':'—'}</strong></span>
            <span>Masked SSIM: <strong>{formatPct(report.metrics?.masked_ssim)}</strong></span>
            <span>DINOv2 Sim: <strong>{formatPct(report.metrics?.global_dino_similarity,1)}</strong></span>
            <span>Edge F1: <strong>{formatPct(report.view_matching?.edge_f1)}</strong></span>
          </div>
        </article>

        <div className="card ri-inspector" role="region" aria-label="Detected regions inspector">
          <div className="ri-insp-head">
            <h3>Detected Regions ({filteredRegions.length})</h3>
            <div className="ri-filters">
              {([['all','All'],['cracks','Cracks'],['damage','Changes'],['wear_or_dirt','Dirt']] as const).map(([f,label])=>
                <button key={f} type="button" className={filter===f?'active':''} onClick={()=>setFilter(f)}>{label}</button>
              )}
            </div>
          </div>

          {selectedRegion&&<div className="ri-zoom-card">
            <div className="ri-zoom-head">
              <span>Region #{selectedRegion.id} · {selectedRegion.label}</span>
              <span className={`ri-sev ${selectedRegion.severity}`}>{selectedRegion.severity}</span>
            </div>
            <div className="ri-zoom-triplet">
              <figure>
                <AuthImage src={selectedRegion.crop_urls?.before} alt="Before crop" cache={blobCache}/>
                <figcaption>Before</figcaption>
              </figure>
              <figure>
                <AuthImage src={selectedRegion.crop_urls?.after} alt="After crop" cache={blobCache}/>
                <figcaption>After</figcaption>
              </figure>
              <figure>
                <AuthImage src={selectedRegion.crop_urls?.heatmap} alt="Heatmap crop" cache={blobCache}/>
                <figcaption>Score</figcaption>
              </figure>
            </div>
            <p className="ri-zoom-reason">{selectedRegion.reason}</p>
            <div className="ri-zoom-metrics">
              <span>Area: {selectedRegion.region?.area_pct??0}%</span>
              <span>Confidence: {formatPct(selectedRegion.confidence)}</span>
              {selectedRegion.metrics?.color_delta_e!==undefined&&<span>ΔE: {selectedRegion.metrics.color_delta_e}</span>}
              {selectedRegion.metrics?.dino_diff!==undefined&&<span>DINO diff: {selectedRegion.metrics.dino_diff}</span>}
            </div>
            <input
              type="text"
              className="ri-review-note"
              maxLength={400}
              placeholder="Add reviewer note for this region (optional)"
              value={reviewNote}
              onChange={e=>setReviewNote(e.target.value)}
            />
            <div className="ri-review-btns">
              <button type="button" disabled={reviewBusy} className={`ri-rev-btn confirm ${selectedRegion.human_review==='confirmed_damage'?'active':''}`} onClick={()=>submitReview('confirmed_damage')}>Confirm Damage</button>
              <button type="button" disabled={reviewBusy} className={`ri-rev-btn fp ${selectedRegion.human_review==='false_positive'?'active':''}`} onClick={()=>submitReview('false_positive')}>False Positive</button>
              <button type="button" disabled={reviewBusy} className={`ri-rev-btn check ${selectedRegion.human_review==='needs_check'?'active':''}`} onClick={()=>submitReview('needs_check')}>Needs Check</button>
              {selectedRegion.human_review&&<button type="button" disabled={reviewBusy} className="ri-rev-btn" onClick={()=>submitReview('clear')}>Clear</button>}
            </div>
          </div>}

          <div className="ri-findings">
            {!filteredRegions.length?<p style={{fontSize:13,margin:0}}>No regions match this filter.</p>:filteredRegions.map(item=><button
              key={item.id}
              type="button"
              className={`ri-finding-item ${item.id===selectedId?'selected':''}`}
              onClick={()=>{setSelectedId(item.id);setReviewNote(item.human_note||'')}}
            >
              <div className="ri-finding-top">
                <span>#{item.id} · {item.label}</span>
                <span className={`ri-sev ${item.severity}`}>{item.severity}</span>
              </div>
              <div className="ri-finding-sub">
                Area {item.region?.area_pct??0}% · Conf {formatPct(item.confidence)}
                {item.human_review?` · Review: ${item.human_review.replaceAll('_',' ')}`:''}
              </div>
            </button>)}
          </div>

          {(report.experimental_yolo_detections?.length>0||report.crack_detections?.length>0)&&<div className="ri-limitations">
            <strong>Crack / Experimental YOLO Candidates</strong>
            <ul>
              {(report.crack_detections||[]).map((c:any,i:number)=><li key={'c'+i}>{c.class} ({c.is_new_vs_before?'NEW':'existing'}) · conf {formatPct(c.confidence)}</li>)}
              {(report.experimental_yolo_detections||[]).map((y:any,i:number)=><li key={'y'+i}>{y.class||y.label} · conf {formatPct(y.confidence)}</li>)}
            </ul>
          </div>}

          {report.limitations?.length>0&&<details className="ri-limitations">
            <summary>Pipeline notes &amp; limitations</summary>
            <ul>{report.limitations.map((l:string,i:number)=><li key={i}>{l}</li>)}</ul>
          </details>}
        </div>
      </div>
    </>}
  </section>;
}
