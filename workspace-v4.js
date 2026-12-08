
(()=>{'use strict';
let qa={},files={},fingerprint='',approval=null,busy=false,undoStack=[],redoStack=[],gesture=null;
const el=(tag,txt,parent)=>{let e=document.createElement(tag);if(txt)e.textContent=txt;if(parent)parent.append(e);return e};
const btn=(parent,label,fn)=>{let b=el('button',label,parent);b.type='button';b.onclick=fn;return b};
const css=el('style','',document.head);css.textContent='dialog{background:#102030;color:#edf6ff;border:1px solid #50657e;border-radius:12px;padding:24px;width:min(560px,92vw)}dialog::backdrop{background:#000b}#ready{float:right;padding:10px;border-radius:6px;font-weight:bold}#properties{padding:10px;border:1px solid #50657e;border-radius:8px}#mapTools button.active{background:#26759b}#mapReadout{bottom:90px}#packageSummary{white-space:pre-wrap} @media print{#ready,#mapReadout,dialog{display:none!important}}';
document.querySelector('header small').textContent='SECURIT GROUP · AERIAL INTELLIGENCE · V0.3';
const ready=el('span','Not set',document.querySelector('header'));ready.id='ready';ready.style.position='absolute';ready.style.right='24px';ready.style.top='18px';
const aside=document.querySelector('aside'),advanced=el('details','',aside);el('summary','Advanced / survey QA',advanced);advanced.append(panel,control,$('status'));const packageSummary=el('p','No package loaded',advanced);packageSummary.id='packageSummary';
const modal=el('dialog','',document.body);el('h2','Open a land survey',modal);el('p','Choose the folder supplied by the survey team. Include the GeoTIFF, matching TFW, Emlid CSV and DroneDeploy PDF. To resume, include your saved TALOS project.',modal);
const folder=el('input','',modal);folder.type='file';folder.multiple=true;folder.setAttribute('webkitdirectory','');const message=el('p','Select a survey folder to begin.',modal);btn(modal,'Close / manual import',()=>modal.close());const open=btn(aside,'Open survey folder / resume',()=>{folder.value='';modal.showModal()});aside.prepend(open);
const properties=el('section','',aside);properties.id='properties';aside.prepend(properties);
const snapshot=()=>JSON.stringify({features,hiddenKinds:[...hiddenKinds]});
function remember(){undoStack.push(snapshot());if(undoStack.length>100)undoStack.shift();redoStack=[]}
function restore(stack,other){
  if(!stack.length)return;
  other.push(snapshot());
  const state=JSON.parse(stack.pop());
  features=state.features;
  hiddenKinds.clear();
  for(const kind of state.hiddenKinds)hiddenKinds.add(kind);
  selected=-1; draft=[]; cancelTrace(); schedule(); draw(); props();
}
function resetWorkspace(){
  selected=-1; draft=[]; hiddenKinds.clear(); undoStack=[]; redoStack=[];
  hover=null; gesture=null; verifyPoint=null; checks=[]; cancelTrace();
  savedState=snapshot(); schedule(); draw(); props();
}
function norm(s){return String(s).trim().toLowerCase().replace(/[\s_-]*checkpoint$/i,'').trim()}
function parseReport(s){const get=re=>s.match(re)?.[1]?.trim()??null;const num=re=>{let v=get(re);return v===null?null:Number(v.replace(/,/g,''))};return {site:get(/Project Name\s+(.+?)(?=\s+Photogrammetry Engine)/i),capture:get(/Date Of Capture\s+([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/i),processed:get(/Date Processed\s+([A-Za-z]{3}\s+\d{1,2},\s+\d{4})/i),mode:get(/Processing Mode\s+(\w+)/i),sensor:get(/Image Sensors\s+(.+?)(?=\s+Average GPS Trust)/i),gsd:num(/GSD Orthomosaic\s*(?:\(GSD DEM\))?\s*([\d.]+)\s*cm/i),gcpRms:num(/Mean GCP RMS Error\s*([\d.]+)\s*cm/i),checkpointRms:num(/Mean Checkpoint RMS Error\s*([\d.]+)\s*cm/i),gcpCount:num(/GCP count\s*(\d+)\s*\//i),coverage:num(/Area Bounds\s*\(Coverage\)\s*[\d,.]+\s*m[²2]\s*\(([\d.]+)%/i),aligned:num(/Images Uploaded\s*\(Aligned %\)\s*\d+\s*\(([\d.]+)%/i),text:s}}
async function pdfText(file){const lib=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';const doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise;let out=[];for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),t=await p.getTextContent();out.push(t.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join(''))}return out.join('\n')}
async function hash(f){if(!crypto.subtle)throw Error('Secure browser context required for file verification');return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('')}
function readiness(){let state=!meta?'Not set':qa.conflict?'Alignment conflict':qa.training?'TRAINING DATA — NOT FOR COMMERCIAL USE':approval&&fingerprint&&approval.fingerprint===fingerprint&&qa.tfw==='Agrees'?'Approved — ready to survey':'Alignment / accuracy review required';ready.textContent=state;ready.style.background=!meta||qa.conflict?'#922f35':state.startsWith('Approved')?'#17663c':'#805b12';packageSummary.textContent=Object.entries(qa).filter(([k])=>k!=='report').map(([k,v])=>k+': '+v).join('\n');if(qa.report)packageSummary.textContent+='\n'+Object.entries(qa.report).filter(([k])=>k!=='text').map(([k,v])=>k+': '+(v??'Not reported')).join('\n')}
function assign(id,f){let d=new DataTransfer();d.items.add(f);$(id).files=d.files}
const originalTiff=$('tiff').onchange,originalCsv=$('csv').onchange;
$('tiff').onchange=async()=>{
  const prior=meta;
  const file=$('tiff').files[0];
  await originalTiff();
  if(meta!==prior){
    const loaded=meta;
    qa={}; approval=null; fingerprint='';
    resetWorkspace();
    try{
      const tiff=await hash(file);
      if(meta===loaded)fingerprint=JSON.stringify({tiff});
    }catch(error){if(meta===loaded)qa.fingerprintError=error.message}
  }
  readiness();
};
$('tfw').onchange=async()=>{approval=null;try{if(!meta)throw Error('Load a tagged BNG GeoTIFF first');let a=(await $('tfw').files[0].text()).trim().split(/\s+/).map(Number);if(a.length!==6||!a.every(Number.isFinite))throw Error('Invalid world file');let delta=Math.max(Math.abs(a[4]-a[0]/2-meta.x),Math.abs(a[5]-a[3]/2-meta.y),Math.abs(a[0]-meta.dx)*meta.w,Math.abs(a[3]-meta.dy)*meta.h,Math.abs(a[1])*meta.w,Math.abs(a[2])*meta.h);qa.tfw=delta<=0.001?'Agrees':'Disagrees';qa.conflict=delta>0.001}catch(e){qa.tfw=e.message;qa.conflict=true}readiness()};
folder.onchange=async()=>{if(busy)return;busy=true;approval=null;qa={};fingerprint='';try{let list=[...folder.files].filter(f=>f.webkitRelativePath.split('/').length===2);const one=(re,required)=>{let a=list.filter(f=>re.test(f.name));if(a.length>1||required&&!a.length)throw Error('Expected exactly one '+re+' file in the main folder');return a[0]};files={tiff:one(/\.tiff?$/i,true),tfw:one(/\.tfw$/i,false),csv:one(/\.csv$/i,false),pdf:one(/\.pdf$/i,false)};message.textContent='Loading map…';const previousMap=meta;assign('tiff',files.tiff);await $('tiff').onchange();if(meta===previousMap||!meta||meta.file!==files.tiff.name||!fingerprint)throw Error('Map could not be loaded');if(files.tfw){assign('tfw',files.tfw);await $('tfw').onchange()}else qa.tfw='Not supplied';if(files.csv){assign('csv',files.csv);await originalCsv();qa.control=gcps.length+' points; CRS requires survey team confirmation'}if(files.pdf){message.textContent='Reading processing report…';try{qa.report=parseReport(await pdfText(files.pdf));if(qa.report.site)$('site').value=qa.report.site;if(qa.report.capture){let d=new Date(qa.report.capture+' UTC');if(!isNaN(d))$('date').value=d.toISOString().slice(0,10)}for(let g of gcps){let escaped=g.id.replace(/[.*+?^$()|[\]\\]/g,'\\$&');if(new RegExp('(?:^|\\s)'+escaped+'[\\s_-]*checkpoint(?:\\s|$)','i').test(qa.report.text))g.status='Checkpoint'}controls();qa.reportMatch='Survey team must confirm exact processing revision'}catch(e){qa.reportError=e.message}}else qa.reportError='No report supplied';message.textContent='Verifying source files…';let hashes={};for(let [k,f] of Object.entries(files))if(f)hashes[k]=await hash(f);fingerprint=JSON.stringify(hashes);let manifest=list.find(f=>/^Survey_Info\.json$/i.test(f.name));if(manifest){let a=JSON.parse(await manifest.text());if(a.fingerprint===fingerprint&&a.approved===true&&a.reviewer&&a.tolerance>0&&a.horizontalRMSE<=a.tolerance)approval=a;else qa.approval='Manifest mismatch or invalid approval'}let saved=list.filter(f=>/\.talos\.json$/i.test(f.name));if(saved.length===1&&confirm('Resume saved project?'))await resume(saved[0]);else if(saved.length>1)qa.resume='Multiple saved projects; choose manually';readiness();draw();modal.close()}catch(e){qa.conflict=true;message.textContent=e.message;readiness()}finally{busy=false}};
btn(advanced,'Prepare approval manifest',()=>{if(!fingerprint||qa.conflict||qa.tfw!=='Agrees'||!qa.report||!files.csv)return alert('Load and verify the complete survey package first.');let reviewer=prompt('Survey team reviewer name');if(!reviewer)return;let tolerance=Number(prompt('Agreed horizontal RMSE tolerance (cm)'));let horizontalRMSE=Number(prompt('Independently verified horizontal RMSE (cm); do not enter 3D RMS'));if(!(tolerance>0&&horizontalRMSE>0&&horizontalRMSE<=tolerance))return alert('Accuracy not accepted.');if(!confirm('Confirm exact report revision, BNG control, independent checkpoint suitability and map alignment?'))return;approval={approved:true,reviewer,tolerance,horizontalRMSE,fingerprint,date:new Date().toISOString()};download('Survey_Info.json',new Blob([JSON.stringify(approval,null,2)],{type:'application/json'}));readiness()});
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
const prevDraw=draw;draw=function(clean=false){prevDraw(clean);if(clean||!meta)return;for(let f of features){let p=screen(f.points[0]);ctx.font='bold 13px system-ui';ctx.strokeStyle='#000';ctx.lineWidth=4;let label=(f.name||f.kind)+' · '+measure(f).toFixed(1)+(f.type==='area'?' m²':' m');ctx.strokeText(label,p[0]+8,p[1]+16);ctx.fillStyle='white';ctx.fillText(label,p[0]+8,p[1]+16)}let f=features[selected];if(f&&!f.locked)for(let p of featureRings(f).flat()){let [x,y]=screen(p);ctx.fillStyle='white';ctx.strokeStyle=f.color;ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();ctx.stroke()}};
function mode(m){cancelTrace();hover=null;$('mode').value=m;draft=[];selected=-1;for(let b of tools.querySelectorAll('button'))b.classList.toggle('active',b.dataset.mode===m);draw();props()}
tools.replaceChildren();for(let [label,m] of [['Move map','pan'],['Draw area','area'],['Measure line','line'],['Point','point'],['Select / edit','edit']]){let b=btn(tools,label,()=>mode(m));b.dataset.mode=m}btn(tools,'Undo',()=>draft.length?(draft.pop(),draw()):restore(undoStack,redoStack));btn(tools,'Redo',()=>{if(!draft.length)restore(redoStack,undoStack)});btn(tools,'Finish drawing',()=>finish());btn(tools,'Fit map',fit);
const oldFinish=finish;finish=function(){if(!meta||qa.conflict)return;const type=$('mode').value;
  if(!['area','line','point'].includes(type)||!validPoints(draft,type))return;
  if(type==='area'&&!validRing(draft)){showHint('Add three distinct vertices enclosing an area.');return}
  if(type==='area'&&samePoint(draft[0],draft.at(-1)))draft.pop();remember();oldFinish();selected=features.length-1;mode('edit');selected=features.length-1;draw();props()};$('finish').onclick=finish;
$('save').onclick=()=>{if(!meta||!fingerprint||qa.conflict)return alert('Load a verified GeoTIFF and resolve any alignment conflict first.');download(($('site').value||'survey').replace(/[^\w -]/g,'_')+'.talos.json',new Blob([JSON.stringify({version:3,fingerprint,meta,features,gcps,hiddenKinds:[...hiddenKinds],site:$('site').value,operator:$('operator').value,date:$('date').value,view:{scale,ox,oy}},null,2)],{type:'application/json'}))};
async function resume(file){let p=JSON.parse(await file.text());if(p.version!==3||!fingerprint||p.fingerprint!==fingerprint)throw Error('Saved project does not match this survey package');if(p.hiddenKinds!==undefined&&(!Array.isArray(p.hiddenKinds)||!p.hiddenKinds.every(k=>typeof k==='string')))throw Error('Invalid project layers');if(!Array.isArray(p.features)||!p.features.every(f=>f&&['area','line','point'].includes(f.type)&&typeof f.kind==='string'&&/^#[0-9a-f]{6}$/i.test(f.color)&&validFeature(f)&&validHolePlacement(f)))throw Error('Invalid project geometry');
  if(!Array.isArray(p.gcps)||!p.gcps.every(g=>g&&typeof g.id==='string'&&validPoints([g.p],'point')))throw Error('Invalid project control points');
  features=p.features; gcps=p.gcps; resetWorkspace();
  for(const kind of p.hiddenKinds||[])hiddenKinds.add(kind);
  savedState=snapshot();for(let k of ['site','operator','date'])$(k).value=p[k]||'';if(p.view&&[p.view.scale,p.view.ox,p.view.oy].every(Number.isFinite)&&p.view.scale>0){({scale,ox,oy}=p.view)}selected=-1;draft=[];schedule();draw();props()}
$('project').onchange=async()=>{try{await resume($('project').files[0])}catch(e){alert(e.message)}};
$('report').onclick=()=>{if(!meta||qa.conflict)return alert('Resolve map alignment first.');fit();let p=el('p','Site: '+$('site').value+' | Operator: '+$('operator').value+' | '+$('date').value+' | '+ready.textContent);$('schedule').prepend(p);window.print();p.remove()};

const library=[['Total site extent','#ef4444'],['Operational / occupied land','#f97316'],['Client-supplied ownership boundary','#e2e8f0'],['Main building footprint','#2563eb'],['Ancillary building','#60a5fa'],['Temporary structure','#818cf8'],['Other permanent structure','#6366f1'],['Footpaths and pedestrian areas','#cbd5e1'],['Service yards and loading areas','#b45309'],['General hardstanding','#f59e0b'],['Unsurfaced tracks','#a16207'],['Maintained grassland','#4ade80'],['Rough grassland','#84cc16'],['Woodland','#166534'],['Scrub and vegetation','#65a30d'],['Formal gardens and planting','#a3e635'],['Agricultural land','#ca8a04'],['Bare ground','#a8a29e'],['Natural grass sports pitch','#10b981'],['Artificial sports pitch','#14b8a6'],['Playground','#fb923c'],['Outdoor courts','#f43f5e'],['Other recreational land','#2dd4bf'],['Standing water','#0ea5e9'],['Watercourse','#38bdf8'],['Drainage / attenuation basin','#0891b2'],['Wetland','#155e75'],['Cemetery and burial grounds','#7c3aed'],['Memorial gardens','#c084fc'],['Utilities and infrastructure','#eab308'],['Vacant or unused land','#78716c'],['Construction / development land','#b91c1c'],['Unclassified / requires review','#9ca3af'],['Hedge','#65a30d'],['Kerb','#cbd5e1'],['Drainage channel','#0891b2'],['Retaining wall','#a16207'],['Road centreline','#64748b'],['General distance','#ffffff']];
for(const [k,c] of library){if(!kinds.includes(k)){kinds.push(k);colors.push(c);$('kind').add(new Option(k,k))}}
const hiddenKinds=new Set();let snapping=true,verifyPoint=null,checks=[],savedState='',recon=null;
const layers=el('details','',aside);el('summary','Survey layers',layers);const layerRows=el('div','',layers);aside.insertBefore(layers,advanced);
function visible(f){return !f.hidden&&!hiddenKinds.has(f.kind)}
function refreshLayers(){layerRows.replaceChildren();for(const k of new Set(features.map(f=>f.kind))){let l=el('label','',layerRows),c=el('input','',l);c.type='checkbox';c.checked=!hiddenKinds.has(k);c.onchange=()=>{remember();c.checked?hiddenKinds.delete(k):hiddenKinds.add(k);selected=-1;props();draw()};l.append(' '+k)}}
const oldProps=props;props=function(){oldProps();let f=features[selected];if(!f)return;let l=el('label','Surface material',properties),s=el('select','',l);for(let k of ['Not specified','Asphalt / tarmac','Concrete','Block paving','Gravel / aggregate','Natural grass','Artificial grass','Rubberised surface','Bare earth','Water','Mixed surface','Unknown'])s.add(new Option(k,k));s.value=f.surface||'Not specified';s.disabled=!!f.locked;s.onchange=()=>{remember();f.surface=s.value;schedule()};btn(properties,f.locked?'Unlock feature':'Lock feature',()=>{remember();f.locked=!f.locked;props();schedule();draw()});btn(properties,'Hide feature',()=>{remember();f.hidden=true;selected=-1;props();schedule();draw()})};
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
function validRing(ring){return validPoints(ring,'area')&&gridMeasure({type:'area',points:ring})>0}
function validFeature(f){
  if(!validPoints(f.points,f.type))return false;
  if(f.holes===undefined)return true;
  return f.type==='area'&&Array.isArray(f.holes)&&f.holes.every(validRing)&&validRing(f.points)&&measure(f)>0;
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
function reconcile(){reconciliation.replaceChildren();el('h2','Land reconciliation',reconciliation);recon=null;if(!window.polygonClipping){el('p','Geometry library unavailable — reconciliation not verified.',reconciliation);return}try{let pc=window.polygonClipping,b=features.filter(f=>f.type==='area'&&boundaryKinds.has(f.kind)&&f.kind!=='Client-supplied ownership boundary');let operational=b.filter(f=>['Total operational land','Operational / occupied land'].includes(f.kind));if(operational.length)b=operational;else b=b.filter(f=>f.kind==='Total site extent'||f.kind==='Site boundary');let a=features.filter(f=>f.type==='area'&&!boundaryKinds.has(f.kind)&&f.kind!=='Excluded land'&&f.kind!=='Unclassified / requires review');let u=[],over=[];for(let f of a){let p=poly(f);if(u.length){let intersection=pc.intersection(u,p);if(intersection.length)over=over.length?pc.union(over,intersection):intersection;u=pc.union(u,p)}else u=p}el('p','Overlapping land: '+areaMulti(over).toFixed(2)+' m²',reconciliation);if(!b.length){el('p','Draw an operational boundary to check gaps.',reconciliation);recon={over};return}let extent=pc.union(...b.map(poly)),ex=features.filter(f=>f.type==='area'&&f.kind==='Excluded land');if(ex.length)extent=pc.difference(extent,...ex.map(poly));let gaps=u.length?pc.difference(extent,u):extent,outside=u.length?pc.difference(u,extent):[],total=areaMulti(extent),gap=areaMulti(gaps);recon={over,gaps,outside};el('p','Net operational land: '+total.toFixed(2)+' m²',reconciliation);el('p','Unique classified: '+(total-gap).toFixed(2)+' m²',reconciliation);el('p','Unclassified: '+gap.toFixed(2)+' m²',reconciliation);el('p','Outside boundary: '+areaMulti(outside).toFixed(2)+' m²',reconciliation);el('p',gap>0.001||areaMulti(over)>0.001||areaMulti(outside)>0.001?'Review required':'No discrepancies above 0.001 m² (geometry only)',reconciliation)}catch(e){el('p','Geometry review required: '+e.message,reconciliation)}}
const oldSchedule4=schedule;schedule=function(){oldSchedule4();refreshLayers();reconcile();for(let [i,tr] of [...$('rows').children].entries()){let f=features[i];if(!f)continue;tr.cells[0].textContent=(f.name||f.kind)+' · '+f.kind;tr.cells[0].onclick=()=>{if(!visible(f))return;mode('edit');selected=i;props();draw()};let b=tr.querySelector('button');if(b){b.disabled=!!f.locked;b.onclick=()=>deleteFeature(i)}if(f.hidden)btn(tr.cells[3],'Show feature',()=>{remember();f.hidden=false;schedule();draw()})}};
const oldDraw4=draw;draw=function(clean=false){let all=features,sel=selected;try{features=all.filter(visible);selected=features.indexOf(all[sel]);oldDraw4(clean)}finally{features=all;selected=sel}if(clean||!meta)return;if($('show').checked)for(let g of gcps){let [x,y]=screen(g.p);ctx.strokeStyle=g.status==='Checkpoint'?'#38bdf8':g.status==='GCP'?'#4ade80':'#fbbf24';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-9,y);ctx.lineTo(x-3,y);ctx.moveTo(x+3,y);ctx.lineTo(x+9,y);ctx.moveTo(x,y-9);ctx.lineTo(x,y-3);ctx.moveTo(x,y+3);ctx.lineTo(x,y+9);ctx.stroke()}if(recon)for(let [k,c] of [['over','#ff334477'],['gaps','#fbbf2444'],['outside','#a855f777']])for(let p of recon[k]||[]){ctx.beginPath();for(let ring of p){ring.forEach((q,i)=>{let [x,y]=screen(q);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath()}ctx.fillStyle=c;ctx.fill('evenodd')}drawFeedback()};
ready.style.cursor='pointer';ready.onclick=()=>{advanced.open=true;advanced.scrollIntoView({block:'nearest'})};
btn(advanced,'Verify control target',()=>{if(!meta||!gcps.length)return alert('Load survey control first');let id=prompt('Control point ID',gcps[0].id);let g=gcps.find(x=>x.id===id);if(!g)return;mode('pan');verifyPoint=g;scale=Math.min(20,Math.max(scale,4));let q=pixel(g.p);ox=canvas.width/2-q[0]*scale;oy=canvas.height/2-q[1]*scale;draw();alert('Click the centre of the physical target. This records a check, not a map correction.')});
function deleteFeature(index){
  if(!features[index]||features[index].locked||!confirm('Delete feature?'))return;
  remember(); features.splice(index,1); selected=-1; schedule(); props(); draw();
}
const applyGeometry=$('apply').onclick;
$('apply').onclick=()=>{
  const f=features[selected];
  if(f?.locked||qa.conflict)return alert('Unlock the feature and resolve map alignment before editing.');
  if(f?.holes?.length)return alert('Edit this polygon and its hole vertices on the map.');
  if(!f)return applyGeometry();
  const before=snapshot();
  applyGeometry();
  if(before!==snapshot()){
    undoStack.push(before); if(undoStack.length>100)undoStack.shift();
    redoStack=[]; props();
  }
};
const save4=$('save').onclick;
$('save').onclick=()=>{if(!meta||!fingerprint||qa.conflict)return save4();save4();savedState=snapshot()};
window.addEventListener('beforeunload',e=>{if(snapshot()!==savedState){e.preventDefault();e.returnValue=''}});
document.querySelector('header small').textContent='SECURIT GROUP · AERIAL INTELLIGENCE · V0.4';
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
  gesture={p,ox,oy,moved:false,edit:null};
  const f=features[selected];
  if(!qa.conflict&&$('mode').value==='edit'&&f&&visible(f)&&!f.locked){
    let nearest=12;
    for(const ring of featureRings(f))for(let i=0;i<ring.length;i++){
      const d=distance(p,screen(ring[i]));
      if(d<nearest){nearest=d;gesture.edit={f,ring,i,original:ring[i]}}
    }
  }
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(!meta)return;
  const p=[e.offsetX,e.offsetY],type=$('mode').value;
  if(gesture){
    if(distance(p,gesture.p)>3)gesture.moved=true;
    if(gesture.moved){
      const edit=gesture.edit;
      if(edit){
        hover=snapTarget(p,edit.f);
        const point=hover?.p||world(...p);
        if(validPoints([point],'point'))edit.ring[edit.i]=point.slice();
      }else{ox=gesture.ox+p[0]-gesture.p[0];oy=gesture.oy+p[1]-gesture.p[1];hover=null}
      draw();
    }
  }else if(!qa.conflict&&['area','line','point'].includes(type)){
    hover=traceActive?nearestEdge(p,traceStart):drawingTarget(p);
    if(traceStart&&hover&&!samePoint(traceStart.p,hover.p))hover.route=chosenRoute(hover,e.shiftKey);
    draw();
  }
};
canvas.onpointerleave=()=>{if(!gesture&&hover){hover=null;draw()}};
canvas.onpointercancel=()=>{
  if(gesture?.edit){
    const {ring,i,original}=gesture.edit;
    ring[i]=original;
  }
  gesture=null;hover=null;draw();
};
canvas.onpointerup=e=>{
  if(!gesture)return;
  const {moved,edit}=gesture,p=[e.offsetX,e.offsetY];
  gesture=null;hover=null;
  if(edit){
    const {f,ring,i,original}=edit;
    const target=snapTarget(p,f)?.p||world(...p);
    ring[i]=original;
    if(moved&&validPoints([target],'point')&&!samePoint(original,target)){
      ring[i]=target.slice();
      const valid=f.type!=='area'||(validRing(ring)&&validFeature(f)&&validHolePlacement(f));
      ring[i]=original;
      if(valid){remember();ring[i]=target.slice();schedule();props()}
      else showHint('Invalid polygon edit.');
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
  if(type==='edit'){selected=features.findLastIndex(f=>hit(p,f));props();draw();return}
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
  if(e.key==='Escape'){draft=[];cancelTrace();draw()}
  if(e.key==='Delete'&&selected>=0)deleteFeature(selected);
});
 
function fillRemaining(){if(!meta||qa.conflict||!window.polygonClipping)return alert('Load a valid survey first.');reconcile();let gaps=recon?.gaps;if(!gaps?.length)return alert('No remaining land, or no operational boundary.');let k=$('kind').value;if(k==='Custom')k=$('custom').value.trim();if(!k||boundaryKinds.has(k)||['Excluded land','Unclassified / requires review'].includes(k))return alert('Select a land classification first.');let next=gaps.map(([outer,...holes],i)=>({type:'area',kind:k,name:k+' — remaining '+(i+1),color:colors[kinds.indexOf($('kind').value)]||'#ffffff',points:outer.slice(0,-1),holes:holes.map(ring=>ring.slice(0,-1))}));if(!next.every(validFeature))return alert('Remaining geometry is not valid for the current editor.');if(!confirm('Create '+next.length+' area(s), '+areaMulti(gaps).toFixed(2)+' m², as '+k+'? Existing areas will not change.'))return;remember();features.push(...next);selected=-1;schedule();props();draw()}
const reconcile41=reconcile;reconcile=function(){reconcile41();btn(reconciliation,'Fill remaining land',fillRemaining)};
document.querySelector('header small').textContent='SECURIT GROUP · AERIAL INTELLIGENCE · V0.4.2';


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
const classSelect=$('kind'),picker=el('div','');classSelect.parentNode.insertBefore(picker,classSelect);picker.style.cssText='position:relative;margin:5px 0';const pickerTitle=btn(picker,'',()=>{pickerList.hidden=!pickerList.hidden;pickerTitle.setAttribute('aria-expanded',String(!pickerList.hidden));if(!pickerList.hidden){search.value='';renderClasses();search.focus()}});pickerTitle.type='button';pickerTitle.style.cssText='width:100%;display:flex;align-items:center;text-align:left;padding:10px';const pickerList=el('div','',picker);pickerList.hidden=true;pickerList.style.cssText='position:absolute;left:0;top:100%;width:max(100%,290px);max-width:85vw;z-index:100;background:#13243a;border:1px solid #2b405b;border-radius:8px;padding:8px;box-shadow:0 12px 30px #0008';const search=el('input','',pickerList);search.placeholder='Search classifications…';search.style.cssText='width:100%;box-sizing:border-box';const results=el('div','',pickerList);results.style.cssText='max-height:300px;overflow:auto';classSelect.style.display='none';
function swatch(parent,k){let dot=el('span','',parent);dot.style.cssText='display:inline-block;flex-shrink:0;width:12px;height:12px;border-radius:50%;margin-right:8px;border:1px solid #888;background:'+(colors[kinds.indexOf(k)]||'#fff');return dot}
function pickerRefresh(){pickerTitle.replaceChildren();swatch(pickerTitle,classSelect.value);let t=el('span',classSelect.value,pickerTitle);t.style.flex='1';el('span','▾',pickerTitle)}
function closePicker(){pickerList.hidden=true;pickerTitle.setAttribute('aria-expanded','false')}
function renderClasses(){results.replaceChildren();let q=search.value.toLowerCase().trim();let groups=Object.entries(classGroups).sort(([a],[b])=>a==='Most Common'?-1:b==='Most Common'?1:a.localeCompare(b));let covered=new Set(groups.flatMap(([,v])=>v));groups.push(['Additional classifications',kinds.filter(k=>!covered.has(k))]);for(let [group,items] of groups){if(q&&group==='Most Common')continue;let matches=items.filter(k=>kinds.includes(k)&&k.toLowerCase().includes(q)).sort((a,b)=>a.localeCompare(b));if(!matches.length)continue;let h=el('h4',group,results);h.style.cssText='margin:10px 4px 4px;color:#9caec5';for(let k of matches){let b=btn(results,'',()=>{if(draft.length&&!confirm('Discard unfinished drawing and change classification?'))return;classSelect.value=k;classSelect.dispatchEvent(new Event('change',{bubbles:true}));mode(classGroups['Linear features'].includes(k)?'line':'area');pickerRefresh();closePicker()});b.type='button';b.style.cssText='display:flex;align-items:center;width:100%;text-align:left;margin:2px 0;white-space:normal';swatch(b,k);b.append(k)}}}
search.addEventListener('input',renderClasses);document.addEventListener('pointerdown',e=>{if(!picker.contains(e.target))closePicker()});picker.addEventListener('keydown',e=>{if(e.key==='Escape'){closePicker();pickerTitle.focus()}});classSelect.addEventListener('change',pickerRefresh);pickerRefresh();closePicker();
const schedule43=schedule;schedule=function(){schedule43();for(let [i,tr] of [...$('rows').children].entries()){let f=features[i];if(f&&tr.cells[0]){tr.cells[0].replaceChildren();let dot=swatch(tr.cells[0],f.kind);dot.style.background=f.color||dot.style.background;tr.cells[0].append(f.name&&f.name!==f.kind?f.name+' · '+f.kind:f.kind)}}};
$('report').onclick=()=>{if(!meta||qa.conflict)return alert('Resolve map alignment first.');reconcile();let w=window.open('','_blank');if(!w)return alert('Allow popups to open the survey report.');let d=w.document;d.title='TALOS Land Survey — '+$('site').value;let style=d.createElement('style');style.textContent='@page{size:A4 landscape;margin:14mm}body{font:12px Arial;color:#20252c;margin:20px}h1{font-size:26px;margin:4px 0}h2{font-size:17px;border-bottom:1px solid #b32635;padding-bottom:5px}table{width:100%;border-collapse:collapse}td,th{padding:7px;border-bottom:1px solid #ddd;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}img.map{width:100%;max-height:135mm;object-fit:contain;background:#111}header{border-bottom:3px solid #b32635;padding-bottom:10px}section{break-inside:avoid} @media print{button{display:none}body{margin:0}}';d.head.append(style);let add=(tag,t,p=d.body)=>{let x=d.createElement(tag);x.textContent=t;p.append(x);return x};let h=add('header','');add('div','SECURIT GROUP · AERIAL INTELLIGENCE',h);add('h1','TALOS Land Survey',h);add('p',$('site').value||'Unnamed survey',h);add('p','Survey date: '+$('date').value+' | Operator: '+($('operator').value||'Not recorded')+' | EPSG:27700');add('p','Accuracy status: '+ready.textContent);add('p','Source: '+meta.file);let old={scale,ox,oy,selected,draft,show:$('show').checked};try{selected=-1;draft=[];$('show').checked=false;fit();draw();let im=add('img','');im.className='map';im.src=canvas.toDataURL('image/png');im.alt='Annotated survey map (current layer visibility)'}finally{scale=old.scale;ox=old.ox;oy=old.oy;selected=old.selected;draft=old.draft;$('show').checked=old.show;draw()}add('p','Map shows current visible layers; schedule includes all features. Measurements are BNG grid quantities.');add('h2','Measurement schedule');let table=add('table',''),head=add('thead','',table),tr=add('tr','',head);for(let k of ['Feature','Classification','Surface','Measurement'])add('th',k,tr);let body=add('tbody','',table);for(let f of features){let row=add('tr','',body);add('td',f.name||f.kind,row);let cell=add('td','',row);let dot=add('span','● ',cell);dot.style.color=f.color||'#333';cell.append(f.kind);add('td',f.surface||'Not specified',row);add('td',measure(f).toFixed(2)+(f.type==='area'?' m²':f.type==='line'?' m':''),row)}add('h2','Land reconciliation');for(let p of reconciliation.querySelectorAll('p'))add('p',p.textContent);add('h2','Survey quality and limitations');for(let [k,v] of Object.entries(qa))if(k!=='report')add('p',k+': '+v);if(qa.report)for(let [k,v] of Object.entries(qa.report))if(k!=='text')add('p',k+': '+(v??'Not reported'));add('p','Observed boundaries are not legal ownership boundaries. Aerial building footprints are not certified GEA. Independent accuracy validation is required unless explicitly approved.');let print=add('button','Print / Save PDF');print.onclick=()=>w.print()};
document.querySelector('header small').textContent='SECURIT GROUP · AERIAL INTELLIGENCE · V0.4.3';


btn(modal,'Load Demo Data',async()=>{if(busy)return;if(features.length&&!confirm('Replace current survey? Save your project first if needed.'))return;busy=true;message.textContent='Loading public training dataset…';try{const listing=await fetch('https://api.github.com/repos/Securit-UAS/talos-land-survey/contents/demo?ref=main',{cache:'no-store'});if(!listing.ok)throw Error('Cannot list demo folder (GitHub API '+listing.status+'). Try again later.');const entries=await listing.json();if(!Array.isArray(entries))throw Error('Invalid demo folder listing');const load=async(re,required=false)=>{let matches=entries.filter(f=>f.type==='file'&&re.test(f.name));if(matches.length>1||required&&!matches.length)throw Error('Demo folder requires '+(required?'exactly one':'at most one')+' '+re+' file');if(!matches.length)return null;let name=matches[0].name,response=await fetch('demo/'+encodeURIComponent(name),{cache:'no-store'});if(!response.ok)throw Error('Cannot load '+name+' — check Pages deployment');return new File([await response.blob()],name)};let [tiff,tfw,csv,pdf]=await Promise.all([load(/\.tiff?$/i,true),load(/\.tfw$/i),load(/\.csv$/i),load(/\.pdf$/i)]);approval=null;qa={};assign('tiff',tiff);await $('tiff').onchange();if(!meta||meta.file!==tiff.name||!fingerprint)throw Error('Demo map import failed');gcps=[];if(tfw){assign('tfw',tfw);await $('tfw').onchange()}else qa.tfw='Not supplied';if(csv){assign('csv',csv);await originalCsv()}else qa.control='No control supplied';if(pdf){try{qa.report=parseReport(await pdfText(pdf))}catch(e){qa.reportError=e.message}}files={tiff,...(tfw?{tfw}:{}),...(csv?{csv}:{}),...(pdf?{pdf}:{})};let hashes={};for(let [k,f] of Object.entries(files))hashes[k]=await hash(f);fingerprint=JSON.stringify(hashes);qa.training='DEMO ONLY — not independently validated';$('site').value='TALOS Training — Head Office';$('operator').value='';if(qa.report?.capture){let d=new Date(qa.report.capture+' UTC');if(!isNaN(d))$('date').value=d.toISOString().slice(0,10)}controls();readiness();schedule();draw();savedState=snapshot();modal.close();message.textContent='Demo loaded'}catch(e){message.textContent=e.message}finally{busy=false}});


const review=el('section','',document.body);review.hidden=true;review.style.cssText='padding:16px;background:#091320;color:#ecf4ff';const reviewNav=btn(document.querySelector('header'),'Measurement Review',()=>toggleReview(review.hidden));const reviewTop=el('div','',review);reviewTop.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px';const previewPanel=el('div','',reviewTop),reviewTools=el('div','',reviewTop);for(let p of [previewPanel,reviewTools])p.style.cssText='background:#13243a;border:1px solid #2b405b;border-radius:8px;padding:12px;min-width:0';el('h2','Survey preview',previewPanel);const reviewCanvas=el('canvas','',previewPanel);reviewCanvas.width=900;reviewCanvas.height=520;reviewCanvas.style.cssText='width:100%;height:auto;background:#091320';el('h2','Selection tools',reviewTools);const selectionInfo=el('p','',reviewTools);const reviewSelection=new Set();const reviewTable=el('div','',review);reviewTable.style.cssText='margin-top:16px;overflow:auto';const mainSurvey=document.querySelector('main');let hiddenSurveyNodes=[];
function toggleReview(on){if(on&&!meta)return alert('Load a survey first');if(on&&draft.length)return alert('Finish or cancel the current drawing first');review.hidden=!on;reviewNav.textContent=on?'Survey Workspace':'Measurement Review';if(on){hiddenSurveyNodes=[...document.body.children].filter(n=>n!==review&&n!==modal&&n.tagName!=='HEADER'&&!['SCRIPT','STYLE','DIALOG'].includes(n.tagName)&&!n.hidden);hiddenSurveyNodes.forEach(n=>n.hidden=true);renderReview()}else{hiddenSurveyNodes.forEach(n=>n.hidden=false);hiddenSurveyNodes=[];requestAnimationFrame(()=>{resize();schedule();props()})}}
function reviewChosen(){return features.filter(f=>reviewSelection.has(f))}
function reviewClassSelect(parent,value,change){let sel=el('select','',parent);for(let k of [...new Set([...kinds,value].filter(Boolean))].sort((a,b)=>a.localeCompare(b)))sel.add(new Option(k,k));sel.value=value||'';sel.onchange=()=>change(sel.value);return sel}
function changeReviewClass(list,k){if(!list.length||list.some(f=>f.locked))return alert('Select unlocked features first');if(k==='Custom'){k=prompt('Custom classification');if(!k)return}remember();for(let f of list){f.kind=k;f.color=colors[kinds.indexOf(k)]||colors[kinds.indexOf('Custom')]||'#ffffff'}schedule();draw();renderReview()}
let bulk=reviewClassSelect(reviewTools,'',k=>changeReviewClass(reviewChosen(),k));bulk.selectedIndex=-1;
btn(reviewTools,'Group selected',()=>{let list=reviewChosen();if(list.length<2||list.some(f=>f.locked))return alert('Select at least two unlocked features');if(new Set(list.map(f=>f.type)).size!==1)return alert('Group features of the same measurement type');let name=prompt('Group name');if(!name?.trim())return;remember();let id=crypto.randomUUID();for(let f of list){f.reviewGroup=id;f.reviewGroupName=name.trim()}schedule();renderReview()});
btn(reviewTools,'Ungroup selected',()=>{let list=reviewChosen();if(!list.length||list.some(f=>f.locked))return;remember();for(let f of list){delete f.reviewGroup;delete f.reviewGroupName}schedule();renderReview()});
btn(reviewTools,'Select all',()=>{features.forEach(f=>reviewSelection.add(f));renderReview()});btn(reviewTools,'Clear selection',()=>{reviewSelection.clear();renderReview()});
btn(reviewTools,'Undo',()=>{restore(undoStack,redoStack);reviewSelection.clear();renderReview()});btn(reviewTools,'Redo',()=>{restore(redoStack,undoStack);reviewSelection.clear();renderReview()});btn(reviewTools,'Save project',()=>$('save').click());
function drawReview(){let c=reviewCanvas.getContext('2d'),w=reviewCanvas.width,h=reviewCanvas.height;c.clearRect(0,0,w,h);if(!raster||!meta)return;let z=Math.min(w/meta.w,h/meta.h),x=(w-meta.w*z)/2,y=(h-meta.h*z)/2;c.drawImage(raster,x,y,meta.w*z,meta.h*z);for(let f of reviewChosen()){c.beginPath();for(let ring of [f.points,...(f.holes||[])]){ring.forEach((p,i)=>{let q=pixel(p);i?c.lineTo(x+q[0]*z,y+q[1]*z):c.moveTo(x+q[0]*z,y+q[1]*z)});if(f.type==='area')c.closePath()}c.strokeStyle=f.color;c.lineWidth=3;if(f.type==='area'){c.fillStyle=f.color+'88';c.fill('evenodd')}if(f.type==='point'){let q=pixel(f.points[0]);c.arc(x+q[0]*z,y+q[1]*z,6,0,Math.PI*2);c.fillStyle=f.color;c.fill()}c.stroke()}}
function renderReview(){if(review.hidden)return;for(let f of reviewSelection)if(!features.includes(f))reviewSelection.delete(f);let list=reviewChosen();selectionInfo.textContent=list.length+' selected · '+list.filter(f=>f.type==='area').reduce((a,f)=>a+measure(f),0).toFixed(2)+' m² · '+list.filter(f=>f.type==='line').reduce((a,f)=>a+measure(f),0).toFixed(2)+' m (sum, not union)';reviewTable.replaceChildren();el('h2','Measurement schedule',reviewTable);let table=el('table','',reviewTable),head=el('tr','',table);for(let k of ['Select','Feature','Classification','Measurement'])el('th',k,head);let groups=new Map();for(let f of features){let key=f.reviewGroup||f; if(!groups.has(key))groups.set(key,[]);groups.get(key).push(f)}for(let members of groups.values()){if(members[0].reviewGroup){let row=el('tr','',table),cell=el('td','',row),check=el('input','',cell);check.type='checkbox';check.checked=members.every(f=>reviewSelection.has(f));check.indeterminate=!check.checked&&members.some(f=>reviewSelection.has(f));check.onchange=()=>{members.forEach(f=>check.checked?reviewSelection.add(f):reviewSelection.delete(f));renderReview()};el('td',members[0].reviewGroupName+' ('+members.length+')',row);el('td','Group subtotal',row);el('td',members.reduce((a,f)=>a+measure(f),0).toFixed(2)+(members[0].type==='area'?' m²':members[0].type==='line'?' m':''),row)}for(let f of members){let row=el('tr','',table);if(reviewSelection.has(f))row.style.background='#182c45';let cell=el('td','',row),check=el('input','',cell);check.type='checkbox';check.checked=reviewSelection.has(f);check.onchange=()=>{check.checked?reviewSelection.add(f):reviewSelection.delete(f);renderReview()};let name=el('input','',el('td','',row));name.value=f.name||f.kind;name.disabled=!!f.locked;name.onchange=()=>{remember();f.name=name.value;schedule()};let sel=reviewClassSelect(el('td','',row),f.kind,k=>changeReviewClass([f],k));sel.disabled=!!f.locked;el('td',measure(f).toFixed(2)+(f.type==='area'?' m²':f.type==='line'?' m':''),row)}}drawReview()}

savedState=snapshot();schedule();props();readiness();modal.showModal();
})();

