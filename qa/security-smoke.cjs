const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require(process.env.TALOS_PLAYWRIGHT||'playwright');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.TALOS_CHROMIUM});
 const dir=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'talos-security-'));
 try{
  require('node:child_process').execFileSync('python3',[path.join(__dirname,'generate-synthetic-bng.py'),dir]);
  const ctx=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
  if(process.env.TALOS_BROWSER_ROUTES)await require(process.env.TALOS_BROWSER_ROUTES).routeDependencies(ctx);
  const demo=await fs.readdir(path.join(__dirname,'..','demo'));
  await ctx.route(u=>u.pathname.endsWith('/contents/demo'),r=>r.fulfill({json:demo.map(name=>({name,type:'file'})),headers:{'Access-Control-Allow-Origin':'*'}}));
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  const url=(process.env.TALOS_URL||'http://127.0.0.1:8768/')+'?mode=security';
  await page.goto(url);
  const planner=page.locator('#security-planner');
  const map=planner.getByLabel('Security planning map');
  const click=name=>planner.getByRole('button',{name,exact:true}).click();
  const at=async(x,y)=>{
   const box=await map.boundingBox();
   return {x:box.width*x,y:box.height*y};
  };
  const point=async(x,y)=>map.click({position:await at(x,y)});
  const phase=label=>planner.locator('[aria-current=step]').getByText(label,{exact:true}).waitFor();
  const rendered=()=>page.waitForFunction(()=>{
   const canvas=document.querySelector('[aria-label="Security planning map"]');
   return canvas.width>500&&canvas.height>300&&canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data[3]===255;
  });
  const button=label=>planner.getByRole('button',{name:label});
  const field=label=>planner.getByLabel(label,{exact:true});
  const kind=label=>field('Security tool').selectOption(label);
  const upload=async(button,file)=>{
   const chooser=page.waitForEvent('filechooser');await click(button);await (await chooser).setFiles(file);
  };
  const download=async(button)=>{
   const downloaded=page.waitForEvent('download');await click(button);return fs.readFile(await (await downloaded).path());
  };
  const save=async()=>JSON.parse(await download('Save JSON'));
  await click('Head Office demo');await phase('2. Calibration');await rendered();
  assert.equal((await save()).training,true);
  await page.reload();
  const tif=(await fs.readdir(dir)).find(f=>/\.tif$/i.test(f));
  await upload('Load local imagery',path.join(dir,tif));await phase('2. Calibration');await rendered();
  assert.equal((await save()).calibration,'GeoTIFF georeferenced');
  await click('Continue');await phase('3. Define site');
  for(const coords of [[.43,.38],[.57,.38],[.57,.62],[.43,.62],[.43,.38]])await point(...coords);
  await phase('4. Plan security');
  await click('3. Define site');
  await click('Fit map');
  const before=(await save()).siteBoundary;
  const box=await map.boundingBox();
  const vertex=await at(.43,.38),target=await at(.46,.41);
  await page.mouse.move(box.x+vertex.x,box.y+vertex.y);await page.mouse.down();await page.mouse.move(box.x+target.x,box.y+target.y,{steps:4});await page.mouse.up();
  const after=(await save()).siteBoundary;
  assert.notDeepEqual(before,after);await click('Undo');assert.deepEqual((await save()).siteBoundary,before);await click('Redo');
  await click('Continue');await click('Fit map');await kind('Fixed Camera');
  await field('Reference / label').fill('Synthetic camera');
  await field('Indicative direction (degrees from grid north)').fill('35');
  await field('Indicative range (m)').fill('18');
  await point(.48,.45);
  await button(/^✓ Synthetic camera/).waitFor();
  const fov=field('Indicative field of view (degrees)');
  const slider=field('Field of view slider');
  await fov.fill('120');await fov.press('Tab');
  assert.equal(await slider.inputValue(),'120');
  assert.equal((await save()).items[0].fov,120);
  await slider.press('ArrowRight');await slider.press('Tab');
  assert.equal(await fov.inputValue(),'121');
  assert.equal((await save()).items[0].fov,121);
  for(const [label,x,y] of [['Guard',.51,.46],['CCTV Tower',.54,.5],['Gate',.55,.56]]){
   await kind(label);await point(x,y);
  }
  for(const label of ['Patrol route','Fence','Security zone']){
   await kind(label);await point(.47,.44);await point(.49,.50);await point(.51,.54);await click('End / finish route');
  }
  await button('Synthetic camera').click();await field('Indicative range (m)').fill('21');await click('Update selected');
  await click('Hide Fixed Camera');await click('Continue');
  const planned=await save();
  assert.equal(planned.items.length,7);assert.equal(planned.items[0].range,21);
  assert.equal(planned.items[0].bearing,35);assert.equal(planned.items.at(-1).points.length,3);
  assert.deepEqual(planned.hidden,['Fixed Camera']);
  await button('Synthetic camera').click();await click('Delete selected');
  assert.equal((await save()).items.length,6);await click('Undo');assert.equal((await save()).items.length,7);await click('Redo');
  await upload('Open JSON',{name:'plan.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(planned))});
  await phase('5. Review');assert.deepEqual(await save(),planned);
  const restoreOpen=await page.evaluateHandle(()=>window.open);
  await page.evaluate(()=>{window.open=()=>null});
  await click('Security PDF report');
  const preview=planner.getByRole('dialog',{name:'Security report preview'});
  const report=preview.frameLocator('iframe');
  await report.getByRole('heading',{name:'Individual asset schedule'}).waitFor();
  await report.getByRole('button',{name:'Print / Save as PDF'}).waitFor();
  assert.equal(await report.locator('figure img').count(),2);
  await preview.getByRole('button',{name:'Close preview'}).click();
  await page.evaluate(open=>{window.open=open},restoreOpen);
  await restoreOpen.dispose();
  await click('Rotate');
  await click('Continue');await phase('6. Report');
  assert.equal((await download('PNG')).subarray(1,4).toString(),'PNG');
  const formats=await page.evaluate(()=>['png','jpeg'].map(format=>{
   const canvas=document.createElement('canvas');canvas.width=400;canvas.height=300;
   const context=canvas.getContext('2d');context.fillStyle='#557722';context.fillRect(0,0,400,300);
   return canvas.toDataURL('image/'+format).split(',')[1];
  }));
  for(const [index,format] of ['png','jpeg'].entries()){
   await page.reload();
   await upload('Load local imagery',{name:'synthetic.'+format,mimeType:'image/'+format,buffer:Buffer.from(formats[index],'base64')});
   await phase('2. Calibration');await rendered();
   if(index===0){
    await point(.4,.5);await point(.6,.5);await field('Reference distance (m)').fill('20');await click('Apply reference distance');
    assert.ok((await save()).metresPerPixel>0);
   }else{await click('Skip calibration');assert.equal((await save()).metresPerPixel,null)}
   await click('Skip boundary');assert.equal(await field('Indicative range (m)').isEnabled(),index===0);
   await kind('Patrol route');await point(.43,.46);await point(.57,.46);await click('End / finish route');
   await click('Select / pan');await point(.50,.46);
   await button(/^✓ Patrol route/).waitFor();
   if(index===1){
    await planner.getByRole('button',{name:/Patrol route 0?1 · Uncalibrated/}).waitFor();
    await upload('Open JSON',{name:'wrong-source.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(planned))});
    await planner.getByText('Load the matching imagery before opening this plan.',{exact:true}).waitFor();
    assert.equal((await save()).items.length,1);
   }

   const bounds=await map.boundingBox();
   await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
   await page.mouse.wheel(0,-240);
   await page.mouse.down();await page.mouse.move(bounds.x+bounds.width/2+45,bounds.y+bounds.height/2+20,{steps:3});await page.mouse.up();
   const view=(await save()).view;
   assert.ok(view.zoom>1&&Math.abs(view.panX)>10);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: security demo, GeoTIFF/JPG/PNG imports, calibration, map transforms, boundary edits, assets, routes, layers, undo/redo, reload and PNG.');
 }finally{await browser.close();await fs.rm(dir,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1});
