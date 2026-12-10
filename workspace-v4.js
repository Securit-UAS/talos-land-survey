
(()=>{'use strict';
const academyMode=new URLSearchParams(location.search).get('mode')==='academy';
let academyReset=false;
let qa={},files={},fingerprint='',approval=null,busy=false,undoStack=[],redoStack=[],gesture=null;
const emptyVerification=()=>({alignment:[],dimensions:[],baselines:[],decision:null});
let verification=emptyVerification();
let viewportPrepared=false;
let boundaryEdit=null,pickedVertex=null,hoveredHandle=null;
const skippedTraining='Skipped — Training Dataset';
const skippedTrainingNotice='Validation skipped — Training dataset only';
const verificationOutcome=()=>verification.decision?.outcome===skippedTraining?skippedTrainingNotice:verification.decision?.outcome;
const el=(tag,txt,parent)=>{let e=document.createElement(tag);if(txt)e.textContent=txt;if(parent)parent.append(e);return e};
const btn=(parent,label,fn)=>{let b=el('button',label,parent);b.type='button';b.onclick=fn;if(academyMode&&/^Save project$/i.test(label))b.dataset.action='save';return b};
const css=el('style','',document.head);css.textContent='dialog{background:#102030;color:#edf6ff;border:1px solid #50657e;border-radius:12px;padding:24px;width:min(560px,92vw)}dialog::backdrop{background:#000b}#ready{float:right;padding:10px;border-radius:6px;font-weight:bold}#properties{padding:10px;border:1px solid #50657e;border-radius:8px}#mapTools button.active{background:#26759b}#mapReadout{bottom:90px}#packageSummary{white-space:pre-wrap} @media print{#ready,#mapReadout,dialog{display:none!important}}';
const ready=el('span','Not set',document.querySelector('header'));ready.id='ready';ready.style.position='absolute';ready.style.right='24px';ready.style.top='18px';
const aside=document.querySelector('aside'),advanced=el('details','',aside);el('summary','Advanced / survey QA',advanced);advanced.append(panel,control,$('status'));const packageSummary=el('p','No package loaded',advanced);packageSummary.id='packageSummary';
let boundaryShade=60;
const modal=el('dialog','',document.body);el('h2','Open a land survey',modal);el('p','Choose the folder supplied by the survey team. Include the GeoTIFF, matching TFW, Emlid CSV and DroneDeploy PDF. To resume, include your saved TALOS project.',modal);
const folder=el('input','',modal);folder.type='file';folder.multiple=true;folder.setAttribute('webkitdirectory','');const message=el('p','Select a survey folder to begin.',modal);btn(modal,'Close / manual import',()=>modal.close());const open=btn(aside,'Open survey folder / resume',()=>{folder.value='';modal.showModal()});aside.prepend(open);
const properties=el('section','',aside);properties.id='properties';aside.prepend(properties);
const snapshot=()=>JSON.stringify({features,hiddenKinds:[...hiddenKinds],verification});
const projectState=()=>JSON.stringify({
  geometry:snapshot(), gcps, site:$('site').value, operator:$('operator').value,
  date:$('date').value, details:readSurveyDetails(),boundaryShade
});
const hasChanges=()=>!!boundaryEdit||!!draft.length||projectState()!==savedState;
const allowReplace=()=>!hasChanges()||confirm('Replace the current survey and discard unsaved changes?');
function remember(){undoStack.push(snapshot());if(undoStack.length>100)undoStack.shift();redoStack=[]}
function restore(stack,other){
  if(!stack.length)return;
  other.push(snapshot());
  const state=JSON.parse(stack.pop());
  features=state.features;
  verification=state.verification;
  readiness();
  hiddenKinds.clear();
  for(const kind of state.hiddenKinds)hiddenKinds.add(kind);
  selected=-1; draft=[]; cancelTrace(); schedule(); draw(); props();
}
function resetWorkspace(){
  selected=-1; draft=[]; hiddenKinds.clear(); undoStack=[]; redoStack=[];
  hover=null; gesture=null; verifyPoint=null; checks=[]; cancelTrace();
  savedState=projectState(); schedule(); draw(); props();
}
function norm(s){return String(s).trim().toLowerCase().replace(/[\s_-]*checkpoint$/i,'').trim()}
function parseReport(s){const get=re=>s.match(re)?.[1]?.trim()??null;const num=re=>{let v=get(re);return v===null?null:Number(v.replace(/,/g,''))};return {site:get(/Project Name\s+(.+?)(?=\s+Photogrammetry Engine)/i),capture:get(/Date Of Capture\s+([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/i),processed:get(/Date Processed\s+([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/i),mode:get(/Processing Mode\s+(\w+)/i),sensor:get(/Image Sensors\s+(.+?)(?=\s+Average GPS Trust)/i),gsd:num(/GSD Orthomosaic\s*(?:\(GSD DEM\))?\s*([\d.]+)\s*cm/i),gcpRms:num(/Mean GCP RMS Error\s*([\d.]+)\s*cm/i),checkpointRms:num(/Mean Checkpoint RMS Error\s*([\d.]+)\s*cm/i),gcpCount:num(/GCP count\s*(\d+)\s*\//i),coverage:num(/Area Bounds\s*\(Coverage\)\s*[\d,.]+\s*m\s*[²2]\s*\(([\d.]+)%/i),aligned:num(/Images Uploaded\s*\(Aligned %\)\s*\d+\s*\(([\d.]+)%/i),text:s}}
async function pdfText(file){const lib=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';const doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise;let out=[];for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),t=await p.getTextContent();out.push(t.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join(''))}return out.join('\n')}
async function hash(f){if(!crypto.subtle)throw Error('Secure browser context required for file verification');return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('')}
function readiness(){let state=!meta?'Not set':qa.conflict?'Alignment conflict':isTraining()?trainingMark:readSurveyDetails().type==='aerial'&&approval&&fingerprint&&approval.fingerprint===fingerprint&&qa.tfw==='Agrees'?'Approved — ready to survey':'Alignment / accuracy review required';ready.textContent=state;ready.style.background=!meta||qa.conflict?'#922f35':state.startsWith('Approved')?'#17663c':'#805b12';packageSummary.textContent=Object.entries(qa).filter(([k])=>k!=='report').map(([k,v])=>k+': '+v).join('\n');if(qa.report)packageSummary.textContent+='\n'+Object.entries(qa.report).filter(([k])=>k!=='text').map(([k,v])=>k+': '+(v??'Not reported')).join('\n')}
function assign(id,f){let d=new DataTransfer();d.items.add(f);$(id).files=d.files}
const originalTiff=$('tiff').onchange,originalCsv=$('csv').onchange,originalTfw=$('tfw').onchange;
let loadedTiff;
function startProject(file) {
  mapAngle=0;viewportPrepared=false;
  verification=emptyVerification();
  if(guided)guidedStep=0;
  qa={}; approval=null; fingerprint=''; files={tiff:file}; loadedTiff=file;
  $('site').value=''; $('operator').value=''; $('date').value=new Date().toISOString().slice(0,10);
  setSurveyDetails({imagerySource:file.name,resolution:(Math.abs(meta.dx)*100).toFixed(2)+' cm/px'});
  resetWorkspace();
}
$('tiff').onchange=async()=>{
  const prior=meta;
  const file=$('tiff').files[0];
  if(!file||(!busy&&!allowReplace()))return;
  await originalTiff();
  if(meta!==prior){
    const loaded=meta;
    startProject(file);
    try{
      const tiff=await hash(file);
      if(meta===loaded)fingerprint=JSON.stringify({tiff});
    }catch(error){if(meta===loaded)qa.fingerprintError=error.message}
  }
  readiness();
};
$('tfw').onchange=async()=>{
  const file=$('tiff').files[0], worldFile=$('tfw').files[0];
  if(!file||!worldFile)return;
  if(file!==loadedTiff){
    if(!busy&&!allowReplace())return;
    const prior=meta;
    await originalTfw();
    if(meta===prior)return;
    startProject(file);
    qa.tfw='Applied to imagery; BNG assumed';
    try { fingerprint=JSON.stringify({tiff:await hash(file),tfw:await hash(worldFile)}); }
    catch(e) { qa.fingerprintError=e.message; }
    readiness();
    return;
  }
  approval=null;
  try{
    const a=(await worldFile.text()).trim().split(/\s+/).map(Number);
    if(a.length!==6||!a.every(Number.isFinite)||a[0]<=0||a[3]>=0)throw Error('Invalid world file');
    let delta=0;
    for(const x of [0,meta.w])for(const y of [0,meta.h]){
      const east=a[4]+a[0]*(x-.5)+a[2]*(y-.5);
      const north=a[5]+a[1]*(x-.5)+a[3]*(y-.5);
      delta=Math.max(delta,Math.hypot(east-meta.x-x*meta.dx,north-meta.y-y*meta.dy));
    }
    qa.conflict=delta>0.001;
    qa.tfw=qa.conflict?'Disagrees':'Agrees';
  }catch(e){qa.tfw=e.message;qa.conflict=true}
  readiness();
};
function discoverPackage(list){
  const one=(pattern,label,required=false)=>{
    const candidates=list.filter(file=>pattern.test(file.name));
    if(candidates.length>1)throw Error('Multiple '+label+' files: '+candidates.map(file=>file.name).join(', ')+'. Keep one and retry.');
    if(required&&!candidates.length)throw Error('No '+label+' file found. Add one and retry.');
    return candidates[0];
  };
  return {tiff:one(/\.tiff?$/i,'GeoTIFF',true),tfw:one(/\.tfw$/i,'world file'),
    csv:one(/\.csv$/i,'ground control CSV'),pdf:one(/\.pdf$/i,'processing PDF'),
    manifest:one(/^Survey_Info\.json$/i,'Survey_Info metadata'),project:one(/\.talos\.json$/i,'TALOS project')};
}
async function importControl(file){
  const rows=parseCSV(await file.text());
  const header=(rows.shift()||[]).map(cell=>cell.toLowerCase().replace(/[^a-z]/g,''));
  const e=header.findIndex(cell=>cell.startsWith('easting')),n=header.findIndex(cell=>cell.startsWith('northing'));
  const id=header.findIndex(cell=>/^(name|pointname|pointid|id|point)$/.test(cell));
  const type=header.findIndex(cell=>/^(type|status|classification|pointtype)$/.test(cell));
  if(e<0||n<0)throw Error('CSV requires Easting and Northing columns');
  const imported=[];
  for(const row of rows){
    if(!row[e]?.trim()||!row[n]?.trim()||![+row[e],+row[n]].every(Number.isFinite))continue;
    const name=row[id]?.trim()||String(imported.length+1),label=row[type]?.trim()||'';
    const status=/checkpoint|check point/i.test(label+' '+name)?'Checkpoint':/^(gcp|ground control point)$/i.test(label)?'GCP':'Unclassified';
    imported.push({id:name,p:[+row[e],+row[n]],status});
  }
  if(!imported.length)throw Error('No valid coordinate rows');
  if(new Set(imported.map(point=>point.id)).size!==imported.length)throw Error('Duplicate marker identifiers');
  gcps=imported;
  return imported.length;
}
async function importPackage({manifest,project,...incoming},training){
  message.textContent='Loading map…';
  boundaryShade=60;
  const previousMap=meta;
  assign('tiff',incoming.tiff);
  await $('tiff').onchange();
  if(incoming.tfw){assign('tfw',incoming.tfw);await $('tfw').onchange()}
  if(meta===previousMap||!meta||!fingerprint)throw Error('Map could not be loaded: '+$('status').textContent);
  if(training){
    qa.hostedDemo=true;
    qa.training='Hosted training data; independent validation not supplied';
    setSurveyDetails({...readSurveyDetails(),type:'training'});
  }
  files=incoming;
  if(!files.tfw)qa.tfw='Not supplied';
  qa.control='No control supplied';
  if(files.csv){
    assign('csv',files.csv);
    try{qa.control=(await importControl(files.csv))+' points; CRS requires survey team confirmation'}
    catch(error){qa.control='Import failed: '+error.message}
  }
  if(files.pdf){
    message.textContent='Reading processing report…';
    try{
      qa.report=parseReport(await pdfText(files.pdf));
      if(qa.report.site)$('site').value=qa.report.site;
      for(const point of gcps){
        const escaped=point.id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        if(new RegExp('(?:^|\\s)'+escaped+'[\\s_-]*checkpoint(?:\\s|$)','i').test(qa.report.text))point.status='Checkpoint';
      }
      qa.reportMatch='Survey team must confirm exact processing revision';
    }catch(error){qa.reportError=error.message}
  }else qa.reportError='No report supplied';
  if(!$('site').value)$('site').value=incoming.tiff.name.replace(/\.tiff?$/i,'');
  message.textContent='Verifying source files…';
  const hashes={};
  for(const key of ['tiff','tfw','csv','pdf'])if(files[key])hashes[key]=await hash(files[key]);
  fingerprint=JSON.stringify(hashes);
  if(manifest&&!training){
    try{
      const a=JSON.parse(await manifest.text());
      if(a.fingerprint===fingerprint&&a.approved===true&&a.reviewer&&a.tolerance>0&&a.horizontalRMSE>0&&a.horizontalRMSE<=a.tolerance)approval=a;
      else qa.approval='Manifest mismatch or invalid approval';
    }catch{qa.approval='Invalid Survey_Info metadata'}
  }
  applyReportDetails();
  if(readSurveyDetails().captureDate)$('date').value=readSurveyDetails().captureDate;
  savedState=projectState();
  if(!training)await chooseSession(project);
  controls();readiness();schedule();draw();modal.close();
}
folder.onchange=async()=>{
  if(academyMode)return;
  if(busy||!allowReplace())return;
  busy=true;
  try{
    const list=[...folder.files].filter(file=>file.webkitRelativePath.split('/').length===2);
    await importPackage(discoverPackage(list),false);
  }catch(error){message.textContent=error.message;readiness()}
  finally{busy=false;folder.value=''}
};
btn(advanced,'Prepare approval manifest',()=>{if(readSurveyDetails().type!=='aerial'||!fingerprint||qa.conflict||qa.tfw!=='Agrees'||!qa.report||!files.csv)return alert('Load and verify the complete survey package first.');let reviewer=prompt('Survey team reviewer name');if(!reviewer)return;let tolerance=Number(prompt('Agreed horizontal RMSE tolerance (cm)'));let horizontalRMSE=Number(prompt('Independently verified horizontal RMSE (cm); do not enter 3D RMS'));if(!(tolerance>0&&horizontalRMSE>0&&horizontalRMSE<=tolerance))return alert('Accuracy not accepted.');if(!confirm('Confirm exact report revision, BNG control, independent checkpoint suitability and map alignment?'))return;approval={approved:true,reviewer,tolerance,horizontalRMSE,fingerprint,date:new Date().toISOString()};download('Survey_Info.json',new Blob([JSON.stringify(approval,null,2)],{type:'application/json'}));readiness()});
function props(){properties.replaceChildren();let f=features[selected];$('selected').value=String(selected);selectFeature();el('h2',f?'Selected feature':'Draw or select a feature',properties);if(!f){el('p','Click points, double-click to finish. Select a shape to edit its corners.',properties);return}let n=el('input','',properties);n.placeholder='Area name';n.value=f.name||f.kind;n.disabled=!!f.locked;n.onchange=()=>{remember();f.name=n.value;schedule();draw()};let k=el('select','',properties);kinds.forEach(x=>k.add(new Option(x,x)));k.value=kinds.includes(f.kind)?f.kind:'Custom';k.disabled=!!f.locked;k.onchange=()=>{let v=k.value==='Custom'?prompt('Custom classification',f.kind):k.value;if(!v){props();return}remember();f.kind=v;f.color=colors[kinds.indexOf(k.value)];schedule();draw();props()};el('p',measure(f).toFixed(2)+(f.type==='area'?' m²':' m'),properties);btn(properties,'Delete feature',()=>deleteFeature(selected)).disabled=!!f.locked}
function hit(p,f){
  if(!visible(f))return false;
  if(f.type==='point')return distance(p,screen(f.points[0]))<9;
  const rings=featureRings(f);
  if(f.type==='area'){
    const inside=ring=>{
      let within=false;
      for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const [x,y]=screen(ring[i]),[px,py]=screen(ring[j]);
        if((y>p[1])!==(py>p[1])&&p[0]<(px-x)*(p[1]-y)/(py-y)+x)within=!within;
      }
      return within;
    };
    if(inside(rings[0])&&!rings.slice(1).some(inside))return true;
  }
  return rings.some(ring=>ring.some((q,i)=>
    (i+1<ring.length||f.type==='area')&&projectEdge(p,q,ring[(i+1)%ring.length]).distance<9));
}
const prevDraw=draw;draw=function(clean=false){prevDraw(clean);if(clean||!meta)return;for(let f of features){let p=screen(f.points[0]);ctx.font='bold 13px system-ui';ctx.strokeStyle='#000';ctx.lineWidth=4;let label=f.name||f.kind;ctx.strokeText(label,p[0]+8,p[1]+16);ctx.fillStyle='white';ctx.fillText(label,p[0]+8,p[1]+16)}};
function mode(m){cancelTrace();pickedVertex=null;hoveredHandle=null;canvas.style.cursor='';hover=null;$('mode').value=m;draft=[];selected=-1;for(let b of tools.querySelectorAll('button'))b.classList.toggle('active',b.dataset.mode===m);draw();props()}
tools.replaceChildren();for(let [label,m] of [['Move map','pan'],['Draw area','area'],['Measure line','line'],['Point','point'],['Select / edit','edit']]){let b=btn(tools,label,()=>{if(!draft.length||$('mode').value===m||confirm('Discard the unfinished drawing?')){if($('mode').value!==m)mode(m)}});b.dataset.mode=m}btn(tools,'Undo',()=>draft.length?(draft.pop(),draw()):restore(undoStack,redoStack));btn(tools,'Redo',()=>{if(!draft.length)restore(redoStack,undoStack)});btn(tools,'Finish drawing',()=>finish());btn(tools,'Fit map',fit);
const oldFinish=finish;finish=function(){if(!meta||qa.conflict)return;const type=$('mode').value;
  if(!['area','line','point'].includes(type)||!validPoints(draft,type))return;
  if(type==='area'&&!validRing(draft)){showHint('Use at least three distinct vertices. Check that polygon edges do not cross.');return}
  if(type==='area'&&samePoint(draft[0],draft.at(-1)))draft.pop();remember();oldFinish();selected=features.length-1;mode('edit');selected=features.length-1;draw();props()};$('finish').onclick=finish;
$('save').onclick=()=>{if(!meta||!fingerprint||qa.conflict)return alert('Load a verified GeoTIFF and resolve any alignment conflict first.');download(($('site').value||'survey').replace(/[^\w -]/g,'_')+'.talos.json',new Blob([JSON.stringify({version:3,fingerprint,meta,features,gcps,hiddenKinds:[...hiddenKinds],site:$('site').value,operator:$('operator').value,date:$('date').value,details:readSurveyDetails(),verification:{schema:1,observations:verification},loupe:loupeSettings,boundaryShade,view:{scale,ox,oy,mapAngle,viewportPrepared,width:canvas.width,height:canvas.height}},null,2)],{type:'application/json'}))};
async function resume(file){let p=JSON.parse(await file.text());if(qa.conflict||p.version!==3||!fingerprint||p.fingerprint!==fingerprint)throw Error('Saved project does not match this survey package');if(p.hiddenKinds!==undefined&&(!Array.isArray(p.hiddenKinds)||!p.hiddenKinds.every(k=>typeof k==='string')))throw Error('Invalid project layers');if(!Array.isArray(p.features)||!p.features.every(f=>f&&['area','line','point'].includes(f.type)&&typeof f.kind==='string'&&/^#[0-9a-f]{6}$/i.test(f.color)&&validFeature(f)&&validHolePlacement(f)))throw Error('Invalid project geometry');
  if(!Array.isArray(p.gcps)||!p.gcps.every(g=>g&&typeof g.id==='string'&&validPoints([g.p],'point')))throw Error('Invalid project control points');
  const observations=p.verification?.observations;
  if(p.verification && (p.verification.schema!==1 || !Array.isArray(observations?.alignment) ||
    !Array.isArray(observations?.dimensions) || !Array.isArray(observations?.baselines) ||
    observations.alignment.some(row=>!row || typeof row.id!=='string' || typeof row.status!=='string') ||
    (observations.decision!==null && typeof observations.decision?.outcome!=='string')))
    throw Error('Invalid survey verification records');
  if(p.details?.type==='training'||observations?.decision?.outcome===skippedTraining)qa.training='Training project; independent validation not supplied';
  verification=observations || emptyVerification();
  if(p.loupe)changeLoupe(p.loupe);
  boundaryShade=Number.isFinite(p.boundaryShade)?Math.max(0,Math.min(80,p.boundaryShade)):60;
  features=p.features; gcps=p.gcps; resetWorkspace();
  for(const kind of p.hiddenKinds||[])hiddenKinds.add(kind);
  for(let k of ['site','operator','date'])$(k).value=p[k]||'';setSurveyDetails(p.details);savedState=projectState();readiness();if(p.view&&[p.view.scale,p.view.ox,p.view.oy].every(Number.isFinite)&&p.view.scale>0){({scale,ox,oy}=p.view);mapAngle=Number.isFinite(p.view.mapAngle)?p.view.mapAngle:0;viewportPrepared=p.view.viewportPrepared===true;if(Number.isFinite(p.view.width))ox+=(canvas.width-p.view.width)/2;if(Number.isFinite(p.view.height))oy+=(canvas.height-p.view.height)/2}selected=-1;draft=[];schedule();draw();props();if(guided){guidedStep=verification.decision?(hasBoundary()?2:1):5;refreshGuided()}}
$('project').onchange=async()=>{const input=$('project');try{if(!academyMode&&input.files[0]&&allowReplace())await resume(input.files[0])}catch(e){alert(e.message)}finally{input.value=''}};

const library=[['Total site extent','#ef4444'],['Operational / occupied land','#f97316'],['Client-supplied ownership boundary','#e2e8f0'],['Main building footprint','#2563eb'],['Ancillary building','#60a5fa'],['Temporary structure','#818cf8'],['Other permanent structure','#6366f1'],['Footpaths and pedestrian areas','#cbd5e1'],['Service yards and loading areas','#b45309'],['General hardstanding','#f59e0b'],['Unsurfaced tracks','#a16207'],['Maintained grassland','#4ade80'],['Rough grassland','#84cc16'],['Woodland','#166534'],['Scrub and vegetation','#65a30d'],['Formal gardens and planting','#a3e635'],['Agricultural land','#ca8a04'],['Bare ground','#a8a29e'],['Natural grass sports pitch','#10b981'],['Artificial sports pitch','#14b8a6'],['Playground','#fb923c'],['Outdoor courts','#f43f5e'],['Other recreational land','#2dd4bf'],['Standing water','#0ea5e9'],['Watercourse','#38bdf8'],['Drainage / attenuation basin','#0891b2'],['Wetland','#155e75'],['Cemetery and burial grounds','#7c3aed'],['Memorial gardens','#c084fc'],['Utilities and infrastructure','#eab308'],['Vacant or unused land','#78716c'],['Construction / development land','#b91c1c'],['Unclassified / requires review','#9ca3af'],['Hedge','#65a30d'],['Kerb','#cbd5e1'],['Drainage channel','#0891b2'],['Retaining wall','#a16207'],['Road centreline','#64748b'],['General distance','#ffffff']];
for(const [k,c] of library){if(!kinds.includes(k)){kinds.push(k);colors.push(c);$('kind').add(new Option(k,k))}}
const hiddenKinds=new Set();let snapping=true,verifyPoint=null,checks=[],savedState='',recon=null;
const layers=el('details','',aside);el('summary','Survey layers',layers);const layerRows=el('div','',layers);aside.insertBefore(layers,advanced);
function visible(f){return !f.hidden&&!hiddenKinds.has(f.kind)}
function refreshLayers(){layerRows.replaceChildren();for(const k of new Set(features.map(f=>f.kind))){let l=el('label','',layerRows),c=el('input','',l);c.type='checkbox';c.checked=!hiddenKinds.has(k);c.onchange=()=>{remember();c.checked?hiddenKinds.delete(k):hiddenKinds.add(k);selected=-1;props();draw()};l.append(' '+k)}}
const oldProps=props;props=function(){oldProps();let f=features[selected];if(!f)return;let l=el('label','Surface material',properties),s=el('select','',l);for(let k of surfaceOptions)s.add(new Option(k,k));s.value=f.surface||'Not specified';s.disabled=!!f.locked;s.onchange=()=>{remember();f.surface=s.value;schedule()};btn(properties,f.locked?'Unlock feature':'Lock feature',()=>{remember();f.locked=!f.locked;props();schedule();draw()});btn(properties,'Hide feature',()=>{remember();f.hidden=true;selected=-1;props();schedule();draw()})};
btn(layers,'Show all features',()=>{
  if(!hiddenKinds.size&&!features.some(f=>f.hidden))return;
  remember(); hiddenKinds.clear();
  for(const f of features)f.hidden=false;
  schedule(); draw(); props();
});
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const samePoint=(a,b)=>distance(a,b)<1e-8;
const featureRings=f=>[f.points,...(f.holes||[])];
function projectEdge(p,a,b){
  const u=screen(a),v=screen(b);
  const dx=v[0]-u[0],dy=v[1]-u[1],length=dx*dx+dy*dy;
  const t=length?Math.max(0,Math.min(1,((p[0]-u[0])*dx+(p[1]-u[1])*dy)/length)):0;
  return {t,p:[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],
    distance:Math.hypot(p[0]-u[0]-t*dx,p[1]-u[1]-t*dy)};
}
function editableFeature(){
  const f=features[selected];
  if(!f||!visible(f)||qa.conflict||$('mode').value!=='edit')return null;
  if(guided&&guidedStep===2&&boundaryKinds.has(f.kind)&&boundaryEdit?.feature!==f)return null;
  return f;
}
function eachEditHandle(f,visit){
  featureRings(f).forEach((ring,part)=>{
    for(let i=0;i<ring.length;i++){
      const point=ring[i];
      visit(point,i,part,false);
      if(f.type==='area'||(f.type==='line'&&i+1<ring.length)){
        const next=ring[(i+1)%ring.length];
        visit([(point[0]+next[0])/2,(point[1]+next[1])/2],i,part,true);
      }
    }
  });
}
function sameEditHandle(a,b){
  return a===b||!!(a&&b&&a.f===b.f&&a.part===b.part&&a.i===b.i&&a.midpoint===b.midpoint);
}
function nearestEditHandle(p){
  const f=editableFeature();
  if(!f||f.locked)return null;
  let vertex=null,midpoint=null;
  eachEditHandle(f,(point,i,part,mid)=>{
    const d=distance(p,screen(point));
    if(d>(mid?13:10))return;
    const hit={f,part,i,midpoint:mid,d};
    if(mid){if(!midpoint||d<midpoint.d)midpoint=hit}
    else if(!vertex||d<vertex.d)vertex=hit;
  });
  return vertex&&(!midpoint||vertex.d<=midpoint.d)?vertex:midpoint;
}
function editedRing(handle,operation,target){
  const ring=featureRings(handle.f)[handle.part].slice();
  if(operation==='insert')ring.splice(handle.i+1,0,target);
  else if(operation==='delete')ring.splice(handle.i,1);
  else ring[handle.i]=target;
  return ring;
}
function geometryWithRing(f,part,ring){
  if(!part)return {...f,points:ring};
  return {...f,holes:f.holes.map((existing,i)=>i===part-1?ring:existing)};
}
function ringsTouch(a,b){
  const side=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){
    const p=a[i],q=a[(i+1)%a.length],r=b[j],s=b[(j+1)%b.length];
    if([0,1].some(k=>Math.max(p[k],q[k])<Math.min(r[k],s[k])||Math.max(r[k],s[k])<Math.min(p[k],q[k])))continue;
    if(side(p,q,r)*side(p,q,s)<=0&&side(r,s,p)*side(r,s,q)<=0)return true;
  }
  return false;
}
function validEditedGeometry(f){
  if(featureRings(f).some(ring=>ring.some((point,i)=>i>0&&samePoint(point,ring[i-1]))))return false;
  if(f.type==='area'&&featureRings(f).some(ring=>ring.length&&samePoint(ring[0],ring.at(-1))))return false;
  if(!validFeature(f)||!validHolePlacement(f))return false;
  return !f.holes?.some((hole,i)=>ringsTouch(hole,f.points)||f.holes.slice(0,i).some(other=>ringsTouch(hole,other)));
}
function recordGeometryStep(){
  if(!boundaryEdit){remember();return}
  boundaryEdit.undo.push(snapshot());
  if(boundaryEdit.undo.length>99)boundaryEdit.undo.shift();
  boundaryEdit.redo=[];
}
function applyVertexEdit(handle,operation,target){
  const f=editableFeature();
  if(!handle||handle.f!==f||f.locked)return;
  if(operation==='delete'&&f.type==='point')return showHint('Use Delete feature for a point measurement.');
  const ring=editedRing(handle,operation,target);
  const candidate=geometryWithRing(f,handle.part,ring);
  if(!validEditedGeometry(candidate))return showHint('Edit rejected. Keep valid, non-crossing geometry and holes.');
  if(operation==='move'&&samePoint(featureRings(f)[handle.part][handle.i],target))return;
  recordGeometryStep();
  f.points=candidate.points;
  if(candidate.holes)f.holes=candidate.holes;
  pickedVertex=operation==='delete'?null:{...handle,i:handle.i+(operation==='insert'?1:0),midpoint:false};
  hoveredHandle=null;
  if(!boundaryEdit){schedule();props()}
  draw();
}
function snapTarget(p,exclude){
  if(!snapping)return null;
  let vertexHit=null,edgeHit=null;
  for(const f of features){
    if(f===exclude||!visible(f))continue;
    for(const ring of featureRings(f))for(let i=0;i<ring.length;i++){
      const a=ring[i],d=distance(p,screen(a));
      if(d<=10&&(!vertexHit||d<vertexHit.distance))vertexHit={p:a,distance:d,label:'Vertex snap'};
      if(i+1===ring.length&&f.type!=='area')continue;
      const edge=projectEdge(p,a,ring[(i+1)%ring.length]);
      if(edge.distance<=10&&(!edgeHit||edge.distance<edgeHit.distance))edgeHit={...edge,label:'Edge snap'};
    }
  }
  return vertexHit||edgeHit;
}
const snapButton=btn(tools,'Snap: on',()=>{snapping=!snapping;snapButton.textContent='Snap: '+(snapping?'on':'off');hover=null;draw()});
const sidebarToggle=btn(tools,'Hide sidebar',()=>{const hidden=document.querySelector('main').classList.toggle('wide');sidebarToggle.textContent=hidden?'Show sidebar':'Hide sidebar';sidebarToggle.setAttribute('aria-expanded',String(!hidden));});sidebarToggle.setAttribute('aria-expanded','true');
const boundaryKinds=new Set(['Total site extent','Total operational land','Operational / occupied land','Site boundary','Client-supplied ownership boundary']);
const reconciliation=el('section','',aside);aside.insertBefore(reconciliation,advanced);
const gridMeasure=measure;
function validRing(ring){return validPoints(ring,'area')&&gridMeasure({type:'area',points:ring})>0&&isSimpleRing(ring)}
function validFeature(f){
  if(!validPoints(f.points,f.type))return false;
  if(f.type==='area'&&!validRing(f.points))return false;
  if(f.holes===undefined)return true;
  return f.type==='area'&&Array.isArray(f.holes)&&f.holes.every(validRing)&&measure(f)>0;
}
measure=function(f){
  return gridMeasure(f)-(f.type==='area'?(f.holes||[]).reduce((sum,points)=>sum+gridMeasure({type:'area',points}),0):0);
};
const closeRing=ring=>[...ring,ring[0]];
function poly(f){return [featureRings(f).map(closeRing)]}
function validHolePlacement(f){
  if(!f.holes?.length)return true;
  const pc=window.polygonClipping;
  if(!pc)return false;
  try{
    const outer=[closeRing(f.points)],holes=f.holes.map(ring=>[closeRing(ring)]);
    const sum=f.holes.reduce((total,points)=>total+gridMeasure({type:'area',points}),0);
    const union=pc.union(...holes);
    return Math.abs(areaMulti(union)-sum)<1e-6&&areaMulti(pc.difference(union,outer))<1e-6;
  }catch{return false}
}
function areaMulti(m){return m.reduce((sum,p)=>sum+p.reduce((a,r,i)=>a+(i?-1:1)*measure({type:'area',points:r}),0),0)}
function reconcile(){reconciliation.replaceChildren();el('h2','Land reconciliation',reconciliation);recon=null;if(!window.polygonClipping){el('p','Geometry library unavailable — reconciliation not verified.',reconciliation);return}try{let pc=window.polygonClipping,b=features.filter(f=>f.type==='area'&&boundaryKinds.has(f.kind)&&f.kind!=='Client-supplied ownership boundary');let operational=b.filter(f=>['Total operational land','Operational / occupied land'].includes(f.kind));if(operational.length)b=operational;else b=b.filter(f=>f.kind==='Total site extent'||f.kind==='Site boundary');let a=features.filter(f=>f.type==='area'&&!boundaryKinds.has(f.kind)&&f.kind!=='Excluded land'&&f.kind!=='Unclassified / requires review');let u=[],over=[];for(let f of a){let p=poly(f);if(u.length){let intersection=pc.intersection(u,p);if(intersection.length)over=over.length?pc.union(over,intersection):intersection;u=pc.union(u,p)}else u=p}el('p','Overlapping land: '+areaMulti(over).toFixed(2)+' m²',reconciliation);if(!b.length){el('p','Draw an operational boundary to check gaps.',reconciliation);recon={over};return}let extent=pc.union(...b.map(poly)),gross=areaMulti(extent),ex=features.filter(f=>f.type==='area'&&f.kind==='Excluded land');if(ex.length)extent=pc.difference(extent,...ex.map(poly));let gaps=u.length?pc.difference(extent,u):extent,outside=u.length?pc.difference(u,extent):[],total=areaMulti(extent),gap=areaMulti(gaps);recon={over,gaps,outside,extent,gross,total,gap};el('p','Gross operational land: '+gross.toFixed(2)+' m²',reconciliation);el('p','Excluded within operational land: '+(gross-total).toFixed(2)+' m²',reconciliation);el('p','Net operational land: '+total.toFixed(2)+' m²',reconciliation);el('p','Unique classified: '+(total-gap).toFixed(2)+' m²',reconciliation);el('p','Unclassified: '+gap.toFixed(2)+' m²',reconciliation);el('p','Outside boundary: '+areaMulti(outside).toFixed(2)+' m²',reconciliation);el('p',gap>0.001||areaMulti(over)>0.001||areaMulti(outside)>0.001?'Review required':'No discrepancies above 0.001 m² (geometry only)',reconciliation)}catch(e){el('p','Geometry review required: '+e.message,reconciliation)}}
const oldSchedule4=schedule;schedule=function(){oldSchedule4();refreshLayers();reconcile();for(let [i,tr] of [...$('rows').children].entries()){let f=features[i];if(!f)continue;tr.cells[0].textContent=(f.name||f.kind)+' · '+f.kind;tr.cells[0].onclick=()=>{if(!visible(f)||(draft.length&&!confirm('Discard the unfinished drawing?')))return;mode('edit');selected=i;props();draw()};let b=tr.querySelector('button');if(b){b.disabled=!!f.locked;b.onclick=()=>deleteFeature(i)}if(f.hidden)btn(tr.cells[3],'Show feature',()=>{remember();f.hidden=false;schedule();draw()})}};
const oldDraw4=draw;draw=function(clean=false){let all=features,sel=selected;try{features=all.filter(visible);selected=features.indexOf(all[sel]);oldDraw4(clean)}finally{features=all;selected=sel}if(clean||!meta)return;if($('show').checked)for(let g of gcps){let [x,y]=screen(g.p);ctx.strokeStyle=g.status==='Checkpoint'?'#38bdf8':g.status==='GCP'?'#4ade80':'#fbbf24';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-9,y);ctx.lineTo(x-3,y);ctx.moveTo(x+3,y);ctx.lineTo(x+9,y);ctx.moveTo(x,y-9);ctx.lineTo(x,y-3);ctx.moveTo(x,y+3);ctx.lineTo(x,y+9);ctx.stroke()}if(recon)for(let [k,c] of [['over','#ff334477'],['gaps','#fbbf2444'],['outside','#a855f777']])for(let p of recon[k]||[]){ctx.beginPath();for(let ring of p){ring.forEach((q,i)=>{let [x,y]=screen(q);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath()}ctx.fillStyle=c;ctx.fill('evenodd')}drawFeedback()};
ready.style.cursor='pointer';ready.onclick=()=>{advanced.open=true;advanced.scrollIntoView({block:'nearest'})};
btn(advanced,'Verify control target',()=>{if(!meta||!gcps.length)return alert('Load survey control first');let id=prompt('Control point ID',gcps[0].id);let g=gcps.find(x=>x.id===id);if(!g)return;mode('pan');verifyPoint=g;scale=Math.min(20,Math.max(scale,4));let q=orientedPixel(...pixel(g.p));ox=canvas.width/2-q[0]*scale;oy=canvas.height/2-q[1]*scale;draw();alert('Click the centre of the physical target. This records a check, not a map correction.')});
function deleteFeature(index){
  if(qa.conflict||!features[index]||features[index].locked||!confirm('Delete feature?'))return;
  remember(); features.splice(index,1); selected=-1; schedule(); props(); draw();
}
const applyGeometry=$('apply').onclick;
$('apply').onclick=()=>{
  const f=features[selected];
  if(f?.locked||qa.conflict)return alert('Unlock the feature and resolve map alignment before editing.');
  if(f?.holes?.length)return alert('Edit this polygon and its hole vertices on the map.');
  if(!f)return applyGeometry();
  const points=$('editPoints').value.trim().split('\n').map(line=>line.split(',').map(v=>v.trim()?Number(v):NaN));
  if(f.type==='area'&&!validRing(points))return alert('Enter a simple polygon with at least three distinct non-collinear vertices.');
  const before=snapshot();
  applyGeometry();
  if(before!==snapshot()){
    undoStack.push(before); if(undoStack.length>100)undoStack.shift();
    redoStack=[]; props();
  }
};
const save4=$('save').onclick;
$('save').onclick=()=>{if(academyMode)return;if(draft.length)return alert('Finish or cancel the current drawing before saving.');if(!meta||!fingerprint||qa.conflict)return save4();save4();savedState=projectState()};
window.addEventListener('beforeunload',e=>{if(!academyReset&&meta&&hasChanges()){e.preventDefault();e.returnValue=''}});
const brand=el('img','',document.querySelector('header'));brand.src='https://securit-uas.github.io/talos-estate-manager/securit-logo.png';brand.alt='Securit Group';brand.style.cssText='float:left;width:110px;max-height:58px;object-fit:contain;margin-right:18px';document.querySelector('header').prepend(brand);
let back=el('a','← Estate Manager',document.querySelector('header'));back.href='https://securit-uas.github.io/talos-estate-manager/';back.style.cssText='color:#519df1;margin-left:16px';
let brandCss=el('style','',document.head);brandCss.textContent=':root{color-scheme:dark}body{font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#091320;color:#ecf4ff}header{background:#0b1b2d;border-bottom:1px solid #2b405b;box-shadow:0 14px 35px #0003}aside,dialog{background:#13243a;color:#ecf4ff;border-color:#2b405b}input,select,textarea{background:#0e1d30;color:#ecf4ff;border-color:#2b405b}button{background:#182c45;color:#ecf4ff;border-color:#2b405b;transition:box-shadow .18s,border-color .18s,background-color .18s}button:hover{border-color:#ff4c5b!important;box-shadow:0 0 1px #ff4c5b55,0 0 13px #ff263f88,0 0 26px #ff263f44!important}button:focus-visible{outline:2px solid #ff6571;outline-offset:3px}#mapTools>*{background:#13243aee}#mapTools button.active,#save{background:#519df1;color:#091320;border-color:#519df1}#properties{border-color:#2b405b}#stage{background:#091320}aside h2{font-size:15px}aside details{margin:12px 0}aside label{font-size:13px}#mapReadout{background:#13243aee}#ready{font-size:12px}#traceHint{background:#13243aee!important}';
for(let id of ['mode','finish','cancel','undo','fit']){let e=$(id);(e.closest('label')||e).style.display='none'}for(let id of ['tiff','csv','tfw','project']){let e=$(id);if(e)advanced.append(e.closest('label')||e)}

const traceHint=el('p','',stage);
traceHint.id='traceHint';
traceHint.setAttribute('role','status');
css.textContent+='#traceHint{position:absolute;bottom:125px;left:12px;margin:0;padding:8px;background:#202024ee;color:white;pointer-events:none}#traceHint:empty{display:none}@media print{#traceHint{display:none}}';
let traceStart=null,traceActive=false,hover=null;
function showHint(message){traceHint.textContent=message}
function cancelTrace(){
  traceStart=null; traceActive=false; hover=null;
  traceBtn.classList.remove('active'); showHint('');
}
function nearestEdge(p,start){
  let best=null;
  for(const f of features){
    if(f.type!=='area'||!visible(f)||(start&&f!==start.f))continue;
    for(const ring of featureRings(f)){
      if(start&&ring!==start.ring)continue;
      for(let i=0;i<ring.length;i++){
        const candidate=projectEdge(p,ring[i],ring[(i+1)%ring.length]);
        if(candidate.distance>14||(best&&candidate.distance>=best.distance))continue;
        best={...candidate,f,ring,i};
        if(best.t===1){best.i=(i+1)%ring.length;best.t=0}
      }
    }
  }
  return best;
}
function traceRoute(a,b){
  const ring=a.ring,n=ring.length,out=[a.p];
  if(a.i!==b.i||a.t>b.t){
    for(let i=(a.i+1)%n;;i=(i+1)%n){
      out.push(ring[i]);
      if(i===b.i)break;
    }
  }
  out.push(b.p);
  return out;
}
function chosenRoute(end,longer){
  const forward=traceRoute(traceStart,end),backward=traceRoute(end,traceStart).reverse();
  const length=points=>gridMeasure({type:'line',points});
  return (length(forward)<=length(backward))!==longer?forward:backward;
}
const traceBtn=btn(tools,'Trace boundary',()=>{
  if(!meta||qa.conflict)return;
  if(traceActive){cancelTrace();draw();return}
  if($('mode').value!=='area')mode('area');
  traceActive=true; traceBtn.classList.add('active');
  showHint('Click a polygon edge to start tracing.');
});
function drawFeedback(){
  if(hover?.route)path(hover.route,'#22d3ee',false);
  for(const target of [traceStart,hover]){
    if(!target?.p)continue;
    const [x,y]=screen(target.p);
    ctx.beginPath(); ctx.arc(x,y,7,0,Math.PI*2);
    ctx.strokeStyle='#22d3ee'; ctx.lineWidth=2; ctx.stroke();
    if(target.label){
      ctx.font='bold 12px system-ui'; ctx.lineWidth=4; ctx.strokeStyle='#111';
      ctx.strokeText(target.label,x+10,y-10);ctx.fillStyle='#fff';ctx.fillText(target.label,x+10,y-10);
    }
  }
}
function drawingTarget(p){
  if($('mode').value==='area'&&draft.length>=3&&distance(p,screen(draft[0]))<=10)
    return {p:draft[0],label:'Close polygon'};
  return snapTarget(p);
}
function appendPoint(point){
  if(!draft.length||!samePoint(draft.at(-1),point))draft.push(point.slice());
}
function traceClick(p,longer){
  const hit=nearestEdge(p,traceStart);
  if(!hit){showHint(traceStart?'Select an end on the same polygon ring.':'Select a visible polygon edge.');return}
  if(!traceStart){
    traceStart=hit;showHint('Click the end for the shorter route. Hold Shift for the longer route.');draw();return;
  }
  if(samePoint(hit.p,traceStart.p)){showHint('Select a different point on this ring.');return}
  const route=chosenRoute(hit,longer);
  if(draft.length&&!samePoint(draft.at(-1),route[0])&&!confirm('Connect the draft to the trace start with a straight segment?'))return;
  for(const point of route)appendPoint(point);
  cancelTrace();
  if(draft.length>=4&&samePoint(draft[0],draft.at(-1))){finish();return}
  showHint('Boundary added. Continue drawing or select Finish drawing.');
  draw();
}
canvas.onpointerdown=e=>{
  if(!meta||e.button!==0)return;
  const p=[e.offsetX,e.offsetY];
  gesture={p,ox,oy,moved:false,edit:nearestEditHandle(p)};
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(!meta)return;
  const p=[e.offsetX,e.offsetY],type=$('mode').value;
  if(gesture){
    if(distance(p,gesture.p)>3)gesture.moved=true;
    if(gesture.moved){
      if(gesture.edit){
        hover=snapTarget(p,gesture.edit.f);
        gesture.preview=hover?.p||world(...p);
      }else if(!boundaryEdit){
        ox=gesture.ox+p[0]-gesture.p[0];oy=gesture.oy+p[1]-gesture.p[1];hover=null;
      }
      draw();
    }
  }else if(type==='edit'){
    const next=nearestEditHandle(p);
    if(!sameEditHandle(next,hoveredHandle)){hoveredHandle=next;draw()}
    canvas.style.cursor=next?'grab':'';
  }else if(!qa.conflict&&['area','line','point'].includes(type)){
    hover=traceActive?nearestEdge(p,traceStart):drawingTarget(p);
    if(traceStart&&hover&&!samePoint(traceStart.p,hover.p))hover.route=chosenRoute(hover,e.shiftKey);
    draw();
  }
};
canvas.onpointerleave=()=>{
  if(!gesture&&(hover||hoveredHandle)){hover=null;hoveredHandle=null;draw()}
  canvas.style.cursor='';
};
canvas.onpointercancel=()=>{gesture=null;hover=null;draw()};
canvas.onpointerup=e=>{
  if(!gesture)return;
  const {moved,edit}=gesture,p=[e.offsetX,e.offsetY];
  gesture=null;hover=null;
  if(edit){
    pickedVertex=edit.midpoint?null:edit;
    if(moved){
      const target=(snapTarget(p,edit.f)?.p||world(...p)).slice();
      applyVertexEdit(edit,edit.midpoint?'insert':'move',target);
    }
    draw();return;
  }
  if(moved)return;
  if(verifyPoint){
    const q=world(...p),g=verifyPoint;
    checks.push({id:g.id,status:g.status,east:q[0]-g.p[0],north:q[1]-g.p[1]});
    qa.visualChecks=checks.map(c=>c.id+': '+(100*Math.hypot(c.east,c.north)).toFixed(2)+' cm').join('; ');
    verifyPoint=null;readiness();return;
  }
  const type=$('mode').value;
  if(type==='edit'){
    if(!boundaryEdit){
      selected=features.findLastIndex(f=>!(guided&&guidedStep===2&&boundaryKinds.has(f.kind))&&hit(p,f));
    }
    pickedVertex=null;hoveredHandle=null;props();draw();return;
  }
  if(type==='pan'||qa.conflict)return;
  if(traceActive){traceClick(p,e.shiftKey);return}
  const target=drawingTarget(p);
  if(target?.label==='Close polygon'){finish();return}
  const point=target?.p||world(...p),[x,y]=pixel(point);
  if(x<0||y<0||x>meta.w||y>meta.h)return;
  if(!draft.length||distance(p,screen(draft.at(-1)))>4)appendPoint(point);
  if(type==='point')finish();
  draw();
};
canvas.ondblclick=e=>{
  e.preventDefault();
  if(!traceActive&&['area','line'].includes($('mode').value))finish();
};
document.addEventListener('keydown',e=>{
  if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||modal.open)return;
  if(e.defaultPrevented||!review.hidden)return;
  if(boundaryEdit&&e.key==='Escape'){e.preventDefault();finishBoundaryEdit(false);return}
  if(e.key==='Delete'&&pickedVertex?.f===editableFeature()&&pickedVertex){
    e.preventDefault();applyVertexEdit(pickedVertex,'delete');return;
  }
  if(boundaryEdit)return;
  if(e.key==='Escape'&&(!draft.length||confirm('Discard the unfinished drawing?'))){draft=[];cancelTrace();draw()}
  if(e.key==='Delete'&&selected>=0&&!qa.conflict)deleteFeature(selected);
});
 
function fillRemaining(){if(!meta||qa.conflict||!window.polygonClipping)return alert('Load a valid survey first.');reconcile();let gaps=recon?.gaps;if(!gaps?.length)return alert('No remaining land, or no operational boundary.');let k=$('kind').value;if(k==='Custom')k=$('custom').value.trim();if(!k||classGroups['Linear features'].includes(k)||boundaryKinds.has(k)||['Excluded land','Unclassified / requires review'].includes(k))return alert('Select a land classification first.');let next=gaps.map(([outer,...holes],i)=>({type:'area',kind:k,name:k+' — remaining '+(i+1),color:colors[kinds.indexOf($('kind').value)]||'#ffffff',points:outer.slice(0,-1),holes:holes.map(ring=>ring.slice(0,-1))}));if(!next.every(validFeature))return alert('Remaining geometry is not valid for the current editor.');if(!confirm('Create '+next.length+' area(s), '+areaMulti(gaps).toFixed(2)+' m², as '+k+'? Existing areas will not change. Automatically generated areas must be visually checked against the aerial imagery. Verify boundary alignment and classification before approving measurements.'))return;remember();features.push(...next);selected=-1;schedule();props();draw()}
const reconcile41=reconcile;reconcile=function(){reconcile41();btn(reconciliation,'Fill gaps',gapWorkspace)};


const classGroups={
'Most Common':['Total operational land','Building footprint','Car parking','Roads and vehicle access','Grassland and landscaping','Hardstanding','Footpaths and pedestrian areas','Excluded land'],
'Boundaries':['Total operational land','Total site extent','Operational / occupied land','Site boundary','Client-supplied ownership boundary','Excluded land'],
'Buildings and structures':['Building footprint','Main building footprint','Ancillary building','Temporary structure','Other permanent structure'],
'Linear features':['Fencing','Walls','Hedge','Kerb','Drainage channel','Retaining wall','Road centreline','General distance'],
'Natural land':['Grassland and landscaping','Woodland and vegetation','Maintained grassland','Rough grassland','Woodland','Scrub and vegetation','Formal gardens and planting','Agricultural land','Bare ground'],
'Sports and recreation':['Sports pitches and recreation','Natural grass sports pitch','Artificial sports pitch','Playground','Outdoor courts','Other recreational land'],
'Specialist land':['Cemetery and burial grounds','Memorial gardens','Utilities and infrastructure','Vacant or unused land','Unused or undeveloped land','Construction / development land','Unclassified / requires review'],
'Transport and hard surfaces':['Car parking','Roads and vehicle access','Hardstanding','General hardstanding','Pedestrian areas','Footpath','Footpaths and pedestrian areas','Service yards and loading areas','Unsurfaced tracks'],
'Water and drainage':['Water and drainage','Standing water','Watercourse','Drainage / attenuation basin','Wetland'],
'Other':['Custom']};
const classSelect=$('kind'),picker=el('div','');classSelect.parentNode.insertBefore(picker,classSelect);picker.style.cssText='position:relative;margin:5px 0';const pickerTitle=btn(picker,'',()=>{pickerList.hidden=!pickerList.hidden;pickerTitle.setAttribute('aria-expanded',String(!pickerList.hidden));if(!pickerList.hidden){positionPicker();search.value='';renderClasses();search.focus()}});pickerTitle.type='button';pickerTitle.style.cssText='width:100%;display:flex;align-items:center;text-align:left;padding:10px';const pickerList=el('div','',picker);pickerList.id='classification-menu';pickerTitle.setAttribute('aria-controls',pickerList.id);pickerList.hidden=true;pickerList.style.cssText='position:fixed;width:min(max(290px,20vw),calc(100vw - 20px));background:#13243a;border:1px solid #2b405b;border-radius:8px;padding:8px;box-shadow:0 12px 30px #0008';const search=el('input','',pickerList);search.placeholder='Search classifications…';search.style.cssText='width:100%;box-sizing:border-box';const results=el('div','',pickerList);results.style.cssText='max-height:300px;overflow:auto';classSelect.style.display='none';
function swatch(parent,k){let dot=el('span','',parent);dot.style.cssText='display:inline-block;flex-shrink:0;width:12px;height:12px;border-radius:50%;margin-right:8px;border:1px solid #888;background:'+(colors[kinds.indexOf(k)]||'#fff');return dot}
function pickerRefresh(){pickerTitle.replaceChildren();swatch(pickerTitle,classSelect.value);let t=el('span',classSelect.value,pickerTitle);t.style.flex='1';el('span','▾',pickerTitle)}
function positionPicker(){
  const rect=pickerTitle.getBoundingClientRect();
  const below=innerHeight-rect.bottom;
  const above=rect.top;
  pickerList.style.left=Math.max(8,Math.min(rect.left,innerWidth-pickerList.offsetWidth-12))+'px';
  pickerList.style.top=below>=above?rect.bottom+'px':'auto';
  pickerList.style.bottom=below>=above?'auto':(innerHeight-rect.top)+'px';
  results.style.maxHeight=Math.max(55,Math.min(345,Math.max(below,above)-64))+'px';
}
aside.addEventListener('scroll',()=>{
  if(pickerList.hidden)return;
  const button=pickerTitle.getBoundingClientRect(), viewport=aside.getBoundingClientRect();
  if(button.bottom<=viewport.top||button.top>=viewport.bottom)closePicker();
  else positionPicker();
});
window.addEventListener('resize',()=>{if(!pickerList.hidden)positionPicker()});
window.addEventListener('scroll',()=>{if(!pickerList.hidden)positionPicker()});
function closePicker(){pickerList.hidden=true;pickerTitle.setAttribute('aria-expanded','false')}
function renderClasses(){results.replaceChildren();let q=search.value.toLowerCase().trim();let groups=Object.entries(classGroups).sort(([a],[b])=>a==='Most Common'?-1:b==='Most Common'?1:a.localeCompare(b));let covered=new Set(groups.flatMap(([,v])=>v));groups.push(['Additional classifications',kinds.filter(k=>!covered.has(k))]);groups.sort(([a],[b])=>a==='Most Common'?-1:b==='Most Common'?1:a.localeCompare(b));for(let [group,items] of groups){if(q&&group==='Most Common')continue;let matches=items.filter(k=>kinds.includes(k)&&k.toLowerCase().includes(q)).sort((a,b)=>a.localeCompare(b));if(!matches.length)continue;let h=el('h4',group,results);h.style.cssText='margin:10px 4px 4px;color:#9caec5';for(let k of matches){let b=btn(results,'',()=>{if(draft.length&&!confirm('Discard unfinished drawing and change classification?'))return;classSelect.value=k;classSelect.dispatchEvent(new Event('change',{bubbles:true}));mode(classGroups['Linear features'].includes(k)?'line':'area');pickerRefresh();closePicker()});b.type='button';b.style.cssText='display:flex;align-items:center;width:100%;text-align:left;margin:2px 0;white-space:normal';swatch(b,k);b.append(k)}}if(!results.childElementCount)el('p','No matching classifications.',results)}
search.addEventListener('input',renderClasses);document.addEventListener('pointerdown',e=>{if(!picker.contains(e.target))closePicker()});picker.addEventListener('keydown',e=>{if(e.key==='Escape'&&!pickerList.hidden){e.preventDefault();closePicker();pickerTitle.focus()}});classSelect.addEventListener('change',pickerRefresh);pickerRefresh();closePicker();
const schedule43=schedule;schedule=function(){schedule43();for(let [i,tr] of [...$('rows').children].entries()){let f=features[i];if(f&&tr.cells[0]){tr.cells[0].replaceChildren();let dot=swatch(tr.cells[0],f.kind);dot.style.background=f.color||dot.style.background;tr.cells[0].append(f.name&&f.name!==f.kind?f.name+' · '+f.kind:f.kind)}}};
const demoLaunch=btn(modal,'Load Demo Data',async()=>{
  if(busy||!allowReplace())return;
  busy=true;
  message.textContent='Loading public training dataset…';
  try{
    const listing=await fetch('https://api.github.com/repos/Securit-UAS/talos-land-survey/contents/demo?ref=main',{cache:'no-store'});
    if(!listing.ok)throw Error('GitHub demo listing unavailable (HTTP '+listing.status+'). Retry later or use a local survey folder.');
    const entries=await listing.json();
    if(!Array.isArray(entries))throw Error('Invalid demo folder listing. Retry later or use a local survey folder.');
    const selected=discoverPackage(entries.filter(entry=>entry.type==='file'));
    const incoming={};
    await Promise.all(Object.entries(selected).map(async ([key,entry])=>{
      if(!entry)return;
      const response=await fetch('demo/'+encodeURIComponent(entry.name)+(entry.sha?'?v='+encodeURIComponent(entry.sha):''),{cache:'no-store'});
      if(!response.ok)throw Error('Could not load '+entry.name+'. Wait for GitHub Pages to publish the demo folder, then retry.');
      incoming[key]=new File([await response.blob()],entry.name);
    }));
    await importPackage(incoming,true);
    message.textContent='Demo loaded';
  }catch(error){message.textContent=error.message;readiness()}
  finally{busy=false}
});


const detailsInputs = {};
const surveyDetails = el('details', '', aside);
surveyDetails.id = 'survey-details';
el('summary', 'Survey details and review', surveyDetails);
aside.insertBefore(surveyDetails, $('site').closest('label'));
function labelled(parent, label, tag='input') {
  const wrapper = el('label', label, parent);
  const input = el(tag, '', wrapper);
  input.setAttribute('aria-label', label);
  return input;
}
function options(parent, label, values) {
  const select = labelled(parent, label, 'select');
  for (const [value, text] of values) select.add(new Option(text, value));
  return select;
}
detailsInputs.type = options(surveyDetails, 'Survey type', Object.entries(surveyTypes));
for (const [key, label] of Object.entries(surveyFields)) {
  if (key === 'reviewStatus') {
    detailsInputs[key] = options(surveyDetails, label, ['Draft', 'In review', 'Reviewed'].map(v => [v, v]));
  } else {
    detailsInputs[key] = labelled(surveyDetails, label, key === 'limitations' ? 'textarea' : 'input');
    if (['captureDate', 'reviewDate'].includes(key)) detailsInputs[key].type = 'date';
  }
}
detailsInputs.type.onchange = readiness;
function readSurveyDetails() {
  return normalizeSurveyDetails(Object.fromEntries(Object.entries(detailsInputs).map(([k, input]) => [k, input.value])), !!qa.training);
}
function setSurveyDetails(value) {
  const details = normalizeSurveyDetails(value, !!qa.training);
  for (const [key, input] of Object.entries(detailsInputs)) input.value = details[key];
  detailsInputs.type.disabled = !!qa.training;
}
function applyReportDetails() {
  if (!qa.report?.capture) return;
  const capture = new Date(qa.report.capture + ' UTC');
  if (Number.isFinite(capture.getTime())) detailsInputs.captureDate.value = capture.toISOString().slice(0, 10);
}
function importOverview(parent){
  el('h3','Survey import summary',parent);
  const rows=[
    ['Imagery',meta.file],['Survey',$('site').value||'Not recorded'],
    ['Capture date',readSurveyDetails().captureDate||'Not available'],
    ['CRS','British National Grid · EPSG:27700'+(qa.tfw?.startsWith('Applied')?' (assumed from world file)':'')],
    ['Imagery resolution',Math.abs(meta.dx*100).toFixed(2)+' × '+Math.abs(meta.dy*100).toFixed(2)+' cm/px'],
    ['World file',qa.tfw||'Not supplied'],['Ground control CSV',qa.control||'Not supplied'],
    ['Markers',gcps.length+' imported · '+gcps.filter(g=>g.status==='GCP').length+' identified GCPs · '+gcps.filter(g=>g.status==='Checkpoint').length+' identified checkpoints'],
    ['Processing report',qa.report?'Imported · '+qa.reportMatch:qa.reportError==='No report supplied'?'Not supplied':qa.reportError?'Import failed: '+qa.reportError:'Not supplied']
  ];
  for(const warning of ['approval','resume','fingerprintError'])if(qa[warning])rows.push(['Warning',qa[warning]]);
  const list=el('dl','',parent);
  for(const [label,value] of rows){el('dt',label,list);el('dd',value,list)}
  if(qa.conflict)el('p','Warning: world-file alignment conflict.',parent);
  if(isTraining())el('p',trainingMark,parent);
}
function reviewStatus(details) {
  if (details.reviewStatus === 'Reviewed' && (!details.reviewer.trim() || !details.reviewDate)) {
    return 'Review incomplete (reviewer and date required)';
  }
  return details.reviewStatus;
}
const isTraining = () => readSurveyDetails().type === 'training';
const trainingMark = 'TRAINING DATA — NOT FOR COMMERCIAL USE';
const featureId = f => 'F' + String(features.indexOf(f) + 1).padStart(3, '0');
function measured(f) {
  if (f.type === 'point') return f.points[0].map(v => v.toFixed(3)).join(', ') + ' m E/N';
  return measure(f).toFixed(2) + (f.type === 'area' ? ' m²' : ' m');
}
function formatTotals({area,line,points}) {
  return [area && area.toFixed(2) + ' m²', line && line.toFixed(2) + ' m', points && points + ' point(s)'].filter(Boolean).join(' · ') || '0';
}
function measurementGroups(list) {
  const groups = new Map();
  for (const f of list) {
    if (!f.reviewGroup) continue;
    if (!groups.has(f.reviewGroup)) groups.set(f.reviewGroup, []);
    groups.get(f.reviewGroup).push(f);
  }
  return groups;
}
function addTable(parent, headings) {
  const table = el('table', '', parent);
  const header = el('tr', '', el('thead', '', table));
  for (const heading of headings) el('th', heading, header).scope = 'col';
  return el('tbody', '', table);
}
function addRow(body, values) {
  const row = el('tr', '', body);
  for (const value of values) el('td', value, row);
  return row;
}
function classTotals(parent) {
  el('h2', 'Classification totals', parent);
  el('p', 'Sums include all features. Unique area is clipped to net operational land. Class percentages can overlap each other.', parent);
  const body = addTable(parent, ['Classification', 'Summed measurements', 'Unique operational area', '% of net operational land']);
  const netArea = recon?.extent ? areaMulti(recon.extent) : 0;
  const geometry = netArea > 0 ? {
    clipper:window.polygonClipping, extent:recon.extent, area:areaMulti, polygon:poly,
    eligible: k => !boundaryKinds.has(k) && k !== 'Excluded land'
  } : null;
  let totals;
  try { totals = classifyMeasurements(features, measure, geometry); }
  catch {
    el('p', 'Unique areas unavailable. Review polygon geometry and reconciliation.', parent);
    totals = classifyMeasurements(features, measure, null);
  }
  for (const total of totals) {
    addRow(body, [total.kind, formatTotals(total), total.unique === null ? '—' : total.unique.toFixed(2) + ' m²',
      total.unique === null ? '—' : (100 * total.unique / netArea).toFixed(2) + '%']);
  }
}

const review = el('section', '', document.body);
review.id = 'measurement-review';
review.hidden = true;
const reviewNav = btn(document.querySelector('header'), 'Measurement Review', () => toggleReview(review.hidden));
const reviewTop = el('div', '', review);
reviewTop.className = 'review-top';
const previewPanel = el('div', '', reviewTop), reviewTools = el('div', '', reviewTop);
previewPanel.className = reviewTools.className = 'review-panel';
el('h2', 'Survey preview', previewPanel);
const reviewCanvas = el('canvas', '', previewPanel);
reviewCanvas.width = 900;
reviewCanvas.height = 520;
reviewCanvas.setAttribute('aria-label', 'Aerial imagery with selected features highlighted');
el('h2', 'Selection tools', reviewTools);
const selectionInfo = el('p', '', reviewTools);
selectionInfo.setAttribute('aria-live', 'polite');
const reviewSelection = new Set(), collapsedGroups = new Set(), knownReviewGroups=new Set(), reviewHidden=new Set();
const actions = el('div', '', reviewTools);
actions.className = 'review-actions';
const classFilter = options(actions, 'Select classification', [['', 'All classifications']]);
const nameFilter = labelled(actions, 'Filter by feature or group');
const sortOrder = options(actions, 'Sort measurement schedule', [
  ['default', 'Drawing order'], ['name', 'Feature name'], ['kind', 'Classification'],
  ['measurement', 'Measurement type and size']
]);
const reviewTable = el('div', '', review);
reviewTable.className = 'review-schedule';
const classificationProgress=el('section','',review);
classificationProgress.className='review-panel';
classificationProgress.id='classification-progress';
reviewTable.before(classificationProgress);
function drawClassificationProgress(parent,interactive=false){
  if(interactive)parent.replaceChildren();
  el('h2','Land classification progress',parent);
  if(!recon?.extent||qa.conflict){
    el('p',qa.conflict?'Resolve the imagery alignment conflict first.':'Classification progress unavailable. Check the operational boundary and geometry warnings.',parent);
    for(const item of reconciliation.querySelectorAll('p'))el('p',item.textContent,parent);
    return;
  }
  const {gross,total,gap}=recon,classified=Math.max(0,total-gap);
  const remaining=total>0?Math.min(100,Math.max(0,gap/total*100)):null;
  const overlap=areaMulti(recon.over),outside=areaMulti(recon.outside);
  const pct=value=>value===null?'Not applicable':value.toFixed(1)+'%';
  if(remaining!==null&&interactive){
    const bar=el('progress','',parent);
    bar.max=100;bar.value=100-remaining;
    bar.setAttribute('aria-label','Percentage of net operational land classified');
  }
  const area=value=>value.toFixed(2)+' m²';
  const list=el('dl','',parent);
  for(const [label,value] of [
    ['Total operational land area',area(gross)],['Excluded land area',area(gross-total)],
    ['Net land requiring classification',area(total)],['Unique classified land area',area(classified)],
    ['Remaining unclassified land area',area(gap)],['Percentage classified',pct(remaining===null?null:100-remaining)],
    ['Percentage remaining',pct(remaining)],['Overlapping measurement area',area(overlap)],
    ['Area measured outside the operational boundary',area(outside)]
  ]){el('dt',label,list);el('dd',value,list)}
  const warnings=[];
  if(gap>.001)warnings.push('unclassified land remains');
  if(overlap>.001)warnings.push('overlapping measurements');
  if(outside>.001)warnings.push('measurements outside the classifiable boundary');
  if(warnings.length)el('p','Geometry review required: '+warnings.join('; ')+'.',parent);
  if(interactive)btn(parent,'Classify remaining land',gapWorkspace).disabled=gap<=.001;
}
let surveyView, hiddenSurveyNodes = [], zoomSelection = false;
let reviewView={angle:0,zoom:1,x:0,y:0};
function toggleReview(on) {
  if (on && !meta) return alert('Load a survey first');
  if (on && draft.length) return alert('Finish or cancel the current drawing first');
  if (on && guided && !verification.decision) return goGuided(5);
  review.hidden = !on;
  reviewNav.textContent = on ? 'Survey Workspace' : 'Measurement Review';
  if (on) {
    reviewView={angle:mapAngle,zoom:1,x:0,y:0};zoomSelection=false;
    surveyView = {scale, ox, oy, width:canvas.width, height:canvas.height};
    hiddenSurveyNodes = [...document.querySelectorAll('main,#schedule')].filter(node => !node.hidden);
    hiddenSurveyNodes.forEach(node => node.hidden = true);
    renderReview();
  } else {
    hiddenSurveyNodes.forEach(node => node.hidden = false);
    const view = surveyView;
    requestAnimationFrame(() => {
      if (!review.hidden) return;
      resize();
      scale = view.scale;
      ox = view.ox + (canvas.width - view.width) / 2;
      oy = view.oy + (canvas.height - view.height) / 2;
      draw();
      props();
    });
  }
}
function reviewChosen() { return reviewEligible().filter(f => reviewSelection.has(f)); }
function reviewEligible(){return reviewFiltered().filter(f=>visible(f)&&!reviewHidden.has(f.reviewGroup||f))}
function reviewFiltered() {
  const query = nameFilter.value.trim().toLowerCase();
  const list = features.filter(f => (!classFilter.value || f.kind === classFilter.value) &&
    [f.name || f.kind, f.reviewGroupName, featureId(f)].some(value => value?.toLowerCase().includes(query)));
  const sorts = {
    name: (a,b) => (a.name || a.kind).localeCompare(b.name || b.kind),
    kind: (a,b) => a.kind.localeCompare(b.kind),
    measurement: (a,b) => a.type.localeCompare(b.type) || measure(b) - measure(a)
  };
  return sorts[sortOrder.value] ? list.sort(sorts[sortOrder.value]) : list;
}
[nameFilter, sortOrder].forEach(input => input.addEventListener('input', renderReview));
classFilter.addEventListener('change',()=>{reviewSelection.clear();if(classFilter.value)for(const f of reviewEligible())if(!f.reviewGroup&&!f.locked)reviewSelection.add(f);renderReview()});
const groupName=labelled(actions,'Group name');
let groupNameEdited=false;groupName.addEventListener('input',()=>{groupNameEdited=true});
classFilter.addEventListener('change',()=>{groupNameEdited=false;updateReviewActions()});
function classOptions(select, current) {
  const labels = [...new Set([...kinds, ...features.map(f => f.kind)])].sort((a,b) => a.localeCompare(b));
  for (const kind of labels) select.add(new Option(kind, kind));
  select.value = current;
}
function changeReviewClass(list, kind) {
  if (!editableReview(list)) return renderReview();
  if (kind === 'Custom') kind = prompt('Custom classification')?.trim();
  if (!kind) return renderReview();
  const isLine = classGroups['Linear features'].includes(kind);
  if (kinds.includes(kind) && list.some(f => isLine ? f.type !== 'line' : f.type !== 'area')) {
    alert('Choose a classification that matches the measurement type, or use a custom classification.');
    return renderReview();
  }
  remember();
  for (const f of list) {
    f.kind = kind;
    f.color = colors[kinds.indexOf(kind)] || colors[kinds.indexOf('Custom')];
  }
  refreshReview();
}
function editableReview(list) {
  if (qa.conflict || !list.length || list.some(f => f.locked)) {
    alert('Select unlocked features and resolve any map alignment conflict before editing.');
    return false;
  }
  return true;
}
function refreshReview() { schedule(); draw(); renderReview(); }
function setReviewSelection(list, checked) {
  for (const f of list) checked ? reviewSelection.add(f) : reviewSelection.delete(f);
  renderReview();
}
const bulk = labelled(actions, 'Bulk classification', 'select');
bulk.onchange = () => changeReviewClass(reviewChosen(), bulk.value);
const selectClass = btn(reviewTools, 'Select filtered classification', () => {
  if (classFilter.value) setReviewSelection(reviewEligible(), true);
});
const matching=options(actions,'Match visible results by',[
 ['kind','Classification'],['surface','Surface material'],['name','Feature name'],['combined','Classification and surface material']
]);
const selectMatching=btn(reviewTools,'Select matching',()=>{
 const [source]=reviewChosen();
 if(!source||reviewChosen().length!==1)return;
 const key=f=>matching.value==='combined'?JSON.stringify([f.kind,f.surface||surfaceOptions[0]]):
  matching.value==='name'?(f.name||f.kind).trim().toLowerCase():matching.value==='surface'?f.surface||surfaceOptions[0]:f.kind;
 setReviewSelection(reviewEligible().filter(f=>f.type===source.type&&key(f)===key(source)),true);
});
btn(reviewTools, 'Select all visible results', () => setReviewSelection(reviewEligible(), true)).dataset.extra='true';
btn(reviewTools, 'Clear selection', () => { reviewSelection.clear(); renderReview(); });
const groupSelected=btn(reviewTools, 'Group selected', () => {
  const list = reviewChosen();
  if (list.length < 2) return alert('Select at least two features.');
  if(new Set(list.map(f=>f.type)).size!==1)return alert('Select features with the same geometry type.');
  if (!editableReview(list)) return;
  const existing=[...new Set(list.map(f=>f.reviewGroup).filter(Boolean))];
  const selectedMembers=new Set(list);
  const partial=existing.some(id=>features.some(f=>f.reviewGroup===id&&!selectedMembers.has(f)));
  const destination=existing.length===1&&!partial?existing[0]:null;
  if(partial&&!confirm('Move only selected members? Hidden, filtered-out and unselected members stay in their original groups.'))return;
  const name=groupName.value.trim()||defaultGroupName(list);
  remember();
  const id = destination||crypto.randomUUID();
  for (const f of list) { f.reviewGroup = id; f.reviewGroupName = name; }
  if(academyMode&&existing.length>1&&list.some(f=>f.kind==='Car parking')&&list.some(f=>/^(Main building footprint|Building footprint)$/.test(f.kind)))academyMerged=true;
  collapsedGroups.add(id);knownReviewGroups.add(id);reviewSelection.clear();groupNameEdited=false;classFilter.value='';zoomSelection=false;
  refreshReview();
});
const autoGroup=btn(reviewTools,'Auto-group remaining',()=>{const pending=features.filter(f=>visible(f)&&!f.reviewGroup&&!f.locked&&!boundaryKinds.has(f.kind));const buckets=new Map();for(const f of pending){const key=JSON.stringify([f.kind,f.type]);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(f)}const lists=[...buckets.values()].filter(a=>a.length>1);if(!lists.length||qa.conflict)return;remember();for(const list of lists){const id=crypto.randomUUID();for(const f of list){f.reviewGroup=id;f.reviewGroupName=f.kind}collapsedGroups.add(id);knownReviewGroups.add(id)}reviewSelection.clear();classFilter.value='';groupNameEdited=false;refreshReview()});
btn(reviewTools,'Show all groups',()=>{reviewHidden.clear();renderReview()});
const groupMap=btn(reviewTools,'Export selected map',()=>{const list=reviewChosen();if(list.length)exportMap(false,list)});
btn(reviewTools, 'Ungroup selected', () => {
  const list = reviewChosen().filter(f => f.reviewGroup);
  if (!editableReview(list)) return;
  remember();
  for (const f of list) { delete f.reviewGroup; delete f.reviewGroupName; }
  refreshReview();
});
function resetReviewFrame(){Object.assign(reviewView,{zoom:1,x:0,y:0})}
const zoomBtn = btn(reviewTools, 'Zoom to selected geometry', () => { resetReviewFrame();zoomSelection = true; drawReview(); });
btn(previewPanel, 'Fit Operational Boundary', () => { resetReviewFrame();zoomSelection = false; drawReview(); });
btn(previewPanel, 'Rotate review left', () => { reviewView.angle-=Math.PI/12;drawReview(); });
btn(previewPanel, 'Rotate review right', () => { reviewView.angle+=Math.PI/12;drawReview(); });
for(const [label,factor] of [['Zoom review in',1.25],['Zoom review out',.8]])
 btn(previewPanel,label,()=>{reviewView.zoom=Math.max(.25,Math.min(16,reviewView.zoom*factor));drawReview()});
let reviewDrag=null;
reviewCanvas.style.touchAction='none';
reviewCanvas.onpointerdown=e=>{if(e.button!==0)return;reviewDrag=[e.clientX,e.clientY,reviewView.x,reviewView.y];reviewCanvas.setPointerCapture(e.pointerId)};
reviewCanvas.onpointermove=e=>{
 if(!reviewDrag)return;
 const box=reviewCanvas.getBoundingClientRect();
 reviewView.x=reviewDrag[2]+(e.clientX-reviewDrag[0])*reviewCanvas.width/box.width;
 reviewView.y=reviewDrag[3]+(e.clientY-reviewDrag[1])*reviewCanvas.height/box.height;
 drawReview();
};
reviewCanvas.onpointercancel=()=>{reviewDrag=null};
reviewCanvas.onpointerup=e=>{
 const start=reviewDrag;reviewDrag=null;
 if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)return;
 reviewView.x=start[2];reviewView.y=start[3];
 const box=reviewCanvas.getBoundingClientRect(),p=[(e.clientX-box.left)*reviewCanvas.width/box.width,(e.clientY-box.top)*reviewCanvas.height/box.height];
 const chosen=reviewChosen(), frame=zoomSelection&&chosen.length?chosen:operationalBoundaries();
 const {angle,ratio,x,y}=mapFrame(reviewCanvas,frame,reviewView);
 const at=q=>orientedPixel(...pixel(q),angle).map((v,i)=>v*ratio+(i?y:x));
 const c=reviewCanvas.getContext('2d');
 const candidates=reviewEligible().slice().reverse().sort((a,b)=>Number(boundaryKinds.has(a.kind))-Number(boundaryKinds.has(b.kind)));
 const f=candidates.find(f=>{
  const path=new Path2D();
  for(const ring of featureRings(f)){ring.forEach((q,i)=>i?path.lineTo(...at(q)):path.moveTo(...at(q)));if(f.type==='area')path.closePath()}
  if(f.type==='point')return Math.hypot(...at(f.points[0]).map((v,i)=>v-p[i]))<8;
  if(f.type==='area')return c.isPointInPath(path,...p,'evenodd');
  c.save();c.lineWidth=12;const hit=c.isPointInStroke(path,...p);c.restore();return hit;
 });
 if(f)setReviewSelection([f],!reviewSelection.has(f));else drawReview();
};
const reviewUndo = btn(reviewTools, 'Undo', () => { restore(undoStack, redoStack); renderReview(); });
const reviewRedo = btn(reviewTools, 'Redo', () => { restore(redoStack, undoStack); renderReview(); });
const reviewAdvanced=el('details','',reviewTools);el('summary','Advanced review tools',reviewAdvanced);
for(const control of [nameFilter,sortOrder,bulk])reviewAdvanced.append(control.closest('label'));
for(const control of [selectClass,groupMap,zoomBtn])reviewAdvanced.append(control);
matching.closest('label').after(selectMatching);
reviewTools.insertBefore(actions,selectionInfo);reviewTools.insertBefore(groupSelected,selectionInfo.nextSibling);
groupSelected.style.cssText='width:100%;background:#2563eb;color:white;font-weight:700;padding:12px';
actions.style.cssText='display:grid;grid-template-columns:1fr;gap:8px';
btn(reviewTools, 'Save project', () => $('save').click());
function drawReview() {
  const chosen = reviewChosen().filter(f=>visible(f)&&!reviewHidden.has(f.reviewGroup||f));
  const shown=features.filter(f=>visible(f)&&!reviewHidden.has(f.reviewGroup||f));
  const frame=zoomSelection&&chosen.length?chosen:operationalBoundaries();
  const projection=mapFrame(reviewCanvas,frame,reviewView);
  renderMap(reviewCanvas,shown,{projection,compass:true});
  const c=reviewCanvas.getContext('2d'),{angle,ratio,x,y}=projection;
  const at=q=>orientedPixel(...pixel(q),angle).map((v,i)=>v*ratio+(i?y:x));
  c.save();c.strokeStyle='#ffffff';c.lineWidth=3;c.setLineDash([5,3]);for(const f of chosen){c.beginPath();for(const ring of featureRings(f)){ring.forEach((q,i)=>i?c.lineTo(...at(q)):c.moveTo(...at(q)));if(f.type==='area')c.closePath()}if(f.type==='point')c.arc(...at(f.points[0]),8,0,Math.PI*2);c.stroke()}c.restore();
}
function reviewCheckbox(parent, label, list) {
  const check = el('input', '', parent);
  check.type = 'checkbox';
  check.setAttribute('aria-label', label);
  check.disabled=!list.length;
  check.checked = list.length>0&&list.every(f => reviewSelection.has(f));
  check.indeterminate = !check.checked && list.some(f => reviewSelection.has(f));
  check.onchange = () => setReviewSelection(list, check.checked);
}
function reviewFeatureRow(body, f) {
  const row = el('tr', '', body), id = featureId(f);
  row.classList.toggle('highlighted', reviewSelection.has(f));
  row.classList.toggle('group-member', !!f.reviewGroup);
  reviewCheckbox(el('td', '', row), 'Select ' + id, visible(f)?[f]:[]);
  const nameCell = el('td', id + (f.locked ? ' · Locked' : '') + (visible(f) ? '' : ' · Hidden on map'), row);
  const name = el('input', '', nameCell);
  name.setAttribute('aria-label', 'Name for ' + id);
  name.value = f.name || f.kind;
  const classification = el('select', '', el('td', '', row));
  classification.setAttribute('aria-label', 'Classification for ' + id);
  classOptions(classification, f.kind);
  classification.onchange = () => changeReviewClass([f], classification.value);
  const surface = el('select', '', el('td', '', row));
  surface.setAttribute('aria-label', 'Surface material for ' + id);
  for (const value of new Set([...surfaceOptions, f.surface].filter(Boolean))) surface.add(new Option(value, value));
  surface.value = f.surface || surfaceOptions[0];
  name.disabled = classification.disabled = surface.disabled = !!f.locked || !!qa.conflict;
  name.onchange = () => {
    const next = name.value.trim() || f.kind;
    name.value = next;
    if (next === (f.name || f.kind)) return;
    remember(); f.name = next; schedule(); draw(); updateReviewActions();
  };
  surface.onchange = () => { remember(); f.surface = surface.value; schedule(); updateReviewActions(); };
  el('td', measured(f), row);
}
function defaultGroupName(list){
  return list.find(f=>f.reviewGroupName)?.reviewGroupName ||
    (list.length&&list.every(f=>f.kind===list[0].kind)?list[0].kind:'Combined measurements');
}
function updateReviewActions() {
  const list = reviewChosen();
  const selectedGroups=new Set(list.map(f=>f.reviewGroup).filter(Boolean));
  if(!groupNameEdited)groupName.value=list.length?defaultGroupName(list):classFilter.value||'';
  bulk.disabled = !list.length || list.some(f => f.locked) || !!qa.conflict;
  zoomBtn.disabled = !list.some(visible);
  selectMatching.disabled=list.length!==1;
  groupSelected.textContent=selectedGroups.size>1?'Merge selected groups':selectedGroups.size===1&&list.some(f=>!f.reviewGroup)?'Add to group':'Group selected';
  groupSelected.disabled=list.length<2||new Set(list.map(f=>f.type)).size>1||list.some(f=>f.locked)||!!qa.conflict;
  groupMap.disabled=!list.length||!!qa.conflict;
  reviewUndo.disabled = !undoStack.length;
  reviewRedo.disabled = !redoStack.length;
  selectionInfo.textContent = list.length + ' selected · ' + formatTotals(groupMeasurements(list, measure)) + ' summed · '+features.filter(f=>!f.reviewGroup&&!boundaryKinds.has(f.kind)).length+' ungrouped';
  if(new Set(list.map(f=>f.type)).size>1)selectionInfo.textContent+=' · Grouping requires one geometry type';
}
function renderReview() {
  if (review.hidden) return;
  drawClassificationProgress(classificationProgress,true);
  const eligible=new Set(reviewEligible());
  for (const f of reviewSelection) if (!eligible.has(f)) reviewSelection.delete(f);
  const previousClass = classFilter.value;
  classFilter.replaceChildren(new Option('All classifications', ''));
  for (const kind of [...new Set(features.map(f => f.kind))].sort((a,b) => a.localeCompare(b))) classFilter.add(new Option(kind, kind));
  classFilter.value = [...classFilter.options].some(option => option.value === previousClass) ? previousClass : '';
  selectClass.disabled = !classFilter.value;
  bulk.replaceChildren(new Option('Choose a classification', ''));
  classOptions(bulk, '');
  updateReviewActions();
  const filtered = reviewFiltered();
  const groups = measurementGroups(features);
  const rendered = new Set();
  reviewTable.replaceChildren();
  el('h2', 'Measurement schedule', reviewTable);
  const body = addTable(reviewTable, ['Select', 'Feature', 'Classification', 'Surface material', 'Measurement']);
  for (const f of filtered) {
    if (!f.reviewGroup) { reviewFeatureRow(body, f); continue; }
    const id = f.reviewGroup;
    if (rendered.has(id)) continue;
    rendered.add(id);
    const members = groups.get(id), row = el('tr', '', body);
    if(!knownReviewGroups.has(id)){knownReviewGroups.add(id);collapsedGroups.add(id)}
    row.className = 'group-row';
    const name = members[0].reviewGroupName || 'Unnamed group';
    reviewCheckbox(el('td', '', row), 'Select group ' + name, members.filter(f=>eligible.has(f)));
    const heading = el('td', '', row), collapsed = collapsedGroups.has(id);
    heading.colSpan = 3;
    const expand = btn(heading, (collapsed ? 'Expand ' : 'Collapse ') + name + ' (' + members.length + ')', () => {
      collapsed ? collapsedGroups.delete(id) : collapsedGroups.add(id);
      renderReview();
    });
    expand.setAttribute('aria-expanded', String(!collapsed));
    btn(heading,reviewHidden.has(id)?'Show':'Hide',()=>{reviewHidden.has(id)?reviewHidden.delete(id):reviewHidden.add(id);renderReview()});
    btn(heading, 'Rename group', () => {
      if (!editableReview(members)) return;
      const next = prompt('Group name', name)?.trim();
      if (!next || next === name) return;
      remember();
      for (const member of members) member.reviewGroupName = next;
      refreshReview();
    }).disabled = members.some(member => member.locked) || !!qa.conflict;
    el('td', formatTotals(groupMeasurements(members, measure)) + ' summed', row);
    if (!collapsed) filtered.filter(member => member.reviewGroup === id).forEach(member => reviewFeatureRow(body, member));
  }
  if (!filtered.length) el('p', 'No matching features.', reviewTable);
  classTotals(reviewTable);
  drawReview();
}

function mapFrame(target,frame=[],view={}){
  const {width:w,height:h}=target, {angle=mapAngle,zoom=1,x:panX=0,y:panY=0}=view;
  const points=frame.length?frame.flatMap(f=>f.points.map(pixel)):[[0,0],[meta.w,0],[meta.w,meta.h],[0,meta.h]];
  let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  for(const [u,v] of points){
    const [x,y]=orientedPixel(u,v,angle);
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  const ratio=zoom*(frame.length?.84:.98)*Math.min(w/Math.max(1,r-l),h/Math.max(1,b-t));
  return {angle,ratio,x:w/2-(l+r)*ratio/2+panX,y:h/2-(t+b)*ratio/2+panY};
}
function sourceBounds(target,{angle,ratio,x,y},padding=0){
  const pts=[[0,0],[target.width,0],[target.width,target.height],[0,target.height]]
    .map(([u,v])=>rotatePair((u-x)/ratio,(v-y)/ratio,-angle))
    .map(([u,v])=>[u,v/Math.abs(meta.dy/meta.dx)]);
  return [Math.max(0,Math.floor(Math.min(...pts.map(p=>p[0]))-padding)),
    Math.max(0,Math.floor(Math.min(...pts.map(p=>p[1]))-padding)),
    Math.min(meta.w,Math.ceil(Math.max(...pts.map(p=>p[0]))+padding)),
    Math.min(meta.h,Math.ceil(Math.max(...pts.map(p=>p[1]))+padding))];
}
async function readSourceWindow(image,bounds,maxSide){
  const [x,y,right,bottom]=bounds,w=right-x,h=bottom-y;
  if(!image||w<=0||h<=0)return null;
  const factor=Math.min(1,maxSide/Math.max(w,h)),pw=Math.max(1,Math.round(w*factor)),ph=Math.max(1,Math.round(h*factor));
  const rgb=await image.readRGB({window:bounds,width:pw,height:ph,interleave:true});
  const tile=el('canvas','');tile.width=pw;tile.height=ph;
  const c=tile.getContext('2d'),pixels=c.createImageData(pw,ph);
  for(let i=0;i<pw*ph;i++){
    pixels.data[i*4]=rgb[i*3];pixels.data[i*4+1]=rgb[i*3+1];pixels.data[i*4+2]=rgb[i*3+2];pixels.data[i*4+3]=255;
  }
  c.putImageData(pixels,0,0);
  return {image:tile,x,y,w,h,native:factor===1};
}
function renderMap(target,list,{zoom=false,annotated=false,compass=false,frame,view,projection,tile}={}){
  const c=target.getContext('2d'),w=target.width,h=target.height;
  c.clearRect(0,0,w,h);
  if(!raster||!meta)return;
  const {angle,ratio,x,y}=projection||mapFrame(target,frame||(zoom?list:[]),view);
  const at=point=>orientedPixel(...pixel(point),angle).map((value,i)=>value*ratio+(i?y:x));
  paintRaster(c,raster,0,0,meta.w,meta.h,ratio,x,y,angle);
  if(tile)paintRaster(c,tile.image,tile.x,tile.y,tile.w,tile.h,ratio,x,y,angle);
  shadeOutside(c,w,h,at);
  if (annotated && recon) for (const [key, color] of [['over','#ff334477'],['gaps','#fbbf2444'],['outside','#a855f777']]) {
    for (const rings of recon[key] || []) {
      c.beginPath();
      for (const ring of rings) {
        ring.forEach((point, i) => i ? c.lineTo(...at(point)) : c.moveTo(...at(point)));
        c.closePath();
      }
      c.fillStyle = color;
      c.fill('evenodd');
    }
  }
  for (const f of list) {
    c.beginPath();
    for (const ring of featureRings(f)) {
      ring.forEach((point, i) => i ? c.lineTo(...at(point)) : c.moveTo(...at(point)));
      if (f.type === 'area') c.closePath();
    }
    if (f.type === 'point') c.arc(...at(f.points[0]), 5, 0, Math.PI * 2);
    if (f.type !== 'line') { c.fillStyle = f.color + '66'; c.fill('evenodd'); }
    c.strokeStyle = f.color;
    c.lineWidth = 3;
    c.stroke();
  }
  if (!annotated&&!compass) return;
  c.font = 'bold 15px system-ui';
  c.lineJoin = 'round';
  const labels = [];
  for (const f of annotated?list:[]) {
    const [px,py] = at(f.points[0]);
    if (px < 0 || py < 0 || px >= w || py >= h) continue;
    const label = featureId(f), lx = Math.min(px + 6, w - 58);
    let ly = Math.max(20, py);
    while (labels.some(([tx,ty]) => Math.abs(lx-tx)<54 && Math.abs(ly-ty)<18)) ly += 18;
    if (ly > h - 8) continue;
    labels.push([lx,ly]);
    c.strokeStyle = '#091320'; c.lineWidth = 4; c.fillStyle = 'white';
    c.strokeText(label,lx,ly); c.fillText(label,lx,ly);
  }
  c.fillStyle = '#091320';
  c.fillRect(12,12,48,58);
  c.fillStyle = 'white';
  c.save();c.translate(36,38);c.rotate(angle);
  c.beginPath();c.moveTo(0,-13);c.lineTo(-5,3);c.lineTo(0,0);c.lineTo(5,3);c.closePath();c.fill();
  c.restore();c.fillText('N',30,64);
  const metresPerPixel = Math.abs(meta.dx) / ratio;
  const maxLength = Math.min(140,w/4) * metresPerPixel;
  const power = 10 ** Math.floor(Math.log10(maxLength));
  const metres = ([5,2,1].find(value => value * power <= maxLength) || 1) * power;
  const length = metres / metresPerPixel;
  const scaleX=Math.max(12,w-length-42);
  c.fillStyle = '#091320'; c.fillRect(scaleX,h-59,Math.max(78,length+20),27);
  c.fillStyle = 'white'; c.fillRect(scaleX+10,h-38,length,3);
  c.fillText(Number(metres.toPrecision(4)) + ' m',scaleX+10,h-44);
}

const exportNorthUp=labelled(aside,'North-up map exports');exportNorthUp.type='checkbox';
async function renderExport(output,list,clean=false,groupFrame){
  const prior=meta;
  const boundary=operationalBoundaries();
  const frame=groupFrame||[...boundary,...((recon?.outside||[]).map(rings=>({points:rings[0]})))];
  const projection=mapFrame(output,frame,{angle:exportNorthUp.checked?0:mapAngle});
  let tile;
  try{tile=await readSourceWindow(activeMapImage,sourceBounds(output,projection),4096)}catch{}
  if(meta!==prior)return false;
  renderMap(output,list,{annotated:!clean,compass:true,projection,tile});
  return true;
}
async function exportMap(clean,group) {
  if (!meta || qa.conflict) return alert('Load imagery and resolve map alignment first.');
  const output = el('canvas', '');
  output.width = 2400;
  output.height = 1500;
  if(!await renderExport(output,clean?[]:group||features.filter(visible),clean,group))return;
  if (isTraining()) {
    const c = output.getContext('2d');
    c.fillStyle = '#805b12'; c.fillRect(0,output.height-28,output.width,28);
    c.font = 'bold 13px system-ui'; c.fillStyle = 'white';
    c.fillText(trainingMark+(verification.decision?.outcome===skippedTraining?' · '+skippedTrainingNotice:''),12,output.height-9,output.width-24);
  }
  output.toBlob(blob => { if (blob) download(group?'group-map.png':clean?'clean-map.png':'annotated-map.png',blob); });
}
$('png').onclick = () => exportMap(false);
$('clean').onclick = () => exportMap(true);
$('export').onclick = () => {
  if (!meta) return alert('Load a survey first.');
  const details = readSurveyDetails();
  const common = [$('site').value, surveyTypes[details.type], $('date').value, $('operator').value,
    ...Object.keys(surveyFields).map(k => k === 'reviewStatus' ? reviewStatus(details) : details[k]), isTraining() ? trainingMark : '',verificationOutcome()||''];
  const rows = [
    ['Feature ID', 'Feature name', 'Classification', 'Type', 'Measurement', 'Unit', 'Easting', 'Northing',
      'Group ID','Group name','Surface material','Site','Survey type','Survey date','Operator',...Object.values(surveyFields),'Training notice','Verification outcome'],
    ...features.map(f => [
      featureId(f), f.name || f.kind, f.kind, f.type, f.type === 'point' ? '' : Number(measure(f).toFixed(3)),
      f.type === 'area' ? 'm²' : 'm', ...(f.type === 'point' ? f.points[0] : ['', '']),
      f.reviewGroup, f.reviewGroupName, f.surface || 'Not specified', ...common
    ])
  ];
  download('measurements.csv', new Blob([scheduleCsv(rows)], {type:'text/csv;charset=utf-8'}));
};

async function buildSurveyReport(embeddedDocument=null) {
  if (!meta || qa.conflict) return alert('Load imagery and resolve map alignment first.');
  const popup = embeddedDocument ? null : window.open('', '_blank');
  if (!popup && !embeddedDocument) return alert('Allow popups to open the survey report.');
  reconcile();
  const details = readSurveyDetails(), d = embeddedDocument || popup.document;
  d.documentElement.lang = 'en-GB';
  d.title = 'TALOS Land Survey — ' + ($('site').value || 'Unnamed survey');
  const style = el('style', '', d.head);
  style.textContent = `
    @page { size:A4 landscape; margin:13mm; @bottom-right { content:"Page " counter(page); } }
    body { font:12px Arial,sans-serif; color:#172536; margin:18px auto; max-width:1130px; }
    header { border-bottom:3px solid #b32635; padding-bottom:8px; }
    h1 { font-size:24px; margin:4px 0; } h2 { font-size:16px; break-after:avoid; margin-top:17px; }
    table { width:100%; border-collapse:collapse; } th,td { padding:6px; border-bottom:1px solid #cad3de; text-align:left; }
    th { background:#eaf0f6; } thead { display:table-header-group; } tr,figure { break-inside:avoid; }
    figure { margin:12px 0; } figure img { display:block; max-width:100%; max-height:133mm; margin:auto; } figcaption { margin-top:6px; }
    .training { border:2px solid #ad2929; color:#942222; padding:8px; font-weight:bold; }
    .details { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px 14px; }
    .details div { overflow-wrap:anywhere; } .details dt { font-weight:bold; } .details dd { margin:0; }
    .notes { white-space:pre-wrap; }
    @media print { button { display:none; } body { margin:0; } }
  `;
  const print = d.createElement('button');
  print.type = 'button'; print.textContent = 'Print / Save PDF';
  print.style.cssText = 'padding:10px 18px;background:#13243a;color:white;border:0;border-radius:6px;cursor:pointer';
  if(!embeddedDocument){d.body.appendChild(print);
  print.addEventListener('click', () => { popup.focus(); popup.print(); });
  el('p', 'If the print dialog does not open, use Cmd+P (Mac) or Ctrl+P (Windows) in this report tab.', d.body).className='print-help';
  style.textContent += '@media print {.print-help{display:none}}';}
  if(embeddedDocument)style.textContent+='body{padding:24px 36px;box-sizing:border-box}';
  const header = el('header', '', d.body);
  el('div', 'SECURIT GROUP · AERIAL INTELLIGENCE', header);
  el('h1', 'TALOS Land Survey', header);
  el('p', $('site').value || 'Unnamed survey', header);
  if (isTraining()) el('p', trainingMark, d.body).className = 'training';
  const facts = el('dl', '', d.body);
  facts.className = 'details';
  for (const [label,value] of [
    ['Survey type', surveyTypes[details.type]], ['Survey date', $('date').value], ['Operator', $('operator').value],
    ...Object.entries(surveyFields).filter(([k]) => k !== 'limitations').map(([k,label]) => [label, k === 'reviewStatus' ? reviewStatus(details) : details[k]]),
    ['Source file', meta.file], ['Alignment / validation status', ready.textContent]
  ]) {
    const pair = el('div', '', facts);
    el('dt', label, pair);
    el('dd', value || 'Not recorded', pair);
  }
  el('h2', 'Survey Verification', d.body);
  const decision=verification.decision;
  el('p', decision ? [verificationOutcome(), decision.notes, decision.operator, decision.recordedAt].filter(Boolean).join(' · ') : 'No verification decision recorded.', d.body);
  el('p', 'Visual marker checks do not quantify absolute positional accuracy.', d.body);
  for(const row of verification.alignment){
    el('p', [row.id,row.classification,row.status,row.notes,row.operator,row.recordedAt].filter(Boolean).join(' · '),d.body);
    const m=row.dimensions;
    if(m&&[m.width,m.height,m.referenceWidth,m.referenceHeight].every(Number.isFinite)){
      el('p', `Observed ${m.width.toFixed(1)} × ${m.height.toFixed(1)} mm; reference ${m.referenceWidth.toFixed(1)} × ${m.referenceHeight.toFixed(1)} mm; differences ${(m.width-m.referenceWidth).toFixed(1)} / ${(m.height-m.referenceHeight).toFixed(1)} mm.`,d.body);
    }
  }
  for(const [label,value] of [['Ground-control RMS',qa.report?.gcpRms],['Checkpoint RMS',qa.report?.checkpointRms]]){
    if(Number.isFinite(value))el('p', 'Processing report '+label+' · '+value+' cm',d.body);
  }
  el('h2', 'Methodology and limitations', d.body);
  el('p', 'Features are interpreted or digitised against the supplied imagery. Measurements are British National Grid (EPSG:27700) grid lengths and plan areas. Observed extents do not establish legal ownership. Building footprints are plan measurements.', d.body);
  if (details.type === 'desktop') el('p', 'Desktop interpretation. Field verification and independent physical survey validation have not been established by this report.', d.body);
  if (isTraining()) el('p', 'The imagery and interpreted exercises are supplied for operator training. Reference measurements are illustrative.', d.body);
  if (details.limitations) el('p', details.limitations, d.body).className = 'notes';
  if (qa.report) {
    const {capture,gsd,checkpointRms} = qa.report;
    el('p', 'Processing report: ' + [capture,gsd !== null && gsd + ' cm reported GSD',
      checkpointRms !== null && checkpointRms + ' cm reported checkpoint RMS'].filter(Boolean).join(' · ') +
      '. Reported processing statistics are separate from independent validation.', d.body);
  }
  const figure = el('figure', '', d.body), output = el('canvas', '');
  output.width = 2000; output.height = 1150;
  if(!await renderExport(output,features.filter(visible)))return;
  const image = el('img', '', figure);
  image.src = output.toDataURL();
  image.alt = 'Annotated survey overview with feature IDs, grid north arrow and scale bar';
  el('figcaption', 'Map shows visible features and reconciliation shading. Red: overlap. Amber: gap. Purple: outside net operational land.', figure);
  el('h2', 'Operational land reconciliation', d.body);
  for (const item of reconciliation.querySelectorAll('p')) el('p', item.textContent, d.body);
  drawClassificationProgress(d.body);
  if(!embeddedDocument){
  el('h2', 'Individual measurement schedule', d.body);
  const individual = addTable(d.body, ['ID','Feature name','Classification','Group','Surface','Measurement']);
  for (const f of features) addRow(individual, [featureId(f), f.name === f.kind ? '—' : f.name || '—',
    f.kind,f.reviewGroupName || '—',f.surface || 'Not specified',measured(f)]);
  }
  el('h2', 'Grouped measurement schedule', d.body);
  const groups = measurementGroups(features);
  if (!groups.size) el('p', 'No feature groups.', d.body);
  else {
    const grouped = addTable(d.body, ['Group','Feature IDs','Summed measurements']);
    for (const members of groups.values()) addRow(grouped, [members[0].reviewGroupName || 'Unnamed group',
      members.map(featureId).join(', '), formatTotals(groupMeasurements(members, measure))]);
  }
  classTotals(d.body);
  if(embeddedDocument)el('p','Individual feature measurements are retained in the editable project and full operational report.',d.body);
  if(!embeddedDocument){d.close();academyReport=true;refreshAcademy();popup.focus();print.focus();}
}
$('report').onclick=()=>buildSurveyReport();


/* V0.7 guided interface: presentation only, shared survey state. */
const guidedStyle=el('style','',document.head);
guidedStyle.textContent=`
#guidedBar{padding:10px 24px;background:#0b1b2d;border-bottom:1px solid #2b405b}
#guidedBar[hidden],#guidedPanel[hidden]{display:none!important}
#guidedSteps{display:flex;gap:6px;flex-wrap:wrap}
#guidedSteps button{flex:1;text-align:left;min-width:120px}
#guidedSteps button[aria-current=step]{background:#519df1;color:#091320}
#guidedPanel h2{font-size:20px;margin:10px 0}
#guidedPanel p{line-height:1.5;color:#c6d7eb}
#guidedPanel button{margin:4px 0;width:100%;text-align:left}
body.guided aside > :not(#guidedPanel):not(.guided-visible){display:none!important}
body.guided #mapTools button:not(.guided-tool){display:none!important}
body.guided #schedule{display:none!important}
body.guided main{grid-template-columns:270px minmax(0,1fr)}
body.guided main.wide{grid-template-columns:minmax(0,1fr)}
body.guided #stage{min-height:65vh}
body.guided #ready{position:static!important;float:none;display:inline-block;margin:4px;max-width:100%}
body.guided #mapReadout{font-size:11px}
@media(max-width:760px){body.guided main{grid-template-columns:1fr}body.guided #stage{min-height:55vh}#guidedBar{padding:8px}}
`;
const guidedBar=el('nav','');guidedBar.id='guidedBar';document.querySelector('header').after(guidedBar);
const guidedSteps=el('div','',guidedBar);guidedSteps.id='guidedSteps';
const guidedPanel=el('section','',aside);guidedPanel.id='guidedPanel';aside.prepend(guidedPanel);
const modeSwitch=btn(document.querySelector('header'),'Advanced Mode',()=>setGuided(!guided));
let guided=true, guidedStep=0;
try{if(!academyMode)guided=localStorage.getItem('talos-interface')!=='advanced'}catch(e){}
const stepNames=['Load survey','Define boundary','Measure land','Review & Group','Generate report','Verify survey'];
const stepOrder=[0,5,1,2,3,4];
const stepButtons=[];
stepOrder.forEach((step,index)=>{stepButtons[step]=btn(guidedSteps,(index+1)+'. '+stepNames[step],()=>goGuided(step))});
const guidedTitle=el('h2','',guidedPanel),guidedHint=el('p','',guidedPanel),guidedActions=el('div','',guidedPanel),guidedStatus=el('p','',guidedPanel);
const hasBoundary=()=>features.some(f=>f.type==='area'&&boundaryKinds.has(f.kind)&&f.kind!=='Client-supplied ownership boundary');
function operationalBoundaries(){
 const areas=features.filter(f=>f.type==='area');
 const operational=areas.filter(f=>['Total operational land','Operational / occupied land'].includes(f.kind));
 return operational.length?operational:areas.filter(f=>['Total site extent','Site boundary'].includes(f.kind));
}
function fitOperational(){
 const points=operationalBoundaries().flatMap(f=>f.points);
 if(points.length)fitOriented(points.map(pixel),.8);
}
function siteAngle(){
 const boundaries=operationalBoundaries();
 let x=0,y=0,length=0;
 for(const {points} of boundaries)for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dy=a[1]-b[1];
  const edgeLength=Math.hypot(dx,dy),theta=4*Math.atan2(dy,dx);
  x+=edgeLength*Math.cos(theta);y+=edgeLength*Math.sin(theta);length+=edgeLength;
 }
 if(!length||Math.hypot(x,y)<.35*length)return 0;
 const angle=-Math.atan2(y,x)/4;
 const points=boundaries.flatMap(f=>f.points).map(pixel);
 const score=a=>{
  const [l,t,r,b]=points.reduce(([l,t,r,b],p)=>{
   const [u,v]=orientedPixel(...p,a);
   return [Math.min(l,u),Math.min(t,v),Math.max(r,u),Math.max(b,v)];
  },[Infinity,Infinity,-Infinity,-Infinity]);
  return Math.min(canvas.width/(r-l),canvas.height/(b-t));
 };
 const alternate=angle+(angle>0?-1:1)*Math.PI/2;
 return score(alternate)>score(angle)*1.15?alternate:angle;
}
const orientation=el('div','',stage);orientation.id='map-orientation';
orientation.setAttribute('role','group');orientation.setAttribute('aria-label','Map orientation controls');
const compassArrow=el('span','↑',orientation);compassArrow.setAttribute('aria-hidden','true');
const angleLabel=el('span','',orientation);
function updateOrientation(){
 const degrees=Math.round(mapAngle*180/Math.PI);
 orientation.hidden=!meta;
 compassArrow.style.transform='rotate('+mapAngle+'rad)';
 angleLabel.textContent='Grid N · '+degrees+'°';
 if(document.activeElement!==angleInput)angleInput.value=degrees;
}
function rotateViewport(angle){
 if(!meta||!Number.isFinite(angle))return;
 const center=world(canvas.width/2,canvas.height/2);
 mapAngle=Math.atan2(Math.sin(angle),Math.cos(angle));
 const [x,y]=orientedPixel(...pixel(center));
 ox=canvas.width/2-x*scale;oy=canvas.height/2-y*scale;
 draw();
}
function orientButton(icon,label,action){
 const button=btn(orientation,icon,action);button.title=label;button.setAttribute('aria-label',label);return button;
}
orientButton('↶','Rotate map left',()=>rotateViewport(mapAngle-Math.PI/12));
orientButton('↷','Rotate map right',()=>rotateViewport(mapAngle+Math.PI/12));
const angleInput=el('input','',orientation);angleInput.type='number';angleInput.min='-180';angleInput.max='180';angleInput.step='any';
angleInput.title='Manual map rotation (degrees)';angleInput.setAttribute('aria-label',angleInput.title);
angleInput.onchange=()=>{if(angleInput.value!==''&&angleInput.validity.valid)rotateViewport(angleInput.valueAsNumber*Math.PI/180)};
angleInput.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();angleInput.onchange()}};
orientButton('◇','Automatically align to site',()=>{if(hasBoundary()){rotateViewport(siteAngle());fitOperational()}});
orientButton('N','Reset to north up',()=>rotateViewport(0));
orientButton('▣','Fit operational boundary',fitOperational);
guidedStyle.textContent+=`
#map-orientation{position:absolute;z-index:3;right:10px;bottom:10px;background:#0b1b2ded;padding:4px 6px;border-radius:8px;display:flex;align-items:center;gap:3px;flex-wrap:wrap;max-width:95%}
#map-orientation[hidden]{display:none}
#map-orientation input{width:64px}
#map-orientation span:first-child{display:inline-block;font-size:22px;color:#73eaff}
#map-orientation button{min-width:33px;margin:0}
.skip-training{background:#51380d!important;border-color:#fbbf24!important;color:#ffe4a2}
`;
const drawWithOrientation=draw;
draw=function(clean=false){
 drawWithOrientation(clean);updateOrientation();
 const shade=$('boundary-shade');if(shade&&Number(shade.value)!==boundaryShade)shade.value=boundaryShade;
 if(meta&&!clean)shadeOutside(ctx,canvas.width,canvas.height,screen);
 if(!clean){drawGeometryEditor();queueLoupe()}
};
const loupeDefaults={enabled:true,magnification:8,corner:'top-right'};
let loupeSettings={...loupeDefaults},loupeCursor=null,loupeTile=null,loupeFrame=0,loupeTimer=0,loupeReading=false;
function validLoupe(value){
 return {enabled:value?.enabled!==false,
  magnification:[2,4,8,16].includes(value?.magnification)?value.magnification:8,
  corner:['top-left','top-right','bottom-left','bottom-right'].includes(value?.corner)?value.corner:'top-right'};
}
try{if(!academyMode)loupeSettings=validLoupe(JSON.parse(localStorage.getItem('talos-loupe')))}catch{}
const loupeBar=el('div','',aside);loupeBar.id='precision-controls';
const loupeToggle=btn(loupeBar,'Precision Loupe',()=>changeLoupe({...loupeSettings,enabled:!loupeSettings.enabled}));
const loupeMag=options(loupeBar,'Loupe magnification',[2,4,8,16].map(n=>[String(n),n+'×']));
const loupeCorner=options(loupeBar,'Loupe corner',[
 ['top-right','Top right'],['top-left','Top left'],['bottom-right','Bottom right'],['bottom-left','Bottom left']
]);
const loupe=el('figure','',stage);loupe.id='precision-loupe';
const loupeCanvas=el('canvas','',loupe);loupeCanvas.width=loupeCanvas.height=224;
loupeCanvas.setAttribute('aria-label','Cursor-centred survey imagery magnifier');
const loupeCaption=el('figcaption','',loupe);
loupeMag.onchange=()=>changeLoupe({...loupeSettings,magnification:Number(loupeMag.value)});
loupeCorner.onchange=()=>changeLoupe({...loupeSettings,corner:loupeCorner.value});
function changeLoupe(value,store=true){
 loupeSettings=validLoupe(value);
 loupeToggle.setAttribute('aria-pressed',String(loupeSettings.enabled));
 loupeMag.value=String(loupeSettings.magnification);loupeCorner.value=loupeSettings.corner;
 loupeMag.parentElement.hidden=loupeCorner.parentElement.hidden=!loupeSettings.enabled;
 loupe.dataset.corner=loupeSettings.corner;
 if(store&&!academyMode)try{localStorage.setItem('talos-loupe',JSON.stringify(loupeSettings))}catch{}
 queueLoupe();
}
guidedStyle.textContent+=`
#precision-controls{display:flex;flex-wrap:wrap;gap:5px;background:#0b1b2df2;border-radius:6px;padding:4px}
#precision-controls[hidden],#precision-controls label[hidden],#precision-loupe[hidden]{display:none}
#precision-controls label{margin:0;display:flex;gap:4px;align-items:center;font-size:11px}
#precision-controls button[aria-pressed=true]{background:#215283;color:white}
#precision-loupe{position:absolute;z-index:3;width:min(230px,42%);margin:0;padding:3px;pointer-events:none;border:1px solid #75eaff;border-radius:7px;background:#0b1b2d;overflow:hidden}
#precision-loupe[data-corner^=top]{top:140px}
#precision-loupe[data-corner^=bottom]{bottom:58px}
#precision-loupe[data-corner$=right]{right:10px}
#precision-loupe[data-corner$=left]{left:10px}
#precision-loupe canvas{position:static;display:block;width:100%;height:auto}
#precision-loupe figcaption{padding:4px;color:#fff;font-size:11px}
#map-orientation span:first-child{transform-origin:center}
`;
function queueLoupe(){
 if(loupeFrame)return;
 loupeFrame=requestAnimationFrame(()=>{loupeFrame=0;drawLoupe()});
}
canvas.addEventListener('pointermove',event=>{loupeCursor=[event.offsetX,event.offsetY];if(loupeSettings.enabled)queueLoupe()});
canvas.addEventListener('pointerleave',()=>{loupeCursor=null;queueLoupe()});
function loupeContains(tile,bounds){
 return tile?.meta===meta&&tile.x<=bounds[0]&&tile.y<=bounds[1]&&tile.x+tile.w>=bounds[2]&&tile.y+tile.h>=bounds[3];
}
function queueLoupeTile(bounds){
 if(loupeReading||loupeTimer||!activeMapImage)return;
 loupeTimer=setTimeout(async()=>{
  loupeTimer=0;
  if(!loupeSettings.enabled||!loupeCursor)return;
  const source=activeMapImage,survey=meta;
  loupeReading=true;
  try{
   const tile=await readSourceWindow(source,bounds,768);
   if(meta===survey&&tile)loupeTile={...tile,meta:survey};
  }catch{if(meta===survey)loupeTile={meta:survey,failed:true}}
  finally{loupeReading=false;queueLoupe()}
 },60);
}
function drawLoupe(){
 const allowed=!!meta&&(!guided||guidedStep===2);
 loupeBar.hidden=!allowed;
 loupe.hidden=!allowed||!loupeSettings.enabled||!loupeCursor;
 if(loupe.hidden)return;
 const [u,v]=loupeCursor,mag=loupeSettings.magnification,mid=loupeCanvas.width/2;
 const [vertical,horizontal]=loupeSettings.corner.split('-');
 const width=Math.min(230,stage.clientWidth*.42)+8,height=width+48;
 const cursorInReservedCorner=(horizontal==='left'?u<width+22:u>stage.clientWidth-width-22)&&
  (vertical==='top'?v>128&&v<140+height:v>stage.clientHeight-height-70);
 loupe.dataset.corner=cursorInReservedCorner?vertical+'-'+(horizontal==='left'?'right':'left'):loupeSettings.corner;
 const projection={angle:mapAngle,ratio:scale*mag,x:mid+(ox-u)*mag,y:mid+(oy-v)*mag};
 const bounds=sourceBounds(loupeCanvas,projection), padded=sourceBounds(loupeCanvas,projection,96);
 const native=loupeContains(loupeTile,bounds)?loupeTile:null;
 if(!native&&!(loupeTile?.meta===meta&&loupeTile.failed)&&padded[2]>padded[0]&&padded[3]>padded[1])queueLoupeTile(padded);
 const c=loupeCanvas.getContext('2d');
 c.clearRect(0,0,2*mid,2*mid);c.imageSmoothingEnabled=false;
 const rasterAt=(image,x,y,w,h)=>paintRaster(c,image,x,y,w,h,projection.ratio,projection.x,projection.y,projection.angle);
 rasterAt(raster,0,0,meta.w,meta.h);
 if(native)rasterAt(native.image,native.x,native.y,native.w,native.h);
 else if(detail?.meta===meta)rasterAt(detail.canvas,detail.x,detail.y,detail.w,detail.h);
 const point=p=>{const [x,y]=screen(p);return [mid+(x-u)*mag,mid+(y-v)*mag]};
 function stroke(points,color,closed=false){
  if(!points.length)return;
  c.beginPath();points.forEach((p,i)=>i?c.lineTo(...point(p)):c.moveTo(...point(p)));
  if(closed)c.closePath();c.strokeStyle=color;c.lineWidth=1.5;c.stroke();
 }
 for(const f of features)if(visible(f))for(const ring of featureRings(f))stroke(ring,f.color,f.type==='area');
 const effective=hover?.p;
 if(draft.length)stroke([...draft,effective||world(u,v)],'#fff');
 if(hover?.route)stroke(hover.route,'#22d3ee');
 const editing=editableFeature();
 if(editing&&!editing.locked)eachEditHandle(editing,(p,i,part,midpoint)=>{
  const [x,y]=point(p);c.beginPath();c.arc(x,y,midpoint?3:5,0,2*Math.PI);
  c.fillStyle=midpoint?'#82eaffb3':'#fff';c.fill();
 });
 if(gesture?.edit&&gesture.preview)stroke(editedRing(gesture.edit,gesture.edit.midpoint?'insert':'move',gesture.preview),'#75eaff',gesture.edit.f.type==='area');
 c.strokeStyle='#111';c.lineWidth=3;
 c.beginPath();c.moveTo(mid-12,mid);c.lineTo(mid+12,mid);c.moveTo(mid,mid-12);c.lineTo(mid,mid+12);c.stroke();
 c.strokeStyle='#fff';c.lineWidth=1;c.stroke();
 let snapOutside=false;
 if(effective){
  const [x,y]=point(effective);
  snapOutside=x<6||y<6||x>2*mid-6||y>2*mid-6;
  c.beginPath();c.arc(Math.max(6,Math.min(2*mid-6,x)),Math.max(6,Math.min(2*mid-6,y)),5,0,2*Math.PI);
  c.strokeStyle='#22d3ee';c.lineWidth=2;c.stroke();
 }
 const [east,north]=world(u,v);
 loupeCaption.textContent=`${mag}× · ${native?.native?'Native source':native?'Resampled source':'Preview'}${projection.ratio>1?' · Digital enlargement':''} · E ${east.toFixed(2)} N ${north.toFixed(2)}`+(effective?' · '+(hover.label||'Snap target')+(snapOutside?' (off-view)':''):'');
}
changeLoupe(loupeSettings,false);
const editPanel=el('section','',stage);
editPanel.id='geometry-editor';editPanel.setAttribute('aria-label','Geometry editing');
const editTitle=el('strong','',editPanel);
const boundaryChoice=el('select','',editPanel);
boundaryChoice.setAttribute('aria-label','Operational boundary component');
const editHelp=el('span','Drag a solid vertex to move it or a diamond to insert one.',editPanel);
const deleteVertex=btn(editPanel,'Delete selected vertex',()=>applyVertexEdit(pickedVertex,'delete'));
const unlockBoundary=btn(editPanel,'Unlock boundary',()=>{
 if(!boundaryEdit?.feature.locked)return;
 recordGeometryStep();boundaryEdit.feature.locked=false;draw();
});
const undoBoundary=btn(editPanel,'Undo boundary step',()=>restoreBoundaryStep('undo','redo'));
const redoBoundary=btn(editPanel,'Redo boundary step',()=>restoreBoundaryStep('redo','undo'));
const confirmBoundary=btn(editPanel,'Confirm boundary changes',()=>finishBoundaryEdit(true));
const cancelBoundary=btn(editPanel,'Cancel boundary changes',()=>finishBoundaryEdit(false));
guidedStyle.textContent+=`
#geometry-editor{position:absolute;z-index:4;left:10px;bottom:90px;max-width:min(92%,660px);padding:8px 10px;border:1px solid #3b536f;border-radius:8px;background:#0b1b2df2;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#geometry-editor[hidden],#geometry-editor [hidden]{display:none}
#geometry-editor span{font-size:12px;color:#a8c2df}
#geometry-editor button{margin:0}
#geometry-editor button:disabled{opacity:.55}
#geometry-editor button:nth-last-child(2){background:#215283;color:#fff}
`;
function enterBoundaryEdit(){
 if(qa.conflict||boundaryEdit)return;
 if(draft.length){showHint('Finish or cancel the drawing before editing the boundary.');return}
 const components=operationalBoundaries().filter(visible);
 if(!components.length){showHint('Show or draw an operational boundary before editing.');return}
 const f=components.includes(features[selected])?features[selected]:components[0];
 const previous=$('mode').value;
 mode('edit');
 selected=features.indexOf(f);
 const isolated=[document.querySelector('header'),guidedBar,aside,tools,orientation,$('schedule')].filter(Boolean);
 boundaryEdit={feature:f,previous,initial:snapshot(),undo:[],redo:[],isolated:isolated.map(node=>[node,node.inert])};
 for(const node of isolated)node.inert=true;
 boundaryChoice.replaceChildren(...components.map(part=>new Option((part.name||part.kind)+' · '+featureId(part),String(features.indexOf(part)))));
 boundaryChoice.value=String(selected);
 props();draw();
 confirmBoundary.focus();
}
boundaryChoice.onchange=()=>{
 if(!boundaryEdit||boundaryEdit.undo.length||boundaryEdit.redo.length)return;
 selected=Number(boundaryChoice.value);boundaryEdit.feature=features[selected];
 pickedVertex=null;hoveredHandle=null;draw();
};
function restoreBoundaryStep(source,destination){
 const transaction=boundaryEdit;
 if(!transaction?.[source].length||gesture)return;
 transaction[destination].push(snapshot());
 const state=JSON.parse(transaction[source].pop());
 Object.assign(transaction.feature,state.features[selected]);
 pickedVertex=null;hoveredHandle=null;draw();
}
function finishBoundaryEdit(confirmed){
 if(!boundaryEdit||gesture)return;
 const {feature,initial,previous,undo,isolated}=boundaryEdit;
 if(confirmed&&undo.length){
  undoStack.push(...undo);undoStack=undoStack.slice(-100);redoStack=[];
 }else if(!confirmed)Object.assign(feature,JSON.parse(initial).features[features.indexOf(feature)]);
 boundaryEdit=null;
 for(const [node,inert] of isolated)node.inert=inert;
 mode(previous);
 schedule();draw();
}
const wheelBeforeEditing=canvas.onwheel;
canvas.onwheel=event=>{if(boundaryEdit)event.preventDefault();else wheelBeforeEditing(event)};
function drawGeometryEditor(){
 const f=editableFeature();
 editPanel.hidden=!f&&!boundaryEdit;
 if(editPanel.hidden)return;
 editTitle.textContent=boundaryEdit?'Edit operational boundary':'Edit selected geometry';
 editHelp.textContent=f?.locked?'This feature is locked. Unlock it to edit.':'Drag a solid vertex to move it or a diamond to insert one.';
 boundaryChoice.hidden=!boundaryEdit||boundaryChoice.options.length<2;
 boundaryChoice.disabled=!!(boundaryEdit?.undo.length||boundaryEdit?.redo.length);
 for(const button of [undoBoundary,redoBoundary,confirmBoundary,cancelBoundary])button.hidden=!boundaryEdit;
 undoBoundary.disabled=!boundaryEdit?.undo.length;redoBoundary.disabled=!boundaryEdit?.redo.length;
 unlockBoundary.hidden=!boundaryEdit||!f?.locked;
 deleteVertex.disabled=!f||f.locked||f.type==='point'||pickedVertex?.f!==f||!!gesture;
 if(!f)return;
 ctx.save();ctx.setLineDash([6,4]);
 const preview=gesture?.edit?.f===f&&gesture.preview;
 const rings=featureRings(f);
 rings.forEach((ring,part)=>{
  const points=preview&&gesture.edit.part===part?editedRing(gesture.edit,gesture.edit.midpoint?'insert':'move',gesture.preview):ring;
  ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...screen(p)):ctx.moveTo(...screen(p)));
  if(f.type==='area')ctx.closePath();
  ctx.strokeStyle='#75eaff';ctx.lineWidth=2;ctx.stroke();
 });
 ctx.setLineDash([]);
 if(!f.locked)eachEditHandle(f,(point,i,part,midpoint)=>{
  const [x,y]=screen(point);
  if(x<-16||y<-16||x>canvas.width+16||y>canvas.height+16)return;
  const handle={f,i,part,midpoint};
  const highlighted=sameEditHandle(handle,hoveredHandle)||sameEditHandle(handle,pickedVertex);
  ctx.beginPath();
  if(midpoint){
   const radius=highlighted?6:4;
   ctx.moveTo(x,y-radius);ctx.lineTo(x+radius,y);ctx.lineTo(x,y+radius);ctx.lineTo(x-radius,y);ctx.closePath();
  }else ctx.arc(x,y,highlighted?7:5,0,Math.PI*2);
  ctx.fillStyle=highlighted?'#fbbf24':midpoint?'#82eaffb3':'#fff';
  ctx.strokeStyle='#0b1b2d';ctx.lineWidth=1.5;ctx.fill();ctx.stroke();
 });
 ctx.restore();
}
btn(advanced,'Edit Operational Boundary',enterBoundaryEdit);
function trainingSkip(parent,operator,dialog){
 if(!qa.hostedDemo||qa.conflict||verification.decision?.outcome===skippedTraining)return;
 const button=btn(parent,'Skip Validation — Training Only',()=>{
  if(!qa.hostedDemo||qa.conflict)return;
  remember();
  const name=operator?.value.trim()||verification.operator||$('operator').value.trim();
  verification.decision={outcome:skippedTraining,operator:name,recordedAt:new Date().toISOString()};
  if(dialog)dialog.close();
  readiness();goGuided(1);
 });
 button.className='skip-training';
 const icon=el('span','⚠ ',button);icon.setAttribute('aria-hidden','true');button.prepend(icon);
}
const verificationNav=btn(document.querySelector('header'),'Survey Verification',()=>openVerification());
verificationNav.id='advancedVerification';
guidedStyle.textContent+=`
body.guided #advancedVerification{display:none}
#verification-wizard progress{display:block;width:100%;accent-color:#56ffae}
#verification-wizard [aria-pressed="true"]{background:#2367a4;border-color:#73eaff}
#verification-wizard label:has(input[type=checkbox]){display:inline-flex;align-items:center;gap:8px}
#verification-wizard button[data-next]{background:#2367a4;border-color:#73eaff;font-weight:700}
#verification-wizard .alignment-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#verification-wizard .alignment-card{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:8px;min-height:58px;margin:0;padding:8px;border:1px solid var(--assessment);border-radius:8px;background:color-mix(in srgb,var(--assessment) 10%,#091320);color:#fff;box-shadow:0 0 8px color-mix(in srgb,var(--assessment) 25%,transparent);font-size:clamp(13px,2.1vw,18px);font-weight:700}
#verification-wizard .alignment-card:hover,#verification-wizard .alignment-card[aria-pressed="true"]{background:color-mix(in srgb,var(--assessment) 28%,#091320);box-shadow:0 0 13px color-mix(in srgb,var(--assessment) 60%,transparent)}
#verification-wizard .alignment-card[aria-pressed="true"]{outline:2px solid var(--assessment);outline-offset:2px}
#verification-wizard .alignment-card svg,#verification-wizard .selection-tick{color:var(--assessment)}
#verification-wizard .selection-tick{visibility:hidden}
#verification-wizard [aria-pressed="true"] .selection-tick{visibility:visible}
#verification-wizard .verification-steps{display:flex;flex-wrap:wrap;gap:8px 30px;padding-left:24px;font-size:14px}
#verification-wizard .verification-tools,#verification-wizard .verification-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
#verification-wizard .verification-actions{justify-content:space-between;border-top:1px solid #29415d;padding-top:8px}
#verification-wizard .verification-tools input[type=checkbox],#verification-wizard .verification-actions input[type=checkbox]{width:auto;margin:0;flex:none}
#verification-wizard button[data-next]{padding:12px 20px}
`;
function openVerification(){
 return openVerificationWizard();
}
function openVerificationWizard(){
 if(!meta||draft.length||document.querySelector('#verification-wizard'))return;
 if(qa.conflict)return alert('Resolve the imagery registration conflict before checking survey markers.');
 const markers=[...gcps].sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}));
 const d=el('dialog','',document.body);d.id='verification-wizard';
 d.style.cssText='width:min(960px,95vw);max-height:92vh;overflow:auto';
 el('h2','Verify survey',d);
 const summary=el('details','',d);el('summary','Survey import summary',summary);
 importOverview(summary);
 const operator=labelled(d,'Operator');operator.value=verification.operator||$('operator').value;
 trainingSkip(d,operator,d);
 const body=el('section','',d),feedback=el('p','',d);feedback.setAttribute('role','status');
 let index=markers.findIndex(g=>!observation(g));
 if(index<0)index=markers.length;
 let generation=0,dirty=false;
 function observation(g){return verification.alignment.find(row=>row.id===g.id)}
 function edit(){dirty=true}
 operator.required=true;operator.classList.add('verification-required');operator.oninput=()=>{edit();operator.classList.toggle('missing-required',!operator.value.trim())};operator.classList.toggle('missing-required',!operator.value.trim());
 function requireField(input){input.classList.add('missing-required');input.classList.remove('required-flash');void input.offsetWidth;input.classList.add('required-flash');input.focus();}
 function close(){if(!dirty||confirm('Discard the unconfirmed changes to this step?'))d.close()}
 btn(d,'Close wizard',close);
 d.addEventListener('cancel',event=>{event.preventDefault();close()});
 d.addEventListener('close',()=>d.remove(),{once:true});
 function render(){
  const token=++generation;
  body.replaceChildren();feedback.textContent='';
  const done=markers.filter(observation).length;
  if(index===markers.length){
   el('h3',markers.length?`Verification summary · ${done} of ${markers.length} recorded`:'No survey markers were imported',body);
   if(!markers.length)el('p','Record why verification was unavailable, then continue to the boundary.',body);
   markers.forEach((g,i)=>{
    const row=observation(g);
    btn(body,`${g.id} · ${row?.status||'Pending'}`,()=>{if(!dirty||confirm('Discard unconfirmed changes?')){dirty=false;index=i;render()}});
   });
   if(markers.length>1)el('p','An independent baseline check is not included in this beta. Use your established baseline QA process.',body);
   const decision=options(body,'Verification decision',[
    ['', 'Choose a decision'],['Completed with limitations','Completed with limitations'],
    ['Further investigation required','Further investigation required'],['Verification unavailable','Verification unavailable']
   ]);
   const reason=labelled(body,'Decision explanation');
   decision.value=verification.decision?.outcome||(!markers.length?'Verification unavailable':'');
   reason.value=verification.decision?.notes||'';
   for(const field of [decision,reason])field.oninput=()=>{edit();if(field.value.trim())field.classList.remove('missing-required','required-flash')};
   btn(body,'Confirm decision & continue',()=>{
    if(!decision.value||!reason.value.trim()||!operator.value.trim()){
     feedback.textContent='Enter your name, decision and explanation.';requireField(!operator.value.trim()?operator:!decision.value?decision:reason);return;
    }
    if(!markers.length&&decision.value!=='Verification unavailable'){
     feedback.textContent='Record verification as unavailable when there are no markers.';return;
    }
    if(verification.alignment.some(row=>row.status==='Discrepancy observed')&&decision.value!=='Further investigation required'){
     feedback.textContent='Record Further investigation required for an unresolved discrepancy.';return;
    }
    if(done<markers.length&&decision.value==='Completed with limitations'){
     feedback.textContent='Review or explicitly skip each marker first.';return;
    }
    remember();
    verification.operator=operator.value.trim();
    verification.decision={outcome:decision.value,notes:reason.value.trim(),operator:verification.operator,recordedAt:new Date().toISOString()};
    dirty=false;d.close();if(guided)goGuided(1);
   });
   return;
  }
  const g=markers[index],prior=observation(g);
  el('h3',`Marker ${index+1} of ${markers.length} · ${g.id} · ${g.status||'Unclassified'}`,body);
  const progress=el('progress','',body);progress.max=markers.length;progress.value=done;
  progress.setAttribute('aria-label','Confirmed or skipped markers');
  if(prior)el('p','Previously recorded: '+prior.status,body);
  const controls=el('div','',body);
  controls.className='alignment-cards';
  const choices=[['Aligned','Visually aligned'],['Discrepancy','Discrepancy observed'],['Not Visible','Target not identifiable']];
  let status=prior?.status||'';
  const iconPaths=['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7 12l3 3 7-7','M12 3 2 21h20L12 3Zm0 6v5m0 3v1','M3 3l18 18M2 12s3-6 10-6c5 0 8 3 10 6a16 16 0 0 1-3 3M15 17c-5 2-10-1-13-5'];
  const statusButtons=choices.map(([label,value],i)=>{
   const button=btn(controls,'',()=>{status=value;edit();updateStatus();paint()});
   button.className='alignment-card';
   button.style.setProperty('--assessment',['#58e49c','#ffc766','#ff838c'][i]);
   const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
   for(const [key,val] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24','aria-hidden':'true',fill:'none',stroke:'currentColor','stroke-width':'2'}))icon.setAttribute(key,val);
   const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d',iconPaths[i]);icon.append(path);
   button.append(icon);el('span',label,button);
   const tick=el('span','✓',button);tick.className='selection-tick';tick.setAttribute('aria-hidden','true');
   return button;
  });
  const observationInput=labelled(body,'Observation (optional)');observationInput.oninput=edit;
  const steps=el('ol','',body);steps.className='verification-steps';
  for(const instruction of ['Confirm visual alignment.','Rotate the outline to match the marker.','Resize the outline to match its edges.','Confirm and continue.'])el('li',instruction,steps);
  const view=el('canvas','',body);view.width=840;view.height=360;
  view.style.cssText='position:static;width:100%;height:auto;background:#091320;touch-action:none';
  view.setAttribute('aria-label','Interactive survey marker overlay');
  const tools=el('div','',body),live=el('p','',body);
  tools.className='verification-tools';
  const settings=el('details','',body);settings.open=false;el('summary','Reference dimensions and notes',settings);
  const notes=labelled(settings,'Marker notes');notes.value=prior?.notes||'';notes.oninput=edit;
  observationInput.value=notes.value;
  observationInput.oninput=()=>{notes.value=observationInput.value;edit()};
  notes.oninput=()=>{observationInput.value=notes.value;edit()};
  const survey=verification.reference||{width:609.6,height:609.6};
  function number(parent,label,value){const input=labelled(parent,label);input.type='number';input.min='1';input.max='100000';input.step='any';input.value=value;return input}
  const sw=number(settings,'Survey reference width (mm)',survey.width),sh=number(settings,'Survey reference height (mm)',survey.height);
  const rw=number(settings,'Marker reference width (mm)',prior?.dimensions?.referenceWidth||survey.width),rh=number(settings,'Marker reference height (mm)',prior?.dimensions?.referenceHeight||survey.height);
  sw.oninput=()=>{rw.value=sw.value;edit();paint()};sh.oninput=()=>{rh.value=sh.value;edit();paint()};
  rw.oninput=rh.oninput=()=>{edit();paint()};
  const lock=labelled(tools,'Lock square');lock.type='checkbox';
  const [mx,my]=pixel(g.p),dx=Math.abs(meta.dx),dy=Math.abs(meta.dy);
  let shape={x:0,y:0,w:.6096,h:.6096,a:0,...prior?.dimensions?.overlay};
  if(!prior?.dimensions){shape.w=Number(rw.value)/1000;shape.h=Number(rh.value)/1000}
  lock.checked=Math.abs(shape.w-shape.h)<1e-9;
  lock.onchange=()=>{if(lock.checked)shape.h=shape.w;edit();paint()};
  let zoom=230,pan=[0,0],crop,loading=true,drag;
  const c=view.getContext('2d');
  const center=()=>[420+pan[0],180+pan[1]];
  function paint(){
   const [x,y]=center();
   c.clearRect(0,0,840,360);
   if(crop){c.imageSmoothingEnabled=false;c.drawImage(crop.image,x+(crop.left-mx)*dx*zoom,y+(crop.top-my)*dy*zoom,crop.image.width*dx*zoom,crop.image.height*dy*zoom)}
   c.strokeStyle='#73eaff';c.beginPath();c.moveTo(x-12,y);c.lineTo(x+12,y);c.moveTo(x,y-12);c.lineTo(x,y+12);c.stroke();
   if(crop&&status!=='Target not identifiable'){
    c.save();c.translate(x+shape.x*zoom,y+shape.y*zoom);c.rotate(shape.a);
    const w=shape.w*zoom/2,h=shape.h*zoom/2;
    c.strokeStyle='#fff';c.lineWidth=2;c.strokeRect(-w,-h,2*w,2*h);
    c.beginPath();c.moveTo(0,-h);c.lineTo(0,-h-26);c.stroke();
    c.fillStyle='#ff9c41';c.beginPath();c.arc(0,-h-26,14,0,Math.PI*2);c.fill();
    c.strokeStyle='#1a2330';c.beginPath();c.arc(0,-h-26,7,-.65,4.6);c.stroke();
    c.beginPath();c.moveTo(-6,-h-35);c.lineTo(-1,-h-33);c.lineTo(-4,-h-29);c.stroke();
    c.fillStyle='#56ffae';for(const [u,v] of handles(w,h))c.fillRect(u-5,v-5,10,10);
    c.restore();
   }
   const mm=(value)=>value.toFixed(1);
   live.textContent=status==='Target not identifiable'?'Dimensional verification unavailable for this marker.':loading?'Loading native pixels…':!crop?'Preview unavailable. Skip with a reason.':
    `${mm(shape.w*1000)} × ${mm(shape.h*1000)} mm · Δ ${mm(shape.w*1000-Number(rw.value))} / ${mm(shape.h*1000-Number(rh.value))} mm · GSD ${mm(dx*1000)} × ${mm(dy*1000)} mm/px`;
  }
  function magnify(f){zoom=Math.min(1600,Math.max(35,zoom*f));paint()}
  btn(tools,'Zoom in',()=>magnify(1.3));btn(tools,'Zoom out',()=>magnify(1/1.3));
  btn(tools,'Reset overlay',()=>{shape={x:0,y:0,w:Number(rw.value)/1000||.6096,h:Number(rh.value)/1000||.6096,a:0};if(lock.checked)shape.h=shape.w;edit();paint()});
  for(const degrees of [-1,1])btn(settings,`Rotate ${degrees>0?'+':''}${degrees}°`,()=>{if(status==='Target not identifiable')return;shape.a+=degrees*Math.PI/180;edit();paint()});
  el('p','Shift-drag to pan. Measurements use native imagery without snapping.',settings);
  function handles(w,h){return [[w,h,1,1],[-w,h,-1,1],[w,-h,1,-1],[-w,-h,-1,-1],...(lock.checked?[]:[[w,0,1,0],[-w,0,-1,0],[0,h,0,1],[0,-h,0,-1]])]}
  const coords=e=>{const r=view.getBoundingClientRect();return [(e.clientX-r.left)*840/r.width,(e.clientY-r.top)*360/r.height]};
  view.onpointerdown=e=>{
   if(!crop||e.button!==0)return;
   const [x,y]=coords(e),[cx,cy]=center(),s={...shape};
   const u=x-cx-s.x*zoom,v=y-cy-s.y*zoom,cs=Math.cos(s.a),sn=Math.sin(s.a);
   const a=u*cs+v*sn,b=-u*sn+v*cs,w=s.w*zoom/2,h=s.h*zoom/2;
   const near=(p,q)=>Math.hypot(a-p,b-q)<15;
   const handle=handles(w,h).find(([p,q])=>near(p,q));
   const mode=e.shiftKey||status==='Target not identifiable'?'pan':near(0,-h-26)?'rotate':handle?'resize':Math.abs(a)<=w&&Math.abs(b)<=h?'move':'pan';
   drag={x,y,cx,cy,s,mode,handle,pan:[...pan],angle:Math.atan2(v,u)};
   view.setPointerCapture(e.pointerId);
  };
  view.onpointermove=e=>{
   if(!drag)return;
   const [x,y]=coords(e),{s,mode}=drag,u=x-drag.x,v=y-drag.y;
   if(mode==='pan'){pan=[drag.pan[0]+u,drag.pan[1]+v];paint();return}
   if(mode==='move'){shape.x=s.x+u/zoom;shape.y=s.y+v/zoom}
   else if(mode==='rotate')shape.a=s.a+Math.atan2(y-drag.cy-s.y*zoom,x-drag.cx-s.x*zoom)-drag.angle;
   else{
    const [, ,sx,sy]=drag.handle;
    const dw=2*sx*(u*Math.cos(s.a)+v*Math.sin(s.a))/zoom,dh=2*sy*(-u*Math.sin(s.a)+v*Math.cos(s.a))/zoom;
    if(lock.checked)shape.w=shape.h=Math.max(.001,s.w+(dw+dh)/2);
    else{shape.w=Math.max(.001,s.w+dw);shape.h=Math.max(.001,s.h+dh)}
   }
   view.dataset.adjusted='true';edit();paint();
  };
  view.onpointerup=view.onpointercancel=()=>{drag=null};
  const actions=el('div','',body);actions.className='verification-actions';
  const measure=labelled(actions,'I checked the overlay against the visible marker');measure.type='checkbox';measure.checked=!!prior?.dimensions;measure.onchange=edit;
  function updateStatus(){
   statusButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(choices[i][1]===status)));
   observationInput.parentElement.hidden=status!=='Discrepancy observed';
   measure.disabled=lock.disabled=status==='Target not identifiable';
   if(measure.disabled)measure.checked=false;
  }
  updateStatus();
  btn(actions,'Confirm & Next',()=>advance(false)).dataset.next='';
  function advance(skip){
   if(!operator.value.trim()||(!skip&&!status)|| (skip&&!notes.value.trim())){
    if(!operator.value.trim())requireField(operator);else if(skip&&!notes.value.trim()){settings.open=true;requireField(notes)}feedback.textContent=skip?'Enter your name and a skip reason.':'Enter your name and choose an alignment observation.';return;
   }
   if(!skip&&!crop&&status!=='Target not identifiable'){feedback.textContent='Wait for the preview or skip with a reason.';return}
   const dimensions=!skip&&crop&&measure.checked&&status!=='Target not identifiable';
   if(![rw,rh,sw,sh].every(input=>input.value&&input.validity.valid)){feedback.textContent='Enter valid positive reference dimensions.';settings.open=true;return}
   remember();
   verification.operator=operator.value.trim();
   verification.reference={width:Number(sw.value),height:Number(sh.value)};
   const row={id:g.id,classification:g.status||'Unclassified',status:skip?'Verification unavailable':status,notes:notes.value.trim(),operator:verification.operator,recordedAt:new Date().toISOString()};
   if(dimensions)row.dimensions={width:shape.w*1000,height:shape.h*1000,referenceWidth:Number(rw.value),referenceHeight:Number(rh.value),overlay:{...shape},gsd:[dx,dy]};
   verification.alignment=verification.alignment.filter(old=>old.id!==g.id);
   verification.alignment.push(row);verification.decision=null;
   dirty=false;index++;refreshGuided();render();
  }
  btn(body,'Previous',()=>{if(!dirty||confirm('Discard unconfirmed changes?')){dirty=false;index--;render()}}).disabled=index===0;
  btn(body,'View summary',()=>{if(!dirty||confirm('Discard unconfirmed changes?')){dirty=false;index=markers.length;render()}});
  btn(body,'Skip with Reason',()=>advance(true));
  paint();
  const left=Math.max(0,Math.floor(mx)-128),top=Math.max(0,Math.floor(my)-128);
  const right=Math.min(meta.w,Math.floor(mx)+128),bottom=Math.min(meta.h,Math.floor(my)+128);
  (async()=>{
   try{
    if(right<=left||bottom<=top)return;
    const rgb=await activeMapImage.readRGB({window:[left,top,right,bottom],interleave:true});
    const image=el('canvas','');image.width=right-left;image.height=bottom-top;
    const context=image.getContext('2d'),data=context.createImageData(image.width,image.height);
    for(let i=0;i<data.data.length/4;i++){data.data[i*4]=rgb[i*3];data.data[i*4+1]=rgb[i*3+1];data.data[i*4+2]=rgb[i*3+2];data.data[i*4+3]=255}
    context.putImageData(data,0,0);crop={image,left,top};
   }catch{}finally{loading=false;if(d.open&&token===generation)paint()}
  })();
 }
 d.showModal();render();
}
function goGuided(i){
 if(i>0&&!meta){open.click();return}
 if(draft.length){alert('Finish or cancel your current drawing first.');return}
 if(i!==0&&i!==5&&!verification.decision){goGuided(5);return}
 if(i===2&&!hasBoundary()){goGuided(1);return}
 if(i===3){if(review.hidden)toggleReview(true);if(review.hidden)return}
 else if(!review.hidden)toggleReview(false);
 const from=guidedStep;
 guidedStep=i;
 if(i===1&&!qa.conflict&&!hasBoundary()){classSelect.value='Total operational land';classSelect.dispatchEvent(new Event('change'));mode('area')}
 if(i===2&&!qa.conflict){if(boundaryKinds.has(classSelect.value)){classSelect.value='Grassland and landscaping';classSelect.dispatchEvent(new Event('change'))}mode(classGroups['Linear features'].includes(classSelect.value)?'line':'area')}
 if(i===2&&from!==2&&!viewportPrepared){
  viewportPrepared=true;
  resize();mapAngle=siteAngle();fitOperational();
 }
 refreshGuided();
 if(i===5)openVerificationWizard();
}
function setGuided(on){
 guided=on;document.body.classList.toggle('guided',on);guidedBar.hidden=!on;guidedPanel.hidden=!on;
 modeSwitch.textContent=on?'Advanced Mode':'Standard Mode';
 if(on&&!snapping){snapping=true;snapButton.textContent='Snap: on';draw()}
 if(on){guidedStep=!review.hidden?3:meta?(verification.decision?(hasBoundary()?2:1):5):0;document.querySelector('main').classList.remove('wide');sidebarToggle.textContent='Hide sidebar';sidebarToggle.setAttribute('aria-expanded','true')}
 if(!academyMode)try{localStorage.setItem('talos-interface',on?'standard':'advanced')}catch(e){}
 refreshGuided();requestAnimationFrame(resize);
}
function refreshGuided(){
 if(!guided)return;
 for(const node of aside.children)node.classList.remove('guided-visible');
 const reveal=node=>{while(node&&node.parentElement!==aside)node=node.parentElement;if(node)node.classList.add('guided-visible')};
 if(guidedStep===0){for(const id of ['site','operator','date','tiff','project'])reveal($(id));reveal(surveyDetails)}
 if(guidedStep===2){reveal(loupeBar);reveal(picker);if(classSelect.value==='Custom')reveal($('custom'));if(selected>=0)reveal(properties)}
 if(guidedStep===4){reveal(surveyDetails);reveal(exportNorthUp);for(const id of ['site','operator','date'])reveal($(id))}
 guidedTitle.textContent=stepNames[guidedStep];
 guidedHint.textContent=['Open a survey folder or practise with the demo dataset.','Draw around the operational land. Click the starting corner to close the boundary.','Choose a classification, then click around each area. Snap is enabled automatically.','Select measurements to inspect, classify or group them.','Check the site details and review status before exporting.'][guidedStep];
 guidedActions.replaceChildren();
 const action=(label,fn)=>btn(guidedActions,label,fn);
 if(guidedStep===0){action('Open survey / demo',()=>open.click());if(meta){action('Load saved project',()=>$('project').click()).disabled=!fingerprint||busy;action('Continue to verification',()=>goGuided(5))}}
 if(guidedStep===5){
  guidedHint.textContent='Inspect the survey markers and record a decision before defining the boundary.';
  action('Load saved project',()=>$('project').click()).disabled=!fingerprint||busy;
  action('Open Survey Verification',openVerification);
  trainingSkip(guidedActions);
  if(verification.decision)action('Continue to boundary',()=>goGuided(1));
 }
 if(guidedStep===1){if(!hasBoundary())action('Draw operational boundary',()=>{if(draft.length)return alert('Finish or cancel your drawing first.');classSelect.value='Total operational land';classSelect.dispatchEvent(new Event('change'));mode('area')});action('Continue to measurements',()=>goGuided(2)).disabled=!hasBoundary()}
 if(guidedStep===2){action('Edit Operational Boundary',enterBoundaryEdit);action('Fill gaps',()=>{if(draft.length)return alert('Finish or cancel your current drawing first.');gapWorkspace()});action('Review measurements',()=>goGuided(3))}
 if(guidedStep===4){action('Generate PDF report',()=>$('report').click());action('Export CSV',()=>$('export').click());action('Export annotated map',()=>$('png').click());action('Back to review',()=>goGuided(3))}
 if(guidedStep===1||guidedStep===2)action('Cancel drawing',()=>$('cancel').click());
 if(meta)action('Save project',()=>$('save').click());
 guidedStatus.textContent=!meta?'No imagery loaded.':qa.conflict?'Alignment conflict — resolve in Advanced Mode.':features.length+' measured features. '+[...reconciliation.querySelectorAll('p')].map(p=>p.textContent).join(' · ');
 for(let i=0;i<stepButtons.length;i++){stepButtons[i].disabled=i>0&&!meta; if(i===guidedStep)stepButtons[i].setAttribute('aria-current','step');else stepButtons[i].removeAttribute('aria-current')}
 for(const b of tools.querySelectorAll('button')){
  const label=b.textContent.trim();
  b.classList.toggle('guided-tool',['Move map','Undo','Redo','Fit map'].includes(label)||
   ([1,2].includes(guidedStep)&&['Select / edit','Finish drawing','Draw area'].includes(label))||
   (guidedStep===2&&['Measure line','Trace boundary'].includes(label)));
 }
}
const guidedSchedule=schedule;schedule=function(){
 guidedSchedule();
 if(!review.hidden)drawClassificationProgress(classificationProgress,true);
 refreshGuided();
};
const guidedProps=props;props=function(){guidedProps();refreshGuided()};
const overviewDetails=el('details','',advanced);el('summary','Survey import summary',overviewDetails);
const overviewContent=el('div','',overviewDetails);
const guidedReadiness=readiness;readiness=function(){
 guidedReadiness();
 if(verification.decision?.outcome===skippedTraining)ready.textContent+=' · '+skippedTrainingNotice;
 overviewContent.replaceChildren();
 if(meta)importOverview(overviewContent);
 if(guided&&meta&&guidedStep===0)guidedStep=5;
 refreshGuided();
};
reviewNav.addEventListener('click',()=>{if(guided){guidedStep=review.hidden?(!verification.decision?5:hasBoundary()?2:1):3;refreshGuided()}});
const guidedReport=btn(reviewTools,'Generate report',()=>goGuided(4));guidedReport.className='guided-review-report';
guidedStyle.textContent+='body:not(.guided) .guided-review-report{display:none}';
guidedStyle.textContent+=`
#classification-progress progress{width:100%;height:18px;appearance:none;border:none;border-radius:6px;overflow:hidden;background:#f59e0b;accent-color:#22c55e}
#classification-progress progress::-webkit-progress-bar{background:#f59e0b}
#classification-progress progress::-webkit-progress-value{background:#22c55e}
#classification-progress progress::-moz-progress-bar{background:#22c55e}
#classification-progress dl{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 20px}
#classification-progress dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
`;

/* V0.7.1 visual guided workspace; no changes to survey calculations. */
const visualIcons={
 folder:'M3 7h7l2 2h9v11H3z M3 7V4h7l2 3',
 boundary:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
 area:'M4 5h15l2 12-12 4-6-8z',
 review:'M5 4h14v17H5z M8 9l2 2 5-5 M8 15h8',
 report:'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h8',
 move:'M12 2v20 M2 12h20 M9 5l3-3 3 3 M9 19l3 3 3-3 M5 9l-3 3 3 3 M19 9l3 3-3 3',
 line:'M4 20L20 4 M4 16v4h4 M16 4h4v4',
 select:'M5 3l14 11-7 1-3 6z',
 undo:'M9 5L3 11l6 6 M3 11h12a5 5 0 0 1 5 5',
 redo:'M15 5l6 6-6 6 M21 11H9a5 5 0 0 0-5 5',
 check:'M4 12l5 5L20 6',
 fit:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5 M9 9h6v6H9z',
 trace:'M3 18L9 6l6 8 6-10 M3 18h18',
 save:'M4 3h14l3 3v15H3V3z M7 3v7h10V3 M7 21v-7h10v7',
 group:'M3 4h8v8H3z M13 12h8v8h-8z M13 4h8v6 M3 14v6h8',
 ungroup:'M3 3h7v7H3z M14 14h7v7h-7z M14 3h7v7 M3 14v7h7',
 close:'M5 5l14 14 M19 5L5 19',
 filter:'M3 4h18l-7 8v7l-4 2v-9z',
 zoom:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6 M7 10h6 M10 7v6',
 arrow:'M4 12h16 M14 6l6 6-6 6'
};
function visualIcon(key){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('guided-icon');p.setAttribute('d',visualIcons[key]||visualIcons.arrow);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.8');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg}
function decorateVisual(button,key){if(!button.querySelector('.guided-icon'))button.prepend(visualIcon(key));button.classList.add('visual-action')}
const visualKeys={'Move map':'move','Draw area':'area','Measure line':'line','Select / edit':'select','Undo':'undo','Redo':'redo','Finish drawing':'check','Fit map':'fit','Trace boundary':'trace','Open survey / demo':'folder','Draw operational boundary':'boundary','Continue to boundary':'arrow','Continue to measurements':'arrow','Fill remaining land':'area','Fill gaps':'area','Review measurements':'review','Generate PDF report':'report','Generate report':'report','Export CSV':'report','Export annotated map':'report','Back to review':'review','Cancel drawing':'close','Save project':'save','Group selected':'group','Ungroup selected':'ungroup','Select all':'check','Clear selection':'close','Select filtered rows':'filter','Select filtered classification':'filter','Zoom to selected geometry':'zoom','Fit preview':'fit'};
guidedStyle.textContent+=`
body.guided #guidedSteps button{display:flex;align-items:center;justify-content:center;gap:9px;min-height:52px;border-radius:9px;font-weight:600;background:#13243a;color:#b7c9df}
body.guided #guidedSteps button[aria-current=step]{background:#245e99;color:white;border-color:#519df1}
body.guided #guidedSteps button[data-complete=true]:not([aria-current]) .guided-icon{color:#4ade80}
body.guided .guided-icon{width:21px;height:21px;flex:none;vertical-align:middle;color:#519df1}
body:not(.guided) .guided-icon{display:none}
body.guided .visual-action{display:inline-flex;align-items:center;gap:8px}
body.guided #guidedSteps button[aria-current] .guided-icon,body.guided #mapTools button.active .guided-icon{color:inherit}
body.guided #guidedPanel{padding:4px 0}
body.guided #guidedPanel h2{font-size:23px;letter-spacing:-.5px}
body.guided #guidedPanel button{padding:12px;border-radius:8px}
body.guided #guidedPanel button[data-primary=true]{background:#245e99;border-color:#519df1}
body.guided #guidedPanel button[data-primary=true] .guided-icon{color:white}
body.guided #guidedPanel button[data-danger=true] .guided-icon{color:#fb7185}
body.guided #guidedPanel p{font-size:13px}
body.guided #mapTools button.guided-tool{padding:9px;border-radius:8px}
body.guided #mapTools button.guided-tool .guided-icon{width:18px;height:18px}
body.guided #guidedStatusVisual{border-top:1px solid #2b405b;padding-top:12px;white-space:pre-line}
body.guided #measurement-review .review-panel{border-radius:12px}
body.guided #measurement-review .review-panel button{border-radius:7px}
body.guided #measurement-review .review-panel button[data-group=true]{border-color:#519df1;background:#203d5d}
body.guided #measurement-review .review-panel button[data-extra=true]{display:none}
body.guided #measurement-review .review-panel.show-extra button[data-extra=true]{display:inline-flex}
body.guided #measurement-review .review-panel .guided-extra-toggle{display:inline-flex}
body:not(.guided) .guided-extra-toggle{display:none!important}
@media(max-width:760px){body.guided #guidedSteps button{min-width:90px;font-size:12px;gap:5px}body.guided #guidedSteps .guided-icon{width:17px;height:17px}}
`;
guidedStatus.id='guidedStatusVisual';
stepButtons.forEach((b,i)=>decorateVisual(b,['folder','boundary','area','review','report','check'][i]));
const extraReview=btn(reviewTools,'More review tools',()=>{const on=reviewTools.classList.toggle('show-extra');extraReview.textContent=on?'Fewer review tools':'More review tools';extraReview.setAttribute('aria-expanded',String(on));decorateVisual(extraReview,'filter')});
extraReview.className='guided-extra-toggle';extraReview.setAttribute('aria-expanded','false');decorateVisual(extraReview,'filter');
const visualRefresh=refreshGuided;
refreshGuided=function(){
 visualRefresh();
 if(!guided)return;
 stepButtons.forEach((b,i)=>{b.dataset.complete=String(i===0?!!meta:i===1?hasBoundary():i===5?!!verification.decision:false)});
 for(const b of [...tools.querySelectorAll('button'),...guidedActions.querySelectorAll('button'),...reviewTools.querySelectorAll('button')]){
  const label=b.textContent.trim();if(visualKeys[label])decorateVisual(b,visualKeys[label]);
  if(['Continue to boundary','Continue to measurements','Review measurements','Generate PDF report','Generate report'].includes(label))b.dataset.primary='true';
  if(label==='Cancel drawing')b.dataset.danger='true';
  if(['Group selected','Ungroup selected'].includes(label))b.dataset.group='true';
  if(['Select filtered classification','Select filtered rows','Fit preview','Undo','Redo'].includes(label)&&reviewTools.contains(b))b.dataset.extra='true';
 }
 if(meta&&!qa.conflict)guidedStatus.textContent=guidedStep===5
  ? verificationOutcome() || 'No verification decision recorded.'
  : [verificationOutcome(), features.length+' measured features', ...[...reconciliation.querySelectorAll('p')].map(p=>p.textContent)].filter(Boolean).join('\n');
 reviewNav.textContent=review.hidden?'Review & Group':'Survey Workspace';
};

/* Gap review: explicit selection, preview and atomic undo. */
function gapWorkspace(){
 if(!meta||qa.conflict||draft.length||!window.polygonClipping)return alert('Load a valid survey and finish any drawing first.');
 reconcile();if(!recon?.gaps?.length)return alert('No unclassified gaps within the operational boundary.');
 const pc=window.polygonClipping, baseline=JSON.stringify(features), gaps=structuredClone(recon.gaps);
 const d=el('dialog','',document.body);d.style.cssText='width:min(950px,94vw);max-height:90vh;overflow:auto;background:#13243a;color:#ecf4ff;border:1px solid #519df1;border-radius:12px;padding:20px';
 el('h2','Fill gaps',d);const warning=el('p','Check all proposed boundaries and classifications against the aerial imagery before applying. Automatic geometry is not an accuracy certification.',d);warning.style.color='#fbbf24';
 const route=el('select','',d);route.add(new Option('Classify remaining land','classify'));route.add(new Option('Close a shared gap','close'));
 const body=el('div','',d), preview=el('canvas','',d);preview.width=850;preview.height=420;preview.style.cssText='position:static;width:100%;height:auto;max-height:42vh;object-fit:contain;background:#091320';
 const status=el('p','Choose gaps and preview before applying.',d);
 const footer=el('div','',d);let plan=null;
 const apply=btn(footer,'Apply reviewed changes',()=>{if(!plan||JSON.stringify(features)!==baseline)return alert('Survey changed; reopen Fill gaps.');if(!confirm('Confirm you have visually checked the proposed alignment and classification?'))return;remember();if(plan.target){Object.assign(plan.target,plan.next[0])}else features.push(...plan.next);selected=-1;d.close();schedule();props();draw();});apply.disabled=true;
 btn(footer,'Cancel',()=>d.close());d.addEventListener('close',()=>d.remove());
 const allowed=kinds.filter(k=>!boundaryKinds.has(k)&&!classGroups['Linear features'].includes(k)&&!['Custom','Excluded land','Unclassified / requires review'].includes(k));
 const eligible=features.filter(f=>f.type==='area'&&!f.locked&&!boundaryKinds.has(f.kind)&&!['Excluded land','Unclassified / requires review'].includes(f.kind));
 const make=(p,k)=>({type:'area',kind:k,name:k+' — gap',color:colors[kinds.indexOf(k)]||'#ffffff',points:p[0].slice(0,-1),holes:p.slice(1).map(r=>r.slice(0,-1))});
 const show=(list)=>renderMap(preview,list,{zoom:true});
 const invalidate=()=>{plan=null;apply.disabled=true;status.textContent='Preview required before applying.'};
 const classMenu=parent=>{const x=el('select','',parent);x.add(new Option('Choose classification',''));allowed.slice().sort().forEach(k=>x.add(new Option(k,k)));return x};
 const distance=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)};
 const edgeDistance=(p,f)=>Math.min(...featureRings(f).flatMap(r=>r.map((a,i)=>distance(p,a,r[(i+1)%r.length]))));
 function rebuild(){
  body.replaceChildren();invalidate();show(gaps.map(p=>({...make(p,'Gap'),color:'#fbbf24'})));
  if(route.value==='classify'){
   const bulk=classMenu(body), rows=[];btn(body,'Apply type to selected gaps',()=>{if(!bulk.value)return;rows.forEach(r=>{if(r.check.checked)r.kind.value=bulk.value});invalidate()});
   const list=el('div','',body);list.style.cssText='max-height:220px;overflow:auto';
   gaps.forEach((p,i)=>{const row=el('div','',list);row.style.cssText='display:flex;align-items:center;gap:12px;padding:5px';const check=el('input','',row);check.type='checkbox';check.checked=true;check.onchange=invalidate;btn(row,'G'+(i+1)+' · '+areaMulti([p]).toFixed(2)+' m²',()=>show([{...make(p,'Gap'),color:'#fbbf24'}]));const kind=classMenu(row);kind.onchange=invalidate;rows.push({check,kind,p})});
   btn(body,'Preview selected gaps',()=>{invalidate();const chosen=rows.filter(r=>r.check.checked);if(!chosen.length||chosen.some(r=>!r.kind.value))return alert('Choose a classification for every selected gap.');const next=chosen.map(r=>make(r.p,r.kind.value));if(!next.every(f=>validFeature(f)&&validHolePlacement(f)))return alert('Invalid geometry; inspect manually.');show(next);plan={next};apply.disabled=false;status.textContent=next.length+' areas · '+next.reduce((a,f)=>a+measure(f),0).toFixed(2)+' m². Review preview before applying.'});
  }else{
   el('p','Select the area to extend, its neighbour and a narrow, disconnected gap between them. Larger or ambiguous gaps must be edited manually.',body);
   const menu=label=>{el('p',label,body);const x=el('select','',body);x.add(new Option('Choose measurement',''));eligible.forEach((f,i)=>x.add(new Option(featureId(f)+' · '+(f.name||f.kind),String(i))));x.onchange=invalidate;return x};
   const a=menu('Extend this measurement'),b=menu('Keep this neighbour unchanged');
   const g=el('select','',body);g.add(new Option('Choose gap',''));gaps.forEach((p,i)=>g.add(new Option('G'+(i+1)+' · '+areaMulti([p]).toFixed(2)+' m²',String(i))));g.onchange=()=>{invalidate();if(g.value!=='')show([{...make(gaps[+g.value],'Gap'),color:'#fbbf24'}])};
   el('p','Maximum gap width (metres)',body);const tol=el('input','',body);tol.type='number';tol.min='0.01';tol.max='1';tol.step='0.05';tol.value='0.25';tol.oninput=invalidate;
   btn(body,'Preview shared gap closure',()=>{invalidate();if([a,b,g].some(x=>x.value==='')||a.value===b.value)return alert('Choose two different measurements and a gap.');const target=eligible[+a.value],other=eligible[+b.value],p=gaps[+g.value],t=Number(tol.value);if(!(t>0&&t<=1))return alert('Choose a tolerance between 0.01 and 1 metre.');const ring=p[0];let nearA=false,nearB=false;for(let i=1;i<ring.length;i++){const u=ring[i-1],v=ring[i],n=Math.max(1,Math.ceil(Math.hypot(v[0]-u[0],v[1]-u[1])/Math.max(t/2,.01)));if(n>10000)return alert('Gap too large for automatic closure.');for(let j=0;j<=n;j++){const q=[u[0]+(v[0]-u[0])*j/n,u[1]+(v[1]-u[1])*j/n],da=edgeDistance(q,target),db=edgeDistance(q,other);nearA||=da<1e-5;nearB||=db<1e-5;if(da>t||db>t)return alert('Gap exceeds tolerance or is not bounded by both selected areas. Edit manually.');}}
   if(!nearA||!nearB||p.length!==1)return alert('Gap is not a simple shared gap.');const merged=pc.union(poly(target),[p]);if(merged.length!==1)return alert('Cannot create one connected area.');const next={...target,points:merged[0][0].slice(0,-1),holes:merged[0].slice(1).map(r=>r.slice(0,-1))};if(!validFeature(next)||!validHolePlacement(next)||Math.abs(measure(next)-measure(target)-areaMulti([p]))>0.001)return alert('Closure failed geometry validation.');show([next,other]);plan={target,next:[next]};apply.disabled=false;status.textContent='Extend '+(target.name||target.kind)+' by '+areaMulti([p]).toFixed(2)+' m². Neighbour unchanged. Review before applying.'});
  }
 }
 route.onchange=rebuild;rebuild();d.showModal();
}
const guidedFinishRepeat=finish;finish=function(){const count=features.length,type=$('mode').value;guidedFinishRepeat();if(guided&&guidedStep===2&&features.length>count&&['area','line'].includes(type))mode(type)};$('finish').onclick=finish;
let maskRevision,maskUnion=[];
function shadeOutside(c,w,h,at){
 if(!boundaryShade)return;
 if(maskRevision!==recon){
  maskRevision=recon;
  const bounds=operationalBoundaries();
  try{maskUnion=bounds.length?polygonClipping.union(...bounds.map(poly)):[]}catch{maskUnion=[]}
 }
 const union=maskUnion;if(!union.length)return;
 c.save();c.beginPath();c.rect(0,0,w,h);for(const polygon of union)for(const ring of polygon){ring.forEach((p,i)=>i?c.lineTo(...at(p)):c.moveTo(...at(p)));c.closePath()}c.fillStyle='rgba(8,17,30,'+boundaryShade/100+')';c.fill('evenodd');c.restore();
}
let academyReport=false,academyMerged=false,academyLoop=()=>{};
function refreshAcademy(){academyLoop()}
if(academyMode){
 document.body.classList.add('academy');
 const academy=el('section','');academy.id='academy-lessons';guidedBar.before(academy);
 el('strong','TALOS Training Academy · Practice only',academy);
 const position=el('span','',academy);
 const progress=el('progress','',academy);progress.max=6;progress.setAttribute('aria-label','Lessons completed');
 const lessonTitle=el('h1','',academy);const explanation=el('p','',academy);explanation.className='academy-explanation';
 const guidance=el('p','',academy);guidance.className='academy-task';guidance.setAttribute('aria-live','polite');
 const hint=el('details','',academy);el('summary','Show hint',hint);const hintText=el('p','',hint);
 const lessonSteps=[0,5,1,2,3,4];
 const tasks=[
  ['Load Survey','Open the survey picker and select Load Demo Data.','Use the public practice imagery. Local files are disabled in this tab.'],
  ['Verify Survey','Review the practice markers and record a verification decision.','Rotate and resize the target outline before Confirm & Next.'],
  ['Define Boundary','Trace an operational outline and finish the polygon.','Click the starting vertex to close it. Use snapping near existing geometry.'],
  ['Measure Land','Classify and measure four areas for the two practice groups.','Trace a shared edge and snap the next area to it. Leave a gap and make an overlap, inspect the warnings, then edit the vertices or use Fill gaps.'],
  ['Review and Group','Create two compatible groups, then select and merge them.','Expand a group to add or remove individual measurements. Check the summed areas against classification coverage.'],
  ['Generate Report','Generate a PDF report and inspect its training notice and measurement schedules.','Review grouped and individual totals and the reconciliation warnings before printing.']
 ];
 const explanations=['A land survey is a map of a property and the things on it. We use a photograph taken from above that has been matched to real-world coordinates, so we can measure land accurately.','Before trusting the measurements, we compare visible reference markers with known positions. This helps us spot problems with the photograph.','The operational boundary tells TALOS which land belongs in this survey. Everything outside it is outside our scope.','We draw shapes around things such as car parks, buildings and grass. TALOS calculates their size and records what they are used for.','Groups help us organise measurements into useful categories for a client. Grouping does not change the original shapes or their measurements.','A report brings the map and measurements together so another person can understand and check our work.'];
 let lesson=0;
 const practiceAreas=()=>features.filter(f=>f.type==='area'&&!boundaryKinds.has(f.kind));
 const buildingAreas=()=>practiceAreas().filter(f=>f.kind==='Building footprint');
 const parkingAreas=()=>practiceAreas().filter(f=>f.kind==='Car parking');
 let lastPracticeRevision,practiceResult={building:0,parking:0};
 function practiceProgress(){
  if(lastPracticeRevision===recon)return practiceResult;
  lastPracticeRevision=recon;
  const count=list=>{
   if(!recon?.extent?.length)return 0;
   const clean=[];
   for(const f of list){
    try{
     const polygon=poly(f),area=measure(f);
     if(area<3||areaMulti(polygonClipping.intersection(polygon,recon.extent))<area*.95)continue;
     if(clean.some(other=>areaMulti(polygonClipping.intersection(polygon,other))>Math.max(.05,area*.01)))continue;
     clean.push(polygon);
    }catch{}
   }
   return clean.length;
  };
  return practiceResult={building:count(buildingAreas()),parking:count(parkingAreas())};
 }
 function measurementTask(){
  const {building,parking}=practiceProgress();
  const close=' Click your starting point to close the outline.';
  const blocks=' Grass strips and pedestrian paths separate parking blocks. Outline the block as a whole.';
  if(building===0)return {kind:'Building footprint',instruction:'Select Building footprint and trace the main building.'+close};
  if(building===1)return {kind:'Building footprint',instruction:'Main building complete. Keep Building footprint selected and outline the air conditioning units near the fire exit.'+close+' For this exercise, the units serve as a second practice footprint. Use the agreed survey classification for equipment on commercial projects.'};
  if(parking===0)return {kind:'Car parking',instruction:'Both practice footprints are complete. Select Car parking and outline the first complete block of parking bays.'+blocks+close};
  if(parking===1)return {kind:'Car parking',instruction:'First parking block complete. Keep Car parking selected and outline a second, separate parking block.'+blocks+close};
  return {instruction:'All four practice polygons are complete. Continue to Review and Group.'};
 }
 function updateGuidance(instruction){
  const text='Your task: '+instruction;
  if(guidance.textContent!==text)guidance.textContent=text;
 }
 function completed(){
  return [!!meta,!!verification.decision,hasBoundary(),
   practiceProgress().building>=2&&practiceProgress().parking>=2,
   academyMerged,academyReport];
 }
 function navigate(index){
  if(index<0||index>=tasks.length)return;
  lesson=index;hint.open=false;
  goGuided(lessonSteps[index]);updateLesson();
 }
 const previous=btn(academy,'Previous lesson',()=>navigate(lesson-1));
 const next=btn(academy,'Next lesson',()=>navigate(lesson+1));
 btn(academy,'Reset training',()=>{
  if(confirm('Reset this training tab and discard its practice progress?')){academyReset=true;location.reload()}
 });
 function updateLesson(){
  const status=completed(),[title,instruction,tip]=tasks[lesson];
  position.textContent=`Lesson ${lesson+1} of 6 · ${title} · ${status[lesson]?'Complete':'In progress'}`;
  progress.value=status.filter(Boolean).length;
  lessonTitle.textContent=title;explanation.textContent=explanations[lesson];updateGuidance(lesson===3?measurementTask().instruction:lesson===4?groupPracticeText():instruction);hintText.textContent=tip;
  previous.disabled=lesson===0;next.disabled=lesson===5||!status[lesson];
  stepButtons.forEach((button,i)=>button.classList.toggle('academy-target',i===lessonSteps[lesson]));
 }
 // Training-only interaction gate. Never changes operational controls.
 const coachRing=el('div','',document.body);coachRing.id='academy-coach-ring';coachRing.setAttribute('aria-hidden','true');
 const coachSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');coachSvg.setAttribute('viewBox','0 0 100 100');coachSvg.setAttribute('preserveAspectRatio','none');
 const coachEllipse=document.createElementNS('http://www.w3.org/2000/svg','ellipse');for(const [k,v] of Object.entries({cx:50,cy:50,rx:47,ry:45,pathLength:100}))coachEllipse.setAttribute(k,v);coachSvg.append(coachEllipse);coachRing.append(coachSvg);
 let coachTarget=null,coachAllowed=[],coachFrame=0,measurementWasComplete=false;
 const shown=n=>!!n&&n.getClientRects().length>0&&!n.closest('[hidden]')&&!n.disabled;
 const buttonIn=(root,re)=>[...root.querySelectorAll('button')].find(b=>shown(b)&&re.test(b.textContent.trim()));
 function groupPracticeText(){const groups=new Set(practiceAreas().map(f=>f.reviewGroup).filter(Boolean));return groups.size<2?'Select '+(groups.size?'Car parking':'Building footprint')+' in the classification selector. Check the highlighted shapes, then click Group selected.':'Select both group rows using their tick boxes, then click Merge selected groups.'}
 function coach(){
  const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);
  const status=completed();let target=null,allowed=[];
  const justCompletedMeasurements=status[3]&&!measurementWasComplete;
  measurementWasComplete=status[3];
  if(!dialog&&lesson===3&&justCompletedMeasurements&&!draft.length){navigate(4);return}
  if(lesson===3||lesson===4)updateGuidance(lesson===3?measurementTask().instruction:groupPracticeText());
  if(dialog){
   if(dialog===modal){target=demoLaunch;allowed=[demoLaunch,buttonIn(dialog,/Close \/ manual import/)]}
   else {
    allowed=[dialog];
    const name=dialog.querySelector('input[aria-label="Operator"]');
    const alignment=dialog.querySelector('.alignment-cards [aria-pressed=true]');
    const adjust=dialog.querySelector('canvas[aria-label="Interactive survey marker overlay"]');
    const acknowledgement=dialog.querySelector('input[aria-label="I checked the overlay against the visible marker"]');
    const decision=dialog.querySelector('select[aria-label="Verification decision"]');
    const reason=dialog.querySelector('input[aria-label="Decision explanation"]');
    target=name&&!name.value.trim()?name:adjust&&!alignment?buttonIn(dialog,/^Aligned/):adjust&&acknowledgement&&!acknowledgement.disabled&&!acknowledgement.checked?(adjust.dataset.adjusted?acknowledgement:adjust):
     decision&&!decision.value?decision:reason&&!reason.value.trim()?reason:buttonIn(dialog,/Confirm & Next|Confirm decision & continue/);
   }
  }else if(lesson===0){target=buttonIn(guidedActions,/Open survey|Load survey|Open demo/i);allowed=[target,open]}
  else if(lesson===1){target=buttonIn(guidedActions,/Open Survey Verification/);allowed=[target]}
  else if(lesson===2){target=canvas;allowed=[canvas,...[...tools.querySelectorAll('button')].filter(b=>/Finish drawing|Undo|Move map|Draw area|Fit map/.test(b.textContent)),buttonIn(guidedActions,/Cancel drawing/)]}
  else if(lesson===3){
   const areaTools=[...tools.querySelectorAll('button')].filter(b=>/Finish drawing|Undo|Redo|Move map|Draw area|Trace boundary|Fit map|Select \/ edit/.test(b.textContent));
   const {kind}=measurementTask();
   if(draft.length)target=canvas;
   else if(kind&&classSelect.value!==kind)target=pickerList.hidden?pickerTitle:buttonIn(pickerList,new RegExp('^'+kind+'$'))||search;
   else target=$('mode').value==='area'?canvas:buttonIn(tools,/^Draw area$/);
   allowed=[canvas,picker,...areaTools,...[...guidedActions.querySelectorAll('button')].filter(b=>/Cancel drawing|Fill gaps|Edit Operational Boundary/.test(b.textContent)),$('cancel'),$('geometry-editor'),properties];
  }
  else if(lesson===4){
   const groups=new Set(practiceAreas().map(f=>f.reviewGroup).filter(Boolean)),chosen=reviewChosen();
   const pendingGroup=[...reviewTable.querySelectorAll('input[aria-label^="Select group "]')].find(input=>shown(input)&&!input.checked);
   target=chosen.length>=2&&!groupSelected.disabled?groupSelected:groups.size>=2?pendingGroup||reviewTable:classFilter;
   allowed=[reviewTable,reviewCanvas,classFilter,groupName,groupSelected,reviewUndo,reviewRedo,
    buttonIn(reviewTools,/Clear selection/),buttonIn(reviewTools,/Ungroup selected/),buttonIn(reviewTools,/Show all groups/)];
  }
  else if(lesson===5){const reportAction=buttonIn(guidedActions,/Generate PDF report/);target=status[5]?null:reportAction;allowed=[reportAction]}
  if(!dialog&&status[lesson]&&lesson<5){target=next;allowed.push(next)}
  coachAllowed=[...allowed,previous,hint,...[...academy.querySelectorAll('button')].filter(b=>b.textContent==='Reset training')].filter(Boolean);
  const scope=dialog||document.body;
  for(const n of document.querySelectorAll('button,input,select,textarea,a,summary')){
   const blocked=scope.contains(n)&&!coachAllowed.some(a=>a===n||a.contains(n));
   n.classList.toggle('academy-blocked',blocked);
   if(blocked)n.setAttribute('aria-disabled','true');else if(n.classList.contains('academy-was-blocked'))n.removeAttribute('aria-disabled');
   n.classList.toggle('academy-was-blocked',blocked);
  }
  for(const n of document.querySelectorAll('.academy-dialog-ring'))if(n!==target||!dialog||!shown(target))n.classList.remove('academy-dialog-ring');
  if(!shown(target)){coachRing.hidden=true;coachTarget=null;return}
  const rect=target.getBoundingClientRect();coachRing.hidden=false;
  const pad=target===canvas?3:12;
  Object.assign(coachRing.style,{left:(rect.left-pad)+'px',top:(rect.top-pad)+'px',width:(rect.width+2*pad)+'px',height:(rect.height+2*pad)+'px'});
  // A dialog is in the browser top layer; use its own ring instead.
  if(dialog){coachRing.hidden=true;target.classList.add('academy-dialog-ring')}
  if(target!==coachTarget){coachTarget=target;coachRing.classList.remove('coach-draw');void coachRing.offsetWidth;coachRing.classList.add('coach-draw')}
 }
 function guard(e){
  // Resolve the current controls synchronously: guided refreshes replace buttons.
  coach();
  const n=e.target.closest?.('button,input,select,textarea,a,summary,canvas');
  if(!n)return;
  if(n===demoLaunch&&modal.open)return;
  if(n===$('report')&&lesson===5&&guidedStep===4&&!e.isTrusted)return;
  if(coachAllowed.some(a=>a===n||a.contains(n)))return;
  if(e.type==='keydown'&&!['Enter',' '].includes(e.key))return;
  e.preventDefault();e.stopImmediatePropagation();
 }
 for(const type of ['click','pointerdown','pointerup','keydown','change'])document.addEventListener(type,guard,true);
 function queueCoach(){
  if(!coachFrame)coachFrame=requestAnimationFrame(()=>{coachFrame=0;coach()});
 }
 for(const type of ['input','change','click','scroll','resize','close'])window.addEventListener(type,queueCoach,true);
 setInterval(queueCoach,180);
 academyLoop=()=>{updateLesson();queueCoach()};
 for(const id of ['tiff','project','csv','tfw'])$(id).disabled=true;
 folder.disabled=true;modeSwitch.hidden=true;
 guidedStyle.textContent+=`
.academy #academy-lessons{padding:24px 32px;background:#13243a;border-bottom:1px solid #365572}.academy #academy-lessons h1{font-size:30px;margin:16px 0 8px}.academy #academy-lessons .academy-explanation{font-size:18px;max-width:900px;line-height:1.5;color:#cbd5e1}.academy #academy-lessons .academy-task{font-size:19px;background:#182c45;padding:16px;border-left:4px solid #519df1;border-radius:8px}.academy #academy-lessons button{font-size:16px;padding:12px 20px;margin:8px 8px 0 0}
.academy #academy-lessons span,.academy #academy-lessons progress{margin-left:10px}
.academy #academy-lessons p{margin:6px 0}
.academy .academy-target{outline:2px solid #ffe000;outline-offset:-3px}
.academy .academy-blocked{opacity:.32!important;cursor:not-allowed!important}
#academy-coach-ring{position:fixed;z-index:9999;pointer-events:none;filter:drop-shadow(0 0 7px #ffe000)}
#academy-coach-ring[hidden]{display:none}#academy-coach-ring svg{width:100%;height:100%;overflow:visible}#academy-coach-ring ellipse{fill:none;stroke:#ffe000;stroke-width:4;vector-effect:non-scaling-stroke;stroke-dasharray:100;stroke-dashoffset:0}
#academy-coach-ring.coach-draw ellipse{animation:coach-draw .65s ease-out,coach-pulse 1.15s .65s infinite}
.academy-dialog-ring{outline:4px solid #ffe000!important;outline-offset:5px;animation:coach-pulse 1.15s infinite}
@keyframes coach-draw{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}@keyframes coach-pulse{0%,100%{opacity:.55;filter:drop-shadow(0 0 3px #ffe000)}50%{opacity:1;filter:drop-shadow(0 0 8px #ffe000) drop-shadow(0 0 16px #ffe000)}}
@media(prefers-reduced-motion:reduce){#academy-coach-ring ellipse,.academy-dialog-ring{animation:none!important}}
.academy input[type=file],.academy label:has(input[type=file]),.academy button[data-action=save]{display:none!important}
`;
 const beforeAcademyRefresh=refreshGuided;
 refreshGuided=function(){beforeAcademyRefresh();academyLoop()};
}else{
 const academyLink=el('a','Training Academy',document.querySelector('header'));
 academyLink.href='?mode=academy';academyLink.target='_blank';academyLink.rel='noopener';
 academyLink.style.cssText='color:#75eaff;margin-left:12px';
}
setGuided(guided);
modal.addEventListener('close',()=>{if(guided&&meta&&fingerprint){guidedStep=verification.decision?(hasBoundary()?2:1):5;refreshGuided()}});
document.querySelector('header small').textContent = 'SECURIT GROUP · AERIAL INTELLIGENCE · V0.12.7 Beta';
setSurveyDetails();
savedState = projectState();
schedule();
props();
readiness();
const experienceStyle=el('style','',document.head);experienceStyle.textContent=`
.missing-required{border:2px solid #ef4444!important;box-shadow:0 0 0 2px #ef444433}.required-flash{animation:required-flash .3s ease-in-out 4}@keyframes required-flash{50%{box-shadow:0 0 0 5px #ef4444;background:#54232b}}@media(prefers-reduced-motion:reduce){.required-flash{animation:none}}

.talos-entry{width:min(620px,92vw);max-height:90vh;overflow:auto;padding:32px;background:#091320;color:#ecf4ff;border:1px solid #2b405b;border-radius:18px;box-shadow:0 20px 80px #0009}.talos-entry::backdrop{background:#030912cc}.talos-entry h1{font-size:32px;margin:12px 0}.talos-entry p{color:#9caec5;font-size:16px;line-height:1.5}.talos-entry .entry-card{display:flex;align-items:center;text-align:left;width:100%;gap:20px;background:#13243a;border:1px solid #2b405b;border-radius:12px;padding:20px;margin:12px 0;color:#ecf4ff;white-space:normal}.talos-entry .entry-card:hover{border-color:var(--accent);background:#182c45}.entry-card strong{display:block;font-size:21px;margin-bottom:5px}.entry-card small{display:block;font-size:15px;color:#9caec5;line-height:1.4}.entry-icon{font-size:32px;color:var(--accent);min-width:40px;text-align:center}.entry-arrow{margin-left:auto;color:var(--accent);font-size:24px}.entry-brand{text-align:center;font-size:36px;font-weight:800;letter-spacing:4px}.entry-brand span{display:block;font-size:18px;color:#519df1;letter-spacing:3px}.entry-brand small{display:block;font-size:10px;color:#9caec5;letter-spacing:1px;margin-top:8px}
`;
function entryCard(parent,icon,title,description,color,action){const b=btn(parent,'',action);b.className='entry-card';b.style.setProperty('--accent',color);el('span',icon,b).className='entry-icon';const copy=el('div','',b);el('strong',title,copy);el('small',description,copy);el('span','›',b).className='entry-arrow';return b}
function chooseSession(project){return new Promise(resolve=>{
 const d=el('dialog','',document.body);d.className='talos-entry';el('h1','Survey package loaded',d);el('p',$('site').value+' · '+(qa.conflict?'Alignment conflict — review required':'Source files imported'),d);el('h2','Are you continuing previous work?',d);
 const done=()=>{d.close();d.remove();resolve()};
 const input=el('input','',d);input.type='file';input.accept='.json';input.hidden=true;
 const load=async file=>{try{await resume(file);done()}catch(e){error.textContent=e.message;input.value=''}};
 entryCard(d,'↶','Resume a saved session','Restore your previous verification, measurements and groups.','#519df1',()=>project?load(project):input.click());
 input.onchange=()=>{if(input.files[0])load(input.files[0])};
 if(project)btn(d,'Choose a different saved session',()=>input.click());
 entryCard(d,'＋','Start a new survey','Begin with survey verification and a clean workspace.','#4ade80',done);
 const error=el('p','',d);error.setAttribute('role','alert');d.addEventListener('cancel',e=>e.preventDefault());d.showModal();
})}
const maskControl=el('label','Outside boundary shading ',orientation);const shadeInput=el('input','',maskControl);shadeInput.id='boundary-shade';shadeInput.type='range';shadeInput.min=0;shadeInput.max=80;shadeInput.value=boundaryShade;shadeInput.setAttribute('aria-label','Outside boundary shading percentage');shadeInput.oninput=()=>{boundaryShade=Number(shadeInput.value);draw();if(!review.hidden)drawReview()};
window.startTalosShowcase=async function(){
 const root=el('section','',document.body);root.id='talos-showcase';root.style.cssText='position:fixed;inset:0;z-index:10000;background:#091320;color:#ecf4ff;display:flex;flex-direction:column;padding:20px;gap:12px;font:16px system-ui';
 const top=el('div','',root);top.style.cssText='display:flex;align-items:center;gap:12px';const brand=el('strong','TALOS  /  LAND SURVEY · SHOWCASE',top);brand.style.flex='1';
 let paused=false,speed=2,restart=false;
 const pause=btn(top,'Pause',()=>{paused=!paused;pause.textContent=paused?'Resume':'Pause'});
 const rate=el('select','',top);for(const n of [1,2,4])rate.add(new Option(n+'× speed',n));rate.value='2';rate.onchange=()=>speed=Number(rate.value);
 btn(top,'Restart',()=>{restart=true;paused=false;pause.textContent='Pause'});btn(top,'Fullscreen',()=>{if(document.fullscreenElement)document.exitFullscreen();else root.requestFullscreen?.().catch(()=>{})});btn(top,'Exit',()=>location.href=location.pathname);
 const heading=el('h1','Loading demonstration survey',root);heading.style.margin='0';const desc=el('p','Preparing the public Head Office dataset…',root);desc.style.margin='0';
 const body=el('div','',root);body.style.cssText='display:flex;flex:1;min-height:0;gap:16px';const map=el('canvas','',body);map.style.cssText='width:75%;height:100%;object-fit:contain;background:#0e1d30;border-radius:12px';const side=el('div','',body);side.style.cssText='flex:1;overflow:auto;background:#13243a;padding:16px;border-radius:12px';
 const footer=el('div','AUTOMATED DEMONSTRATION · TRAINING DATA · NOT A CERTIFIED SURVEY',root);footer.style.color='#9caec5';
 const progress=el('progress','',root);progress.max=1;progress.value=0;progress.style.width='100%';
 const wait=async ms=>{let elapsed=0,last=performance.now();while(elapsed<ms){await new Promise(r=>setTimeout(r,25));const now=performance.now();if(restart)throw 'restart';if(!paused)elapsed+=(now-last)*speed;last=now}};
 const clone=x=>JSON.parse(JSON.stringify(x));
 try{
 const response=await fetch('showcase-reference.json',{cache:'no-store'});if(!response.ok)throw Error('Showcase reference unavailable');const ref=await response.json();
 demoLaunch.click();while(busy)await new Promise(r=>setTimeout(r,100));if(!meta||!fingerprint)throw Error(message.textContent||'Demo import failed');
 const expected=JSON.parse(ref.fingerprint),actual=JSON.parse(fingerprint);if(expected.tiff!==actual.tiff||expected.tfw!==actual.tfw)throw Error('Hosted imagery does not match the showcase reference.');
 const boundary=ref.features.filter(f=>boundaryKinds.has(f.kind));const manual=ref.features.filter(f=>!boundaryKinds.has(f.kind)&&!f.name?.endsWith(' — gap'));const gaps=ref.features.filter(f=>f.name?.endsWith(' — gap'));
 const order=['Building footprint','Ancillary building','Car parking','Roads and vehicle access','Hardstanding','Grassland and landscaping','Hedge','Footpaths and pedestrian areas'];manual.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind));
 let tile=null,angle=0,frame=[],cursor=null,partial=null;
 const paint=()=>{map.width=Math.max(320,Math.round(map.clientWidth));map.height=Math.max(240,Math.round(map.clientHeight));const projection=mapFrame(map,frame,{angle});renderMap(map,features,{projection,tile,compass:true});const c=map.getContext('2d');const at=p=>orientedPixel(...pixel(p),angle).map((v,i)=>v*projection.ratio+(i?projection.y:projection.x));if(partial?.points.length){c.beginPath();partial.points.forEach((p,i)=>i?c.lineTo(...at(p)):c.moveTo(...at(p)));c.strokeStyle='#ffe000';c.lineWidth=3;c.stroke()}if(cursor){const [x,y]=at(cursor);c.beginPath();c.moveTo(x,y);c.lineTo(x+4,y+21);c.lineTo(x+10,y+14);c.lineTo(x+19,y+11);c.closePath();c.fillStyle='white';c.fill();c.strokeStyle='#091320';c.stroke()}};
 const stats=()=>{reconcile();side.replaceChildren();el('h2','Measurement schedule',side);if(recon?.total!=null){el('h1',recon.total.toFixed(2)+' m²',side);el('p','Operational land',side);el('p',((1-recon.gap/Math.max(recon.total,.0001))*100).toFixed(1)+'% classified',side);el('p','Remaining: '+recon.gap.toFixed(2)+' m²',side)}const totals={};for(const f of features){if(boundaryKinds.has(f.kind))continue;const m=measure(f);totals[f.kind]=(totals[f.kind]||0)+Number(m.to||0)}for(const [k,v] of Object.entries(totals))el('p',k+' · '+v.toFixed(2)+' m²',side)};
 const scene=(title,copy)=>{heading.textContent=title;desc.textContent=copy};
 const trace=async f=>{partial={points:[]};for(const p of [...f.points,f.points[0]]){cursor=p;partial.points.push(p);paint();await wait(210)}features.push(clone(f));partial=null;stats();paint();await wait(450)};
 while(true){try{restart=false;features=[];recon=null;angle=0;frame=[];tile=null;cursor=null;partial=null;progress.value=0;scene('Survey package loaded','Aerial imagery, British National Grid georeferencing and control data.');stats();paint();await wait(3500);
 scene('Control marker review','Simulated verification sequence — no measured verification results are claimed.');for(const g of gcps){cursor=g.p;side.replaceChildren();el('h2','Control marker '+g.id,side);el('p',g.status||'Control point',side);el('p','Illustrative review only',side);paint();await wait(1000)}cursor=null;
 scene('Define operational boundary','Establish the land included in the survey.');for(const f of boundary)await trace(f);angle=ref.view.mapAngle;frame=boundary;paint();await wait(2000);
 try{tile=await readSourceWindow(activeMapImage,sourceBounds(map,mapFrame(map,frame,{angle})),4096)}catch{}
 for(let i=0;i<manual.length;i++){const f=manual[i];scene('Measure · '+f.kind,'Trace the feature using the saved survey geometry.');await trace(f);progress.value=.15+.55*(i+1)/manual.length}
 scene('Reconcile remaining land','Identify gaps and review their classification. Replaying saved gap geometry.');stats();paint();await wait(3500);for(const f of gaps){features.push(clone(f))}stats();paint();progress.value=.8;await wait(3000);
 for(const kind of [...new Set(features.filter(f=>!boundaryKinds.has(f.kind)).map(f=>f.kind))]){const list=features.filter(f=>f.kind===kind);scene('Group · '+kind,'Select all '+list.length+' matching features and retain their original classification.');stats();el('h2','Selected · '+list.length+' features',side);for(const f of list)el('p','✓ '+featureId(f)+' · '+measured(f),side);paint();const c=map.getContext('2d'),projection=mapFrame(map,frame,{angle});for(const f of list){c.beginPath();f.points.forEach((p,i)=>{const [x,y]=orientedPixel(...pixel(p),angle);const a=x*projection.ratio+projection.x,b=y*projection.ratio+projection.y;i?c.lineTo(a,b):c.moveTo(a,b)});if(f.type==='area')c.closePath();c.strokeStyle='#ffe000';c.lineWidth=3;c.stroke()}await wait(1100);for(const f of list){f.reviewGroup='showcase-'+kind;f.reviewGroupName=kind}stats();paint();el('h2','Completed groups',side);for(const members of measurementGroups(features).values())el('p','▸ '+members[0].reviewGroupName+' · '+members.length+' features · '+formatTotals(groupMeasurements(members,measure)),side);await wait(900)}
 scene('Completed survey · client report','The finished TALOS report brings together the annotated map, reconciliation and measurement schedules.');cursor=null;paint();stats();progress.value=1;await wait(2500);
 const reportFrame=el('iframe','',root);reportFrame.title='Demonstration survey report';reportFrame.style.cssText='flex:1;min-height:0;width:100%;border:0;border-radius:10px;background:white';root.insertBefore(reportFrame,footer);
 try{
 await new Promise((resolve,reject)=>{reportFrame.onload=resolve;reportFrame.onerror=()=>reject(Error('Report frame failed to load'));reportFrame.srcdoc='<!doctype html><html><head></head><body></body></html>'});
 const d=reportFrame.contentDocument;
 mapAngle=angle;
 try{await buildSurveyReport(d)}catch(error){console.error('Showcase report renderer:',error);el('p','Full report renderer unavailable: '+error.message,d.body)}
 if(!d.querySelector('figure img')){const figure=el('figure','',d.body);const img=el('img','',figure);img.src=map.toDataURL();img.style.width='100%';el('figcaption','Demonstration survey map',figure)}
 if(!d.querySelector('table')){el('h2','Measurement schedule',d.body);const rows=addTable(d.body,['Classification','Feature','Measurement']);for(const f of features)addRow(rows,[f.kind,f.name||f.kind,measured(f)]);classTotals(d.body)}
 if(!d.querySelector('h1')){const h=el('h1','TALOS Land Survey · Demonstration report',null);d.body.prepend(h)}
 await Promise.all([...d.images].map(img=>img.decode().catch(()=>{})));
 body.style.display='none';await wait(3500);
 let position=0;while(position<Math.max(0,d.documentElement.scrollHeight-reportFrame.clientHeight)){await wait(100);position+=5;reportFrame.contentWindow.scrollTo(0,position)}await wait(15000*speed);
 }finally{reportFrame.remove();body.style.display='flex'}
 }catch(e){if(e!=='restart')throw e}}
 }catch(e){heading.textContent='Showcase unavailable';desc.textContent=String(e.message||e);side.textContent='Exit and retry once the matching public demonstration package is available.'}
};

async function startSecurityPlanner(){
 const root=el('section','',document.body);root.id='security-planner';root.style.cssText='position:fixed;inset:0;z-index:10000;background:#091320;color:#ecf4ff;display:flex;flex-direction:column;overflow:auto;padding:16px;gap:12px;font:15px system-ui';
 const top=el('div','',root);top.style.cssText='display:flex;flex-wrap:wrap;gap:6px;align-items:center';const title=el('h2','TALOS / SECURITY PLANNING',top);title.style.flex='1';
 const status=el('p','Choose a map source to begin.',root);
 const steps=el('div','',root);steps.style.cssText='display:flex;gap:8px';let step=0;const stepNames=['Load map','Calibration','Define site','Plan security','Review','Report'];const body=el('div','',root);body.style.cssText='display:flex;flex:1;min-height:240px;gap:12px';
 const side=el('div','',body);side.style.cssText='width:300px;overflow:auto;background:#13243a;padding:16px;border-radius:12px';
 const map=el('canvas','',body);map.style.cssText='position:static;display:block;flex:1;min-width:0;width:0;height:100%;background:#0e1d30;touch-action:none;border-radius:12px';
 map.setAttribute('aria-label','Security planning map');
 let loading=false,training=false;
 let geoFit=null,controlsGeo=[],pendingGeo=null;const bngDef='+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.1502,0.247,0.8421,-20.4894 +units=m +no_defs';const toGrid=p=>geoFit?[geoFit.e+geoFit.a*p[0]-geoFit.b*p[1],geoFit.n-geoFit.b*p[0]-geoFit.a*p[1]]:p;let localImage=null,metresPerPixel=null,calibration='unavailable',calPoints=[],sourceId=null,siteBoundary=[];const palette={"CCTV Tower":"#ff5757","RSI":"#ffab40","Fixed Camera":"#52c9ef","PTZ":"#368bff","Motion Detect":"#ffe066","Guard":"#4bd38b","Gateman":"#a78bfa","K9":"#ff7cc8","Patrol route":"#4bd38b","Fence":"#ffab40","Gate":"#a78bfa","Security zone":"#368bff","Lighting":"#ffe066","Annotation":"#ffffff","Checkpoint":"#ffe066"};
 const routes=new Set(['Patrol route','Fence','Security zone']);let items=[],history=[],future=[],selected=-1,draft=[],mode='place',angle=0,zoom=1,panX=0,panY=0,projection=null,drag=null;
 const field=(label,tag='input')=>{el('p',label,side).style.margin='12px 0 4px';const n=el(tag,'',side);n.setAttribute('aria-label',label);n.style.width='100%';return n};
 const name=field('Plan name');name.value='Fictional security demonstration';
 const kind=field('Security tool','select');for(const k of Object.keys(palette))kind.add(new Option(k,k));
 const colour=field('Colour');colour.type='color';colour.value=palette[kind.value];kind.onchange=()=>{colour.value=palette[kind.value];selected=-1;draft=[];mode='place';label.value='';note.value='';fov.value=kind.value==='PTZ'?360:['CCTV Tower','Fixed Camera'].includes(kind.value)?105:90;range.value=kind.value==='RSI'?12:['CCTV Tower','Fixed Camera'].includes(kind.value)?30:25;fovSlider.value=fov.value;refresh()};
 const label=field('Reference / label'),note=field('Planning observation','textarea');note.rows=3;
 const bearing=field('Indicative direction (degrees from grid north)');bearing.type='number';bearing.value=0;
 const range=field('Indicative range (m)');range.type='number';range.min=0;range.value=25;
 const fov=field('Indicative field of view (degrees)');fov.type='number';fov.min=1;fov.max=360;fov.value=90;const fovSlider=field('Field of view slider');fovSlider.type='range';fovSlider.min=1;fovSlider.max=360;fovSlider.value=90;const patrolSpeed=field('Patrol speed (km/h)');patrolSpeed.type='number';patrolSpeed.min=.1;patrolSpeed.step=.5;patrolSpeed.value=3;const dwell=field('Checkpoint inspection (seconds)');dwell.type='number';dwell.min=0;dwell.value=30;const patrolLink=field('Checkpoint patrol','select');
 const towerPanel=el('div','',side);const towerCameras=f=>Array.isArray(f.cameras)&&f.cameras.length===4?f.cameras:Array.from({length:4},(_,i)=>({enabled:true,offset:i*90,fov:105,range:30}));const coverageNote=el('p','Coverage is indicative. It does not model obstructions or detection performance.',side);
 const list=el('div','',side);const hidden=new Set();
 const current=()=>JSON.stringify({items,siteBoundary,hidden:[...hidden]});
 const restorePlan=state=>{({items,siteBoundary}=state);hidden.clear();for(const kind of state.hidden)hidden.add(kind);selected=-1;draft=[];refresh()};
 const snap=()=>{history.push(current());future=[]};
 const ready=()=>!!(localImage||meta);
 const hasScale=()=>ready()&&(!localImage||!!metresPerPixel);
 const inside=p=>{const [x,y]=localImage?p:pixel(p);return x>=0&&y>=0&&x<=(localImage?.width??meta.w)&&y<=(localImage?.height??meta.h)};
 const pointValid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
 const lineValid=points=>points.length>=2&&points.every((p,i)=>!i||!samePoint(p,points[i-1]));
 const cameraKinds=new Set(['CCTV Tower','Fixed Camera','PTZ','Motion Detect','RSI']);
 const selectAsset=i=>{
  selected=i;const f=items[i];kind.value=f.kind;colour.value=f.colour;label.value=f.label;note.value=f.note;
  bearing.value=f.bearing;range.value=f.range;fov.value=f.fov;fovSlider.value=f.fov;patrolSpeed.value=f.speed??3;dwell.value=f.dwell??30;refresh();patrolLink.value=f.patrolId||'';
 };
 const at=p=>{const q=localImage?rotatePair(p[0],p[1],angle):orientedPixel(...pixel(p),angle);return [q[0]*projection.ratio+projection.x,q[1]*projection.ratio+projection.y]};
 const from=(sx,sy)=>{const a=(sx-projection.x)/projection.ratio,b=(sy-projection.y)/projection.ratio;const x=a*Math.cos(angle)+b*Math.sin(angle),y=-a*Math.sin(angle)+b*Math.cos(angle);return localImage?[x,y]:[meta.x+x*meta.dx,meta.y-y*meta.dx]};
 const assetId=()=>crypto.randomUUID();const counters={};const nextLabel=k=>{const max=Math.max(counters[k]||0,...items.filter(f=>f.kind===k).map(f=>Number(f.label.match(/(\d+)$/)?.[1])||0));counters[k]=max+1;return k+' '+String(max+1).padStart(2,'0')};function routePosition(point,route){
  let distanceAlong=0,best={offset:Infinity,along:0};
  for(let i=1;i<route.points.length;i++){
   const a=route.points[i-1],b=route.points[i],dx=b[0]-a[0],dy=b[1]-a[1];
   const squared=dx*dx+dy*dy;
   if(!squared)continue;
   const segment=Math.sqrt(squared),t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/squared));
   const offset=Math.hypot(point[0]-a[0]-t*dx,point[1]-a[1]-t*dy);
   if(offset<best.offset)best={offset,along:distanceAlong+t*segment};
   distanceAlong+=segment;
  }
  return best;
 }
 const metric=()=>localImage?metresPerPixel:1;
 function assignedRoute(checkpoint){
  const patrols=items.filter(f=>f.kind==='Patrol route');
  if(checkpoint.patrolId)return patrols.find(f=>f.id===checkpoint.patrolId);
  if(!hasScale())return null;
  const ranked=patrols.map(route=>({route,offset:routePosition(checkpoint.points[0],route).offset*metric()})).sort((a,b)=>a.offset-b.offset);
  if(!ranked.length||ranked[0].offset>2)return null;
  // Coincident or nearly coincident patrols require an explicit assignment.
  return ranked[1]?.offset<=2&&ranked[1].offset-ranked[0].offset<=.25?null:ranked[0].route;
 }
 function orderedChecks(route){
  return items.filter(f=>f.kind==='Checkpoint'&&assignedRoute(f)?.id===route.id)
   .map(checkpoint=>({checkpoint,...routePosition(checkpoint.points[0],route)}))
   .sort((a,b)=>a.along-b.along||a.checkpoint.label.localeCompare(b.checkpoint.label,undefined,{numeric:true}));
 }
 function patrolText(route){
  const n=orderedChecks(route).length;
  if(!hasScale())return 'Uncalibrated · '+n+' checkpoints';
  const m=length(route.points)*metric(),speed=Number.isFinite(route.speed)&&route.speed>0?route.speed:3,inspection=Number.isFinite(route.dwell)&&route.dwell>=0?route.dwell:30;
  return m.toFixed(1)+' m · '+(m/1000/speed*60+n*inspection/60).toFixed(1)+' min · '+n+' checkpoints';
 }
 const handle=f=>{const [x,y]=at(f.points[0]),a=f.bearing*Math.PI/180+angle;return [x+42*Math.sin(a),y-42*Math.cos(a)]};const length=p=>p.slice(1).reduce((n,v,i)=>n+Math.hypot(v[0]-p[i][0],v[1]-p[i][1]),0);
 function imageFrame(){
  const {width:w,height:h}=localImage,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
  const ratio=.98*Math.min(map.width/(w*cos+h*sin),map.height/(w*sin+h*cos));
  const [x,y]=rotatePair(w/2,h/2,angle);
  return {ratio,x:map.width/2-x*ratio,y:map.height/2-y*ratio};
 }
 function paint(){if(!ready()||!map.clientWidth||!map.clientHeight)return;if(map.width!==map.clientWidth)map.width=map.clientWidth;if(map.height!==map.clientHeight)map.height=map.clientHeight;const base=localImage?imageFrame():mapFrame(map,[],{angle});projection={angle,ratio:base.ratio*zoom,x:(base.x-map.width/2)*zoom+map.width/2+panX,y:(base.y-map.height/2)*zoom+map.height/2+panY};const c=map.getContext('2d');c.clearRect(0,0,map.width,map.height);if(localImage){c.save();c.translate(projection.x,projection.y);c.scale(projection.ratio,projection.ratio);c.rotate(angle);c.drawImage(localImage,0,0);c.restore()}else renderMap(map,[],{projection,compass:true});if(siteBoundary.length){c.beginPath();siteBoundary.forEach((p,i)=>i?c.lineTo(...at(p)):c.moveTo(...at(p)));if(siteBoundary.length>2)c.closePath();c.strokeStyle='#4ade80';c.lineWidth=3;c.stroke();if(step===2)for(const p of siteBoundary){c.beginPath();c.arc(...at(p),5,0,Math.PI*2);c.fillStyle='#4ade80';c.fill()}}if(calPoints.length){for(const [i,p] of calPoints.entries()){const [x,y]=at(p);c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fillStyle='#ffe000';c.fill();c.font='bold 14px system-ui';c.fillText(String(i+1),x+10,y-8)}c.beginPath();calPoints.forEach((p,i)=>i?c.lineTo(...at(p)):c.moveTo(...at(p)));c.strokeStyle='#ffe000';c.lineWidth=3;c.stroke()}for(const [i,f] of items.entries()){if(hidden.has(f.kind))continue;const [x,y]=at(f.points[0]);c.strokeStyle=f.colour;c.fillStyle=f.colour;c.lineWidth=i===selected?4:2;if(f.points.length>1){c.beginPath();f.points.forEach((p,j)=>j?c.lineTo(...at(p)):c.moveTo(...at(p)));if(f.kind==='Security zone'){c.closePath();c.globalAlpha=.22;c.fill();c.globalAlpha=1}c.stroke()}else{if(cameraKinds.has(f.kind)&&hasScale()){for(const cam of (f.kind==='CCTV Tower'?towerCameras(f).filter(c=>c.enabled).map(c=>({bearing:f.bearing+c.offset,fov:c.fov,range:c.range})):[f])){if(!(cam.range>0))continue;const p=f.points[0];c.beginPath();c.moveTo(x,y);for(let j=0;j<=36;j++){const a=(cam.bearing-cam.fov/2+j*cam.fov/36)*Math.PI/180;c.lineTo(...at([p[0]+Math.sin(a)*cam.range/(localImage?metresPerPixel:1),p[1]+Math.cos(a)*cam.range*(localImage?-1/metresPerPixel:1)]))}c.closePath();c.globalAlpha=.20;c.fill();c.globalAlpha=1;c.stroke()}}c.beginPath();c.arc(x,y,8,0,Math.PI*2);c.fill();c.strokeStyle=i===selected?'#ffe000':'white';c.stroke()}if(i===selected&&cameraKinds.has(f.kind)){const h=handle(f);c.beginPath();c.moveTo(x,y);c.lineTo(...h);c.strokeStyle='#ffe000';c.lineWidth=2;c.stroke();c.beginPath();c.arc(...h,7,0,Math.PI*2);c.fillStyle='#ffe000';c.fill()}c.font='bold 13px system-ui';c.strokeStyle='#091320';c.lineWidth=3;c.strokeText(f.label,x+12,y-10);c.fillStyle='white';c.fillText(f.label,x+12,y-10)}if(draft.length){c.beginPath();draft.forEach((p,i)=>i?c.lineTo(...at(p)):c.moveTo(...at(p)));c.strokeStyle='#ffe000';c.lineWidth=3;c.stroke()}if(training||!hasScale()){c.font='bold 14px system-ui';c.fillStyle='#091320';c.fillRect(12,map.height-36,315,26);c.fillStyle='#ffe066';c.fillText(training?'TRAINING DATA — FICTIONAL PLAN':'UNCALIBRATED — NO METRIC SCALE',20,map.height-18)}}
 const collapsed=new Set();
 function refresh(){
  range.disabled=!hasScale();
  const wanted=kind.value,isCamera=cameraKinds.has(wanted);
  for(const [fields,visible] of [[[bearing,range,fov,fovSlider],isCamera],[[patrolSpeed,dwell],wanted==='Patrol route'],[[patrolLink],wanted==='Checkpoint']]){
   for(const control of fields){control.hidden=!visible;control.previousElementSibling.hidden=!visible}
  }
  coverageNote.hidden=!isCamera;towerPanel.replaceChildren();towerPanel.hidden=wanted!=='CCTV Tower';if(wanted==='CCTV Tower'){el('h3','Tower cameras',towerPanel);const f=items[selected];if(f?.kind==='CCTV Tower'){for(const [i,cam] of towerCameras(f).entries()){const row=el('div','',towerPanel);row.style.cssText='padding:8px;border-bottom:1px solid #2b405b';const enabled=el('input','',row);enabled.type='checkbox';enabled.checked=cam.enabled;el('span',' Camera '+(i+1)+' · 105° / 30 m',row);const direction=el('input','',row);direction.type='number';direction.min=0;direction.max=359;direction.value=Math.round((f.bearing+cam.offset+720)%360);direction.setAttribute('aria-label','Camera '+(i+1)+' direction');direction.style.width='100%';const change=()=>{snap();f.cameras=towerCameras(f).map(c=>({...c}));f.cameras[i].enabled=enabled.checked;f.cameras[i].offset=((Number(direction.value)||0)-f.bearing+720)%360;paint()};enabled.onchange=direction.onchange=change}}else el('p','Four enabled cameras, 105° each, 30 m planning range.',towerPanel);}
  placeTool.setAttribute('aria-pressed',String(mode==='place'));placeTool.style.background=mode==='place'?'#28598a':'';placeTool.style.outline=mode==='place'?'2px solid #519df1':'';selectTool.style.background=mode==='select'?'#28598a':'';selectTool.style.outline=mode==='select'?'2px solid #519df1':'';
  selectTool.setAttribute('aria-pressed',String(mode==='select'));
  updateAsset.disabled=deleteAsset.disabled=selected<0;
  finishRoute.hidden=step!==3||!routes.has(wanted)||!draft.length;
  const link=patrolLink.value;
  patrolLink.replaceChildren(new Option('Automatic — nearest clear match within 2 m',''),new Option('Exclude from patrols','none'));
  for(const f of items.filter(f=>f.kind==='Patrol route'))patrolLink.add(new Option(f.label,f.id));
  patrolLink.value=link;
  if(patrolLink.selectedIndex<0)patrolLink.value='';
  list.replaceChildren();
  el('h3','Placed security assets',list);
  for(const k of new Set(items.map(f=>f.kind))){
   const disclosure=el('details','',list);disclosure.open=!collapsed.has(k);
   const count=items.filter(f=>f.kind===k).length;
   el('summary',k+' · '+count,disclosure);
   disclosure.ontoggle=()=>{if(disclosure.isConnected){disclosure.open?collapsed.delete(k):collapsed.add(k)}};
   btn(list,(hidden.has(k)?'Show ':'Hide ')+k,()=>{snap();hidden.has(k)?hidden.delete(k):hidden.add(k);refresh()});
   for(const [i,f] of items.entries())if(f.kind===k){
    const detail=f.kind==='Patrol route'?patrolText(f):f.kind==='Checkpoint'?(assignedRoute(f)?.label||'Unassigned'):
     f.points.length>1&&f.kind!=='Security zone'?(hasScale()?(length(f.points)*metric()).toFixed(1)+' m':'Uncalibrated'):'';
    const b=btn(disclosure,(i===selected?'✓ ':'')+f.label+(detail?' · '+detail:''),()=>selectAsset(i));
    b.style.cssText='display:block;width:100%;margin:4px 0;text-align:left';
   }
  }
  paint();
 }
 const values=()=>({kind:kind.value,colour:colour.value,label:label.value.trim(),speed:Math.max(.1,Number(patrolSpeed.value)||3),dwell:Math.max(0,Number(dwell.value)||0),patrolId:patrolLink.value,note:note.value,bearing:Number(bearing.value)||0,range:(hasScale()?Math.max(0,Number(range.value)||0):0),fov:Math.max(1,Math.min(360,Number(fov.value)||90))});
 function add(points){
  snap();
  const asset=values();if(selected>=0){asset.label='';asset.note='';}
  if(asset.kind==='CCTV Tower'){asset.range=30;asset.fov=105;asset.cameras=towerCameras({}).map(c=>({...c}))}items.push({...asset,id:assetId(),label:asset.label||nextLabel(asset.kind),points});
  draft=[];
  selectAsset(items.length-1);
  status.textContent=items[selected].label+' selected. Click empty space to place another; drag to move or pan.';
 }
 const placeTool=btn(top,'Place / draw',()=>{mode='place';selected=-1;draft=[];label.value='';note.value='';status.textContent='Choose a tool, then click the map to place it.';refresh()});
 const selectTool=btn(top,'Select / pan',()=>{mode='select';draft=[];refresh()});const finishRoute=btn(top,'End / finish route',()=>{if(step!==3||!routes.has(kind.value))return;if(kind.value==='Security zone'?validRing(draft):lineValid(draft))add(draft);else status.textContent='Add distinct vertices without crossing the zone outline.'});
 const undoTool=btn(top,'Undo',()=>{if(draft.length){draft.pop();refresh();return}if(history.length){future.push(current());restorePlan(JSON.parse(history.pop()))}});const redoTool=btn(top,'Redo',()=>{if(future.length){history.push(current());restorePlan(JSON.parse(future.pop()))}});
 btn(top,'Rotate',()=>{angle+=Math.PI/12;paint()});btn(top,'Fit map',()=>{zoom=1;panX=panY=0;paint()});
 const updateAsset=btn(side,'Update selected',()=>{if(selected>=0){snap();const v=values();items[selected]={...items[selected],...v,label:v.label||items[selected].label,kind:items[selected].kind};refresh()}});const deleteAsset=btn(side,'Delete selected',()=>{if(selected>=0){snap();items.splice(selected,1);selected=-1;label.value='';note.value='';refresh()}});
 btn(top,'Save JSON',()=>{if(!ready())return;if(draft.length||siteBoundary.length&&!validRing(siteBoundary))return status.textContent='Finish or clear the current drawing before saving.';download('TALOS-security-demo.json',new Blob([JSON.stringify({schema:'talos-security-1',name:name.value,fingerprint:sourceId||fingerprint,calibration,metresPerPixel,geoFit,controlsGeo,siteBoundary,items,hidden:[...hidden],training,counters,view:{angle,zoom,panX,panY}},null,2)],{type:'application/json'}))});
 let cameraEdit=null;
 function applyCamera(){
  const f=items[selected];if(!f||!cameraKinds.has(f.kind))return;
  const next=values();
  if(f.fov===next.fov&&f.bearing===next.bearing&&f.range===next.range)return;
  if(!cameraEdit){snap();cameraEdit=f.id}
  Object.assign(f,{fov:next.fov,bearing:next.bearing,range:next.range});paint();
 }
 fovSlider.oninput=()=>{fov.value=fovSlider.value;applyCamera()};
 fov.oninput=()=>{
  if(fov.value==='')return;
  fovSlider.value=Math.max(1,Math.min(360,Number(fov.value)));
  applyCamera();
 };
 bearing.oninput=range.oninput=applyCamera;
 for(const control of [fovSlider,fov,bearing,range]){
  control.onchange=()=>{
   if(control===fov){
    const value=fov.value===''?(items[selected]?.fov??Number(fovSlider.value)):Number(fov.value);
    fov.value=Math.max(1,Math.min(360,value));
    fovSlider.value=fov.value;
   }
   cameraEdit=null;refresh();
  };
  control.onblur=()=>{cameraEdit=null};
 }
 for(const control of [patrolLink,patrolSpeed,dwell]){
  control.onchange=()=>{
   if(!items[selected])return;
   const v=values();snap();
   if(control===patrolLink)items[selected].patrolId=v.patrolId;
   else if(control===patrolSpeed)items[selected].speed=v.speed;
   else items[selected].dwell=v.dwell;
   refresh();
  };
 }
 const input=el('input','',root);input.type='file';input.accept='.json';input.hidden=true;btn(top,'Open JSON',()=>input.click());input.onchange=async()=>{try{
  const file=input.files[0];if(!file)return;
  const p=JSON.parse(await file.text());
  if(!ready()||p.schema!=='talos-security-1'||p.fingerprint!==(sourceId||fingerprint))throw Error('Load the matching imagery before opening this plan.');
  const ring=p.siteBoundary??[],layers=p.hidden??[];
  if(!Array.isArray(ring)||!ring.every(pointValid)||ring.length&&!validRing(ring)||!Array.isArray(layers)||!layers.every(k=>Object.hasOwn(palette,k))||
    !Array.isArray(p.items)||!p.items.every(f=>f&&Object.hasOwn(palette,f.kind)&&Array.isArray(f.points)&&f.points.every(pointValid)&&
      (f.kind==='Security zone'?validRing(f.points):routes.has(f.kind)?lineValid(f.points):f.points.length===1)&&
      typeof f.label==='string'&&typeof f.note==='string'&&(f.speed==null||Number.isFinite(f.speed)&&f.speed>0)&&
      (f.dwell==null||Number.isFinite(f.dwell)&&f.dwell>=0)&&/^#[a-f0-9]{6}$/i.test(f.colour)&&Number.isFinite(f.bearing)&&Number.isFinite(f.range)&&f.range>=0&&Number.isFinite(f.fov)&&f.fov>=1&&f.fov<=360))throw Error('Plan contains invalid geometry or asset properties.');
  if(localImage&&p.metresPerPixel!=null&&!(Number.isFinite(p.metresPerPixel)&&p.metresPerPixel>0))throw Error('Invalid reference scale in plan.');
  if(localImage){metresPerPixel=p.metresPerPixel??null;geoFit=p.geoFit&&['a','b','e','n'].every(k=>Number.isFinite(p.geoFit[k]))&&Math.hypot(p.geoFit.a,p.geoFit.b)>0?p.geoFit:null;controlsGeo=Array.isArray(p.controlsGeo)?p.controlsGeo.filter(c=>pointValid(c.p)&&pointValid(c.g)):[];calibration=geoFit?'Indicative coordinate calibration':metresPerPixel?'Manual reference scale only':'Uncalibrated'}
  training=training||p.training===true;
  history=[];future=[];calPoints=[];name.value=typeof p.name==='string'?p.name:'';
  angle=Number.isFinite(p.view?.angle)?p.view.angle:0;zoom=Number.isFinite(p.view?.zoom)?Math.max(1,Math.min(80,p.view.zoom)):1;
  panX=Number.isFinite(p.view?.panX)?p.view.panX:0;panY=Number.isFinite(p.view?.panY)?p.view.panY:0;
  for(const k of Object.keys(counters))delete counters[k];
  for(const [k,v] of Object.entries(p.counters||{}))if(Object.hasOwn(palette,k)&&Number.isSafeInteger(v)&&v>=0)counters[k]=v;
  restorePlan({items:p.items.map(f=>({...f,id:f.id||assetId()})),siteBoundary:ring,hidden:layers});go(4);
 }catch(e){status.textContent=e.message}finally{input.value=''}};
 function patrolMap(route,checks){
  const output=el('canvas','');output.width=1100;output.height=625;
  const frame=[route,...checks.map(row=>row.checkpoint)];
  let view;
  if(localImage){
   const points=frame.flatMap(feature=>feature.points).map(point=>rotatePair(...point,angle));
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
   const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
   const ratio=.72*Math.min(output.width/Math.max(1,right-left),output.height/Math.max(1,bottom-top));
   view={ratio,x:output.width/2-(left+right)*ratio/2,y:output.height/2-(top+bottom)*ratio/2};
   const c=output.getContext('2d');
   c.fillStyle='#0e1d30';c.fillRect(0,0,output.width,output.height);
   c.save();c.translate(view.x,view.y);c.scale(ratio,ratio);c.rotate(angle);c.drawImage(localImage,0,0);c.restore();
  }else{
   view=mapFrame(output,frame,{angle});renderMap(output,[],{projection:view,compass:true});
  }
  const locate=point=>{
   const [x,y]=localImage?rotatePair(...point,angle):orientedPixel(...pixel(point),angle);
   return [x*view.ratio+view.x,y*view.ratio+view.y];
  };
  const c=output.getContext('2d');
  c.beginPath();route.points.forEach((p,i)=>i?c.lineTo(...locate(p)):c.moveTo(...locate(p)));
  c.lineWidth=9;c.strokeStyle='#091320';c.stroke();c.lineWidth=5;c.strokeStyle='#4ade80';c.stroke();
  checks.forEach(({checkpoint},i)=>{
   const [x,y]=locate(checkpoint.points[0]);c.beginPath();c.arc(x,y,13,0,Math.PI*2);
   c.fillStyle='#ffe066';c.fill();c.font='bold 15px system-ui';c.textAlign='center';c.textBaseline='middle';
   c.fillStyle='#091320';c.fillText(i+1,x,y);
  });
  return output.toDataURL('image/png');
 }
 function deploymentReport(){
  if(!ready())return;
  const report=window.open('','_blank');
  if(report){renderDeploymentReport(report);return}
  const dialog=el('dialog','',root);
  dialog.style.cssText='width:min(1100px,95vw);height:90vh;padding:12px;max-width:none';
  dialog.setAttribute('aria-label','Security report preview');
  btn(dialog,'Close preview',()=>dialog.close());
  const frame=el('iframe','',dialog);
  frame.title='Security deployment report';frame.style.cssText='width:100%;height:calc(100% - 48px);border:0;background:white';
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();
  renderDeploymentReport(frame.contentWindow);
 }
 function renderDeploymentReport(report){
  const d=report.document;d.title='TALOS Security Deployment';
  const style=d.createElement('style');
  style.textContent='body{font:14px system-ui;color:#13243a;margin:32px}header{background:#13243a;color:white;padding:20px}table{border-collapse:collapse;width:100%;margin-bottom:20px}th{background:#eaf1f8}td,th{padding:8px;border-bottom:1px solid #ccd5df;text-align:left;vertical-align:top}img{display:block;width:100%;max-height:64vh;object-fit:contain}tr,figure{break-inside:avoid}figure{margin:16px 0}.patrol{break-before:page}.training{font-weight:bold;background:#fff4ce;padding:8px}@media print{button{display:none}thead{display:table-header-group}}';
  d.head.append(style);
  const add=(tag,text,parent=d.body)=>{const node=d.createElement(tag);node.textContent=text;parent.append(node);return node};
  const table=(columns,parent=d.body)=>{
   const node=add('table','',parent),head=add('tr','',add('thead','',node));
   for(const col of columns)add('th',col,head);
   return add('tbody','',node);
  };
  const row=(parent,entries)=>{
   const tr=add('tr','',parent);return entries.map(value=>add('td',value,tr));
  };
  const graphic=(parent,url,caption)=>{
   const figure=add('figure','',parent),image=add('img','',figure);image.src=url;image.alt=caption;add('figcaption',caption,figure);
  };
  const location=(cell,point)=>{
   if(localImage&&!geoFit){cell.textContent='Image coordinates only';return}point=toGrid(point);
   cell.textContent='BNG E '+point[0].toFixed(2)+' N '+point[1].toFixed(2);
   if(typeof window.proj4!=='function'){add('div','GPS conversion unavailable',cell);return}
   let lon,lat;
   try{[lon,lat]=window.proj4('+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.1502,0.247,0.8421,-20.4894 +units=m +no_defs','EPSG:4326',point)}catch{add('div','GPS conversion unavailable',cell);return}
   if(!Number.isFinite(lat)||!Number.isFinite(lon))return;
   const pair=lat.toFixed(6)+','+lon.toFixed(6);
   add('div',pair+' (approx.)',cell);
   const link=add('a','Google Maps',cell);
   link.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(pair);
   link.target='_blank';link.rel='noopener noreferrer';
  };
  const masthead=add('header','');
  add('small','SECURIT GROUP · AERIAL INTELLIGENCE',masthead);add('h1','TALOS Security Deployment',masthead);
  add('h2',name.value||'Security plan');
  if(training)add('p','FICTIONAL TRAINING PLAN — NOT FOR OPERATIONAL USE').className='training';
  add('p',calibration+' · Prepared '+new Date().toLocaleDateString('en-GB'));
  add('button','Print / Save as PDF').onclick=()=>report.print();
  const savedView={selected,zoom,panX,panY,draft,layers:[...hidden]};
  try{
   selected=-1;draft=[];zoom=1;panX=panY=0;hidden.clear();paint();
   graphic(d.body,map.toDataURL('image/png'),'Annotated site overview · all asset layers');
  }finally{
   ({selected,zoom,panX,panY,draft}=savedView);
   for(const layer of savedView.layers)hidden.add(layer);
   paint();
  }
  add('h2','Asset totals by classification');
  const totals=table(['Classification','Assets']);
  for(const kind of [...new Set(items.map(f=>f.kind))].sort())row(totals,[kind,items.filter(f=>f.kind===kind).length]);
  add('h2','Individual asset schedule');
  const assets=table(['Reference / classification','Location or first vertex','Deployment instructions']);
  for(const f of [...items].sort((a,b)=>a.kind.localeCompare(b.kind)||a.label.localeCompare(b.label,undefined,{numeric:true}))){
   const details=f.kind==='Patrol route'?patrolText(f):f.kind==='Checkpoint'?'Patrol: '+(assignedRoute(f)?.label||'Unassigned'):
    cameraKinds.has(f.kind)?'Direction '+Math.round(f.bearing)+'° · FOV '+f.fov+'° · '+(hasScale()?'range '+f.range+' m':'range unavailable'):'';
   const [,cell]=row(assets,[f.label+' — '+f.kind,'',[details,f.note].filter(Boolean).join(' · ')]);
   location(cell,f.points[0]);
  }
  for(const route of items.filter(f=>f.kind==='Patrol route')){
   const section=add('section','');section.className='patrol';
   const checks=orderedChecks(route),closed=samePoint(route.points[0],route.points.at(-1));
   add('h2',route.label+' · '+(closed?'Closed patrol':'Open patrol'),section);
   add('p',patrolText(route)+' · '+(route.speed??3)+' km/h · '+(route.dwell??30)+' s per inspection',section);
   if(route.note)add('p',route.note,section);
   graphic(section,patrolMap(route,checks),'Patrol route and numbered checkpoints in travel order');
   const schedule=table(['Order','Checkpoint','Distance along route','Location','Instructions'],section);
   checks.forEach(({checkpoint,along},i)=>{
    const cells=row(schedule,[i+1,checkpoint.label,hasScale()?(along*metric()).toFixed(1)+' m':'Unavailable','',checkpoint.note]);
    location(cells[3],checkpoint.points[0]);
   });
  }
  const orphaned=items.filter(f=>f.kind==='Checkpoint'&&!assignedRoute(f));
  if(orphaned.length)add('p','Unassigned checkpoints: '+orphaned.map(f=>f.label).join(', '));
  add('h2','Planning limitations');
  add('p','Coverage is indicative. It does not model terrain, obstructions or detection. Patrol times assume the selected speed plus checkpoint inspection time.');
  add('p','Latitude and longitude use an approximate OSGB36 transformation. Use the British National Grid coordinates for the plan and validate any deployment positions on site.');
 }
 const reportButton=btn(top,'Security PDF report',deploymentReport);
 btn(top,'PNG',()=>{if(!ready())return;map.toBlob(b=>{if(b)download('TALOS-security-plan.png',b)})});btn(top,'Exit',()=>{if(!(items.length||siteBoundary.length)||confirm('Exit security planning? Save your JSON first.'))location.href=location.pathname});
 map.onwheel=e=>{
  if(!projection)return;e.preventDefault();
  const x=e.offsetX,y=e.offsetY,old=zoom;
  zoom=Math.max(1,Math.min(80,zoom*Math.exp(-e.deltaY*.002)));
  panX=(panX+map.width/2-x)*zoom/old+x-map.width/2;
  panY=(panY+map.height/2-y)*zoom/old+y-map.height/2;paint();
 };
 map.onpointerdown=e=>{
  if(!projection||e.button!==0)return;
  const x=e.offsetX,y=e.offsetY;
  const vertex=step===2?siteBoundary.findIndex(p=>Math.hypot(at(p)[0]-x,at(p)[1]-y)<12):-1;
  const f=items[selected],editing=step===3&&f&&!hidden.has(f.kind);
  const rotating=editing&&cameraKinds.has(f.kind)&&Math.hypot(handle(f)[0]-x,handle(f)[1]-y)<14;
  const moving=editing&&f.points.length===1&&Math.hypot(at(f.points[0])[0]-x,at(f.points[0])[1]-y)<12;
  drag={x,y,px:panX,py:panY,moved:false,vertex,rotating,moving,saved:false};
  map.setPointerCapture(e.pointerId);
 };
 map.onpointermove=e=>{
  if(!drag)return;
  const x=e.offsetX,y=e.offsetY;
  if(Math.hypot(x-drag.x,y-drag.y)>4)drag.moved=true;
  if(drag.moved&&(drag.rotating||drag.moving)){if(!drag.saved){snap();drag.saved=true}const f=items[selected];if(drag.moving&&!drag.rotating){const point=from(x,y);if(inside(point))f.points=[point];paint();return}const p=at(f.points[0]);f.bearing=(Math.atan2(x-p[0],-(y-p[1]))*180/Math.PI-angle*180/Math.PI+720)%360;bearing.value=Math.round(f.bearing);paint();return}if(drag.moved&&drag.vertex<0){panX=drag.px+x-drag.x;panY=drag.py+y-drag.y;paint()}
 };
 map.onpointercancel=()=>{if(drag?.saved)restorePlan(JSON.parse(history.pop()));drag=null};
 map.onpointerup=e=>{
  const d=drag;drag=null;if(!projection||!d)return;
  const x=e.offsetX,y=e.offsetY,p=from(x,y);
  if(d.moved&&(d.rotating||d.moving)){refresh();return}if(d.moved){
   if(d.vertex>=0&&inside(p)){
    const changed=siteBoundary.map((v,i)=>i===d.vertex?p:v);
    if(changed.length<3||validRing(changed)){snap();siteBoundary=changed;paint()}
    else status.textContent='That edit would create an invalid boundary.';
   }
   return;
  }
  if(step===1&&localImage&&mode==='place'&&inside(p)){
   pendingGeo=p;coord.value='';coord.focus();status.textContent='Paste latitude, longitude for the selected point, then Add control point.';calPoints=[...controlsGeo.map(c=>c.p),p];paint();return;
  }
  if(step===2&&mode==='place'&&inside(p)){
   if(d.vertex===0&&siteBoundary.length>=3){next.click();return}
   if(d.vertex>=0)return;
   snap();siteBoundary.push(p);paint();return;
  }
  if(step===3&&mode==='place'&&inside(p)){const hit=items.findLastIndex(f=>!hidden.has(f.kind)&&f.points.length===1&&Math.hypot(at(f.points[0])[0]-x,at(f.points[0])[1]-y)<12);if(hit>=0&&!draft.length){selectAsset(hit);return}if(routes.has(kind.value)){if(kind.value==='Patrol route'&&draft.length>=3&&Math.hypot(at(draft[0])[0]-x,at(draft[0])[1]-y)<12){add([...draft,draft[0]]);return}if(!draft.length||!samePoint(p,draft.at(-1)))draft.push(p);refresh()}else add([p]);return}
  if((step===3||step===4)&&mode==='select'){
   const i=items.findLastIndex(f=>!hidden.has(f.kind)&&f.points.some((vertex,j)=>{
    const a=at(vertex);
    if(Math.hypot(a[0]-x,a[1]-y)<12)return true;
    const following=f.points[j+1]||(f.kind==='Security zone'?f.points[0]:null);
    if(!following)return false;
    const b=at(following),dx=b[0]-a[0],dy=b[1]-a[1];
    const squared=dx*dx+dy*dy;
    const t=squared?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/squared)):0;
    return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)<8;
   }));
   if(i>=0)selectAsset(i);
  }
 };

 const calibrationBanner=el('div','',root);calibrationBanner.style.cssText='padding:16px;border-radius:10px;font-weight:bold;font-size:18px';root.insertBefore(calibrationBanner,body);const panel=el('div','',root);root.insertBefore(panel,body);panel.style.cssText='background:#13243a;padding:14px;border-radius:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap';
 panel.append(reportButton);
 const local=el('input','',panel);local.type='file';local.accept='.tif,.tiff,.jpg,.jpeg,.png';local.hidden=true;
 const openLocal=btn(panel,'Load local imagery',()=>local.click());
 async function loadSource(work){
  if(loading)return;
  if(ready()&&(items.length||siteBoundary.length)&&!confirm('Replace the current plan? Save your JSON first.'))return;
  loading=true;demo.disabled=openLocal.disabled=true;
  const previous={meta,raster,activeMapImage,fingerprint};
  try{
   const source=await work();
   localImage?.close();localImage=source.image??null;sourceId=source.id??null;training=source.training??false;
   calibration=localImage?'Uncalibrated':'GeoTIFF georeferenced';
   const direction=localImage?'Indicative direction (degrees from image up)':'Indicative direction (degrees from grid north)';
   bearing.setAttribute('aria-label',direction);bearing.previousElementSibling.textContent=direction;metresPerPixel=null;geoFit=null;controlsGeo=[];pendingGeo=null;calPoints=[];
   angle=panX=panY=0;zoom=1;projection=null;reached=0;history=[];future=[];
   for(const k of Object.keys(counters))delete counters[k];
   restorePlan({items:[],siteBoundary:[],hidden:[]});go(1);
  }catch(e){({meta,raster,activeMapImage,fingerprint}=previous);projection=null;paint();status.textContent=e.message}
  finally{loading=false;demo.disabled=openLocal.disabled=false}
 }
 const demo=btn(panel,'Head Office demo',()=>loadSource(async()=>{
  status.textContent='Loading demo…';const previous=meta;
  demoLaunch.click();while(busy)await new Promise(r=>setTimeout(r,100));
  if(meta===previous||!meta||qa.conflict||!qa.hostedDemo)throw Error(message.textContent||'Demo georeferencing unavailable.');
  return {training:true,id:fingerprint};
 }));
 const next=btn(panel,'Continue',()=>{
  if(step===1&&!hasScale())return status.textContent='Calibrate or choose Skip calibration.';
  if(step===2&&!validRing(siteBoundary))return status.textContent='Draw a boundary with at least three distinct vertices and no crossing edges, or skip it.';
  if(step===2){let best=0,edge=0;for(let i=0;i<siteBoundary.length;i++){const a=localImage?siteBoundary[i]:pixel(siteBoundary[i]),b=localImage?siteBoundary[(i+1)%siteBoundary.length]:pixel(siteBoundary[(i+1)%siteBoundary.length]);const d=Math.hypot(b[0]-a[0],b[1]-a[1]);if(d>best){best=d;edge=Math.atan2(b[1]-a[1],b[0]-a[0])}}angle=(((-edge+Math.PI/2)%Math.PI)+Math.PI)%Math.PI-Math.PI/2;zoom=1;panX=panY=0;go(3);requestAnimationFrame(()=>{paint();if(!projection)return;const pts=siteBoundary.map(at),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);zoom=Math.max(1,Math.min(80,.85*Math.min(map.width/Math.max(1,w),map.height/Math.max(1,h))));panX=(map.width/2-(Math.max(...xs)+Math.min(...xs))/2)*zoom;panY=(map.height/2-(Math.max(...ys)+Math.min(...ys))/2)*zoom;paint()});return}go(Math.min(5,step+1));
 });
 const skip=btn(panel,'Skip',()=>{
  if(step===1){calibration='Uncalibrated';metresPerPixel=null;geoFit=null;controlsGeo=[];pendingGeo=null;calPoints=[]}
  if(step===2&&siteBoundary.length){snap();siteBoundary=[]}
  go(step+1);
 });
 const maps=btn(panel,'Open Google Maps',()=>window.open('https://maps.google.com','_blank','noopener'));
 const coord=el('input','',panel);coord.placeholder='Latitude, longitude';coord.setAttribute('aria-label','Google Maps coordinates');const addControl=btn(panel,'Add control point',()=>{const v=coord.value.trim().split(/[ ,]+/).map(Number);if(!pendingGeo||v.length!==2||!v.every(Number.isFinite)||Math.abs(v[0])>90||Math.abs(v[1])>180||typeof window.proj4!=='function')return status.textContent='Select an image point and enter valid latitude, longitude.';if(controlsGeo.some(c=>Math.hypot(c.p[0]-pendingGeo[0],c.p[1]-pendingGeo[1])<1))return status.textContent='Choose a different image point.';const g=window.proj4('EPSG:4326',bngDef,[v[1],v[0]]);if(!g.every(Number.isFinite))return;controlsGeo.push({p:pendingGeo,g});pendingGeo=null;calPoints=controlsGeo.map(c=>c.p);coord.value='';status.textContent=controlsGeo.length+' control points recorded. Minimum 2; recommended 4.';paint()});const removeControl=btn(panel,'Remove last point',()=>{controlsGeo.pop();pendingGeo=null;calPoints=controlsGeo.map(c=>c.p);status.textContent=controlsGeo.length+' control points recorded.';paint()});const applyGeo=btn(panel,'Calculate coordinate calibration',()=>{if(controlsGeo.length<2)return status.textContent='Add at least two coordinate control points.';const n=controlsGeo.length,mean=k=>controlsGeo.reduce((s,c)=>s+k(c),0)/n,x=mean(c=>c.p[0]),y=mean(c=>c.p[1]),e=mean(c=>c.g[0]),north=mean(c=>c.g[1]);let den=0,a=0,b=0;for(const c of controlsGeo){const u=c.p[0]-x,v=c.p[1]-y,E=c.g[0]-e,N=c.g[1]-north;den+=u*u+v*v;a+=u*E-v*N;b-=v*E+u*N}a/=den;b/=den;const scale=Math.hypot(a,b);if(!Number.isFinite(scale)||scale<=0)return status.textContent='Invalid control geometry.';const fit={a,b,e:e-a*x+b*y,n:north+b*x+a*y};const rms=Math.sqrt(mean(c=>(fit.e+a*c.p[0]-b*c.p[1]-c.g[0])**2+(fit.n-b*c.p[0]-a*c.p[1]-c.g[1])**2));if(!confirm('Indicative calibration: '+n+' points, '+scale.toFixed(4)+' m/pixel, fit RMS '+rms.toFixed(2)+' m. '+(n===2?'Two points cannot independently verify accuracy. ':'Residuals are not independent accuracy checks. ')+'Accept?'))return;geoFit=fit;metresPerPixel=scale;calibration='Indicative coordinate calibration ('+n+' points; RMS '+rms.toFixed(2)+' m)';calPoints=[];go(2)});const distance=el('input','',panel);distance.type='number';distance.min='0';distance.placeholder='Reference distance (m)';distance.setAttribute('aria-label','Reference distance (m)');
 const calibrate=btn(panel,'Apply reference distance',()=>{
  const d=Number(distance.value),pixels=length(calPoints);
  if(calPoints.length!==2||!Number.isFinite(d)||d<=0||!pixels||!Number.isFinite(d/pixels))return status.textContent='Select two distinct image points and enter a positive reference distance.';
  geoFit=null;metresPerPixel=d/pixels;calibration='Manual reference scale only';calPoints=[];go(2);
 });
 const clear=btn(panel,'Clear boundary',()=>{if(siteBoundary.length){snap();siteBoundary=[];paint()}});
 let reached=0;
 function go(n){
  if(n>0&&!ready())return;
  if(draft.length&&!confirm('Discard the unfinished drawing?'))return;
  draft=[];step=n;reached=Math.max(reached,n);mode=n<=3?'place':'select';
  steps.replaceChildren();stepNames.forEach((t,i)=>{
   const e=btn(steps,(i+1)+'. '+t,()=>go(i));e.disabled=i>reached;e.style.cssText='flex:1;background:'+(i===n?'#28598a':'#13243a');
   if(i===n)e.setAttribute('aria-current','step');
  });
  openLocal.hidden=demo.hidden=n!==0;next.hidden=n===0||n===5;
  skip.hidden=!(n===1&&localImage||n===2);skip.textContent=n===1?'Skip calibration':'Skip boundary';
  maps.hidden=distance.hidden=calibrate.hidden=coord.hidden=addControl.hidden=removeControl.hidden=applyGeo.hidden=!(n===1&&localImage);clear.hidden=n!==2;
  reportButton.hidden=n<4;placeTool.hidden=n!==3;selectTool.hidden=n<1||n>4;side.style.display=n===3||n===4?'block':'none';calibrationBanner.hidden=n!==1;calibrationBanner.style.background=localImage?'#493a16':'#123c31';calibrationBanner.textContent=localImage?'Calibration required — establish a reference distance or skip.':'Georeferenced GeoTIFF detected — scale and coordinates loaded. No manual calibration required.';
  status.textContent=['Choose local GeoTIFF, JPG or PNG, or load the Head Office demo.',localImage?'Select image points and paste Google Maps coordinates (minimum two, ideally four), or use reference distance only.':'GeoTIFF georeferencing loaded. Confirm the source and continue.','Click around the operational boundary. Drag a vertex to edit it, or click the first vertex to close.','Choose a security tool and place assets. Finish multi-point shapes using Finish route.','Review, edit or hide assets and save your editable JSON.','Open the Security PDF report, then choose Print / Save as PDF. You can also export an annotated PNG or save the editable JSON.'][n]+(n>=2?' · '+calibration:'');
  refresh();
 }
 local.onchange=async()=>{
  const f=local.files[0];local.value='';if(!f)return;
  await loadSource(async()=>{
   status.textContent='Loading '+f.name;
   const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');
   if(!/\.tiff?$/i.test(f.name))return {id,image:await createImageBitmap(f)};
   const previous=meta;assign('tiff',f);await $('tiff').onchange();
   if(meta===previous||!meta||qa.conflict)throw Error('GeoTIFF georeferencing unavailable: '+$('status').textContent);
   return {id};
  });
 };
 document.addEventListener('keydown',e=>{if(e.target?.closest?.('input,textarea,select,[contenteditable=true]')||e.isComposing)return;const k=e.key.toLowerCase();if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();(e.shiftKey?redoTool:undoTool).click();return}if((e.ctrlKey||e.metaKey)&&k==='y'){e.preventDefault();redoTool.click();return}if(e.ctrlKey||e.metaKey||e.altKey)return;if(k==='backspace'||k==='delete'){e.preventDefault();if(draft.length){draft.pop();refresh()}else if(step===2&&siteBoundary.length){snap();siteBoundary.pop();refresh()}else if(step===3||step===4){if(selected>=0)deleteAsset.click();else if(items.length){snap();items.pop();refresh()}}}else if(k==='escape'){e.preventDefault();draft=[];selected=-1;label.value='';note.value='';refresh()}else if(k==='enter'&&step===3&&draft.length){e.preventDefault();finishRoute.click()}});go(0);new ResizeObserver(paint).observe(map);
}
if(!academyMode&&new URLSearchParams(location.search).get('mode')==='security'){startSecurityPlanner()}else if(!academyMode&&new URLSearchParams(location.search).get('mode')==='showcase'){window.startTalosShowcase()}else if(!academyMode){
 const welcome=el('dialog','',document.body);welcome.className='talos-entry';
 const brand=el('div','TALOS',welcome);brand.className='entry-brand';el('span','LAND SURVEY',brand);el('small','SECURIT GROUP · AERIAL INTELLIGENCE',brand);
 el('h1','Welcome to your survey workspace',welcome);el('p','How would you like to get started?',welcome);
 entryCard(welcome,'▶','Showcase','Watch an automated survey demonstration.','#519df1',()=>window.open(location.pathname+'?mode=showcase','_blank','noopener'));
 entryCard(welcome,'✦','Training','Learn through guided practical exercises.','#fbbf24',()=>window.open(location.pathname+'?mode=academy','_blank','noopener'));
 entryCard(welcome,'◇','Demo','Explore and practise independently.','#a78bfa',()=>{welcome.close();modal.showModal();demoLaunch.click()});
 entryCard(welcome,'▣','Load / New GIS Project','Start or resume a land survey.','#4ade80',()=>{welcome.close();modal.showModal();folder.click()});
 entryCard(welcome,'◆','Load / New Security Project','Start or resume a security design.','#519df1',()=>window.open(location.pathname+'?mode=security','_blank','noopener'));
 welcome.showModal();
}
})();
