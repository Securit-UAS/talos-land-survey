const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require(process.env.TALOS_PLAYWRIGHT||'playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.TALOS_CHROMIUM});
 const dir=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'talos-engineering-'));
 try{
  require('node:child_process').execFileSync('python3',[path.join(__dirname,'generate-synthetic-bng.py'),dir]);
  const ctx=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
  if(process.env.TALOS_BROWSER_ROUTES)await require(process.env.TALOS_BROWSER_ROUTES).routeDependencies(ctx);
  const demo=await fs.readdir(path.join(__dirname,'..','demo'));
  await ctx.route(u=>u.pathname.endsWith('/contents/demo'),r=>r.fulfill({json:demo.map(name=>({name,type:'file'})),headers:{'Access-Control-Allow-Origin':'*'}}));
  const url=process.env.TALOS_URL||'http://127.0.0.1:8768/';
  const page=await ctx.newPage(), errors=[];
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  page.on('pageerror',e=>errors.push(e.message));
  const button=(p,name)=>p.getByRole('button',{name,exact:typeof name==='string'});
  await page.goto(url);
  const opener=page.waitForEvent('popup');
  await button(page,/Training.*Learn through/).click();
  const a=await opener;a.setDefaultTimeout(10000);
  const click=name=>button(a,name).click();
  const next=()=>click('Next lesson');
  const task=pattern=>a.locator('#academy-lessons').getByText(pattern).first().waitFor();
  await click('Open survey / demo');await click('Load Demo Data');
  await task(/Lesson 1 of 6.*Complete/);
  await next();
  const wizard=a.locator('#verification-wizard');
  await wizard.getByRole('heading',{name:/Marker 1 of/}).waitFor();
  const name=wizard.getByLabel('Operator',{exact:true});
  assert.match(await name.getAttribute('class'),/missing-required/);
  await click('Confirm & Next');assert.match(await name.getAttribute('class'),/required-flash/);
  await name.fill('Engineering QA');
  const marker=wizard.getByText(/mm · Δ/);
  await marker.waitFor();
  await click('Aligned');
  const overlay=wizard.getByLabel('Interactive survey marker overlay');
  await overlay.scrollIntoViewIfNeeded();
  const overlayBox=await overlay.boundingBox();
  await a.mouse.move(overlayBox.x+overlayBox.width*.5,overlayBox.y+overlayBox.height*.5);
  await a.mouse.down();await a.mouse.move(overlayBox.x+overlayBox.width*.51,overlayBox.y+overlayBox.height*.51,{steps:4});await a.mouse.up();
  await wizard.getByLabel('I checked the overlay against the visible marker').check();
  await click('Confirm & Next');
  for(let i=2;i<=8;i++){
   await wizard.getByRole('heading',{name:new RegExp('Marker '+i+' of 8')}).waitFor();
   await click('Not Visible');await click('Confirm & Next');
  }
  await wizard.getByLabel('Verification decision').selectOption('Completed with limitations');
  await wizard.getByLabel('Decision explanation').fill('Synthetic exercise observations');
  await click('Confirm decision & continue');await task(/Lesson 2 of 6.*Complete/);
  await next();
  const map=a.locator('#map');
  async function drawPoints(coords){
   await map.scrollIntoViewIfNeeded();
   for(const point of coords){
    const [x,y]=await a.evaluate(point=>screen(point),point);
    await map.click({position:{x,y}});
   }
  }
  async function drawArea(coords){
   await drawPoints([...coords,coords[0]]);
  }
  const box=await a.evaluate(()=>{
   const [x,y]=world(canvas.width*.51,canvas.height*.47);
   return {x:x-22,y:y-20};
  });
  const rectangle=(x,y,w,h)=>[[box.x+x,box.y+y],[box.x+x+w,box.y+y],[box.x+x+w,box.y+y+h],[box.x+x,box.y+y+h]];
  await drawArea(rectangle(0,0,44,40));
  await task(/Lesson 3 of 6.*Complete/);await next();
  async function classify(name){
   await click('Classification');
   await a.getByPlaceholder('Search classifications…').fill(name);
   await a.locator('#classification-menu').getByRole('button',{name,exact:true}).click();
  }
  await task(/Select Building footprint and trace the main building/);
  await classify('Building footprint');
  await a.setViewportSize({width:1280,height:900});
  const ring=a.locator('#academy-coach-ring');
  assert.equal(await ring.evaluate(n=>getComputedStyle(n).pointerEvents),'none');
  await map.scrollIntoViewIfNeeded();
  await a.waitForFunction(()=>{
   const r=document.querySelector('#academy-coach-ring').getBoundingClientRect();
   const m=document.querySelector('#map').getBoundingClientRect();
   return Math.abs(r.left-m.left+3)<1&&Math.abs(r.top-m.top+3)<1&&Math.abs(r.width-m.width-6)<1;
  });
  const mainBuilding=rectangle(4,5,9,9);
  await drawPoints(mainBuilding.slice(0,3));
  await task(/Select Building footprint and trace the main building/);
  await click('Cancel drawing');
  assert.equal(await a.evaluate(()=>draft.length),0);
  await drawArea(mainBuilding);
  await task(/Main building complete.*air conditioning units near the fire exit/);
  await click('Undo');
  await task(/Select Building footprint and trace the main building/);
  await click('Redo');
  await task(/Main building complete.*air conditioning units near the fire exit/);
  await drawArea(rectangle(25,5,9,9));
  await task(/Both practice footprints are complete.*first complete block/);
  await click('Select / edit');
  await drawPoints([[box.x+28,box.y+8]]);
  a.once('dialog',dialog=>dialog.accept());
  await click('Delete feature');
  await task(/Main building complete.*air conditioning units near the fire exit/);
  await click('Undo');
  await task(/Both practice footprints are complete.*first complete block/);
  await classify('Car parking');
  await drawArea(rectangle(4,24,10,8));
  await task(/First parking block complete.*second, separate parking block.*Grass strips and pedestrian paths/);
  await drawArea(rectangle(25,24,10,8));
  await task(/Lesson 5 of 6.*In progress/);
  const review=a.locator('#measurement-review');
  await review.getByLabel('Select classification',{exact:true}).selectOption('Building footprint');
  await click('Group selected');
  await review.getByLabel('Select classification',{exact:true}).selectOption('Car parking');
  await click('Group selected');
  await review.getByLabel('Select group Building footprint',{exact:true}).check();
  await review.getByLabel('Select group Car parking',{exact:true}).check();
  await click('Merge selected groups');
  await task(/Lesson 5 of 6.*Complete/);await next();
  const pdf=a.waitForEvent('popup');await click('Generate PDF report');
  await (await pdf).getByText('TRAINING DATA — NOT FOR COMMERCIAL USE',{exact:true}).first().waitFor();
  await task(/Lesson 6 of 6.*Complete/);
  assert.equal(await a.getByLabel('Lessons completed').evaluate(p=>p.value),6);
  assert.deepEqual(errors,[]);
  console.log('PASS: six Academy lessons using HQ imagery, validation, drawing, grouping, merging and training report.');
  await button(page,/Demo.*Explore and practise/).click();
  await page.getByRole('button',{name:'Open Survey Verification',exact:true}).waitFor();
  const operational=await ctx.newPage();
  await operational.goto(url);
  const chooser=operational.waitForEvent('filechooser');
  await button(operational,/Load \/ New GIS Project/).click();
  await chooser;
  await button(operational,'Close / manual import').click();
  assert.equal(await operational.getByRole('heading',{name:'Survey package loaded'}).count(),0);
  await button(operational,'Open survey / demo').click();
  const incomplete=path.join(dir,'incomplete');
  await fs.mkdir(incomplete);
  await fs.writeFile(path.join(incomplete,'readme.txt'),'Synthetic missing-imagery fixture');
  await operational.locator('input[webkitdirectory]').setInputFiles(incomplete);
  await operational.getByText(/No GeoTIFF file found/).waitFor();
  await operational.locator('input[webkitdirectory]').setInputFiles(dir);
  await operational.getByRole('heading',{name:'Survey package loaded'}).waitFor();
  await button(operational,/Start a new survey/).click();
  assert.equal(await operational.locator('#boundary-shade').inputValue(),'60');
  const savedDownload=operational.waitForEvent('download');
  await button(operational,'Save project').click();
  const saved=JSON.parse(await fs.readFile(await (await savedDownload).path(),'utf8'));
  const area=(kind,x,y,w,h,extra={})=>({type:'area',kind,color:'#519df1',points:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]],...extra});
  saved.features=[
   area('Total operational land',450040,350040,30,30,{holes:[[[450050,350050],[450054,350050],[450054,350054],[450050,350054]]]}),
   area('Total operational land',450080,350040,20,20),
   area('Building footprint',450035,350045,10,10,{reviewGroup:'building',reviewGroupName:'Test group'})
  ];
  saved.verification.observations.decision={outcome:'Completed with limitations',operator:'Engineering QA',notes:'Fixture'};
  saved.verification.observations.alignment=[{id:'1',status:'Visually aligned',operator:'Engineering QA'}];
  saved.site='Resumed fixture';
  saved.view.mapAngle=Math.PI/6;saved.view.viewportPrepared=true;
  saved.loupe={enabled:true,magnification:4,corner:'top-left'};
  saved.boundaryShade=35;
  await operational.reload();
  const picker=operational.waitForEvent('filechooser');
  await button(operational,/Load \/ New GIS Project/).click();await (await picker).setFiles(dir);
  const session=operational.locator('dialog[open]').filter({hasText:'Survey package loaded'});
  const input=session.locator('input[type=file]');
  const file=data=>({name:'session.talos.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await input.setInputFiles(file({...saved,fingerprint:'wrong'}));
  await session.getByRole('alert').filter({hasText:'does not match'}).waitFor();
  await input.setInputFiles(file(saved));
  await session.waitFor({state:'hidden'});
  assert.equal(await operational.locator('#boundary-shade').inputValue(),'35');
  await operational.getByRole('button',{name:'4. Measure land',exact:true}).click();
  assert.equal(await operational.getByLabel('Loupe magnification').inputValue(),'4');
  await button(operational,'Fit operational boundary').click();
  const before=await operational.evaluate(()=>({view:mapAngle,features:JSON.stringify(features)}));
  assert.equal(before.view,Math.PI/6);
  const sample=()=>operational.evaluate(()=>[[450061,350061],[450052,350052],[450088,350048]].map(point=>{
   const [x,y]=screen(point);
   return [...ctx.getImageData(Math.round(x),Math.round(y),1,1).data.slice(0,3)].reduce((sum,value)=>sum+value,0);
  }));
  await operational.getByLabel('Outside boundary shading percentage').fill('0');
  const unmasked=await sample();
  await operational.getByLabel('Outside boundary shading percentage').fill('60');
  const masked=await sample();
  assert.equal(masked[0],unmasked[0]);assert.equal(masked[2],unmasked[2]);
  assert.ok(masked[1]<unmasked[1],'hole must be darkened');
  assert.deepEqual(await operational.evaluate(()=>({view:mapAngle,features:JSON.stringify(features)})),before);
  await operational.getByRole('button',{name:'5. Review & Group',exact:true}).click();
  const summary=await operational.locator('#classification-progress').innerText();
  assert.match(summary,/Unique classified land area\s+50\.00 m²/);
  assert.match(summary,/outside the operational boundary\s+50\.00 m²/i);
  assert.match(summary,/1284\.00 m²/);
  const finalDownload=operational.waitForEvent('download');
  await button(operational,'Save project').click();
  const restored=JSON.parse(await fs.readFile(await (await finalDownload).path(),'utf8'));
  assert.equal(restored.verification.observations.alignment.length,1);
  assert.equal(restored.site,'Resumed fixture');assert.equal(restored.boundaryShade,60);
  assert.equal(restored.features[2].reviewGroupName,'Test group');
  assert.deepEqual(errors,[]);
  console.log('PASS: welcome routes, incompatible and valid session resume, rotated mask settings, holes, disconnected extent and outside-area reconciliation.');
 }finally{await browser.close();await fs.rm(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
