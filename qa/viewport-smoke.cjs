const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require(process.env.TALOS_PLAYWRIGHT||'playwright');

async function run(){
 const browser=await chromium.launch({executablePath:process.env.TALOS_CHROMIUM});
 try{
  const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
  if(process.env.TALOS_BROWSER_ROUTES)await require(process.env.TALOS_BROWSER_ROUTES).routeDependencies(context);
  const page=await context.newPage(), errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(12000);
  const button=name=>page.getByRole('button',{name,exact:true});
  const url=process.env.TALOS_URL||'http://127.0.0.1:8768/';
  const demo=path.join(__dirname,'..','demo');
  const entries=(await fs.readdir(demo)).map(name=>({name,type:'file'}));
  await page.route(u=>u.pathname.endsWith('/contents/demo'),r=>r.fulfill({json:entries,headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.goto(url);
  await page.getByRole('button',{name:/Demo.*Explore and practise/}).click();
  await button('Open Survey Verification').click();
  await page.locator('#verification-wizard').waitFor();
  await page.getByRole('heading',{name:/Marker 1 of 8/}).waitFor();
  await page.locator('#verification-wizard').getByRole('button',{name:'Skip Validation — Training Only'}).click();
  await button('Continue to measurements').waitFor();
  assert.equal(await page.locator('#kind').inputValue(),'Total operational land');
  assert.equal(await page.locator('#mode').inputValue(),'area');
  const points=await page.evaluate(()=>{
   const c=world(canvas.width*.53,canvas.height*.47);
   const angle=Math.PI/6;
   return [[-18,-9],[18,-9],[18,9],[-18,9]].map(([x,y])=>{
    const [east,north]=rotatePair(x,y,angle);return [c[0]+east,c[1]+north];
   });
  });
  async function clickPoint(point){
   const pos=await page.evaluate(point=>screen(point),point);
   await page.locator('#map').click({position:{x:pos[0],y:pos[1]}});
  }
  for(const point of points)await clickPoint(point);
  await button('Finish drawing').click();
  await button('Continue to measurements').click();
  const fitted=await page.evaluate(()=>{
   const bounds=features[0].points.map(screen);
   return {inside:bounds.every(([x,y])=>x>=canvas.width*.095&&x<=canvas.width*.905&&y>=canvas.height*.095&&y<=canvas.height*.905),angle:mapAngle,area:measure(features[0])};
  });
  assert.equal(fitted.inside,true);
  assert.ok(Math.abs(fitted.angle-Math.PI/6)<.03);
  assert.ok(Math.abs(fitted.area-648)<12);
  assert.equal(await page.locator('#precision-controls button').getAttribute('aria-pressed'),'true');
  await page.getByLabel('Loupe corner',{exact:true}).selectOption('top-left');
  await page.getByLabel('Loupe magnification',{exact:true}).selectOption('4');
  const loupe=page.locator('#precision-loupe');
  const mapRect=await page.locator('#map').boundingBox();
  await page.mouse.move(mapRect.x+mapRect.width*.52,mapRect.y+mapRect.height*.45);
  await loupe.getByText(/4× · Native source/).waitFor();
  assert.equal(await loupe.getAttribute('data-corner'),'top-left');
  const angle=page.getByRole('spinbutton',{name:'Manual map rotation (degrees)'});
  async function dragMidpoint(i,offset){
   const [from,to]=await page.evaluate(({i,offset})=>{
    const ring=features[0].points,a=screen(ring[i]),b=screen(ring[(i+1)%ring.length]);
    const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    return [[x,y],[x+dy/len*offset,y-dx/len*offset]];
   },{i,offset});
   const box=await page.locator('#map').boundingBox();
   await page.mouse.move(box.x+from[0],box.y+from[1]);await page.mouse.down();
   await page.mouse.move(box.x+to[0],box.y+to[1],{steps:4});await page.mouse.up();
  }
  for(const degrees of [30,45,90,-37.5]){
   await angle.fill(String(degrees));await angle.press('Enter');
   const state=await page.evaluate(()=>{
    const p=features[0].points[0], [x,y]=screen(p),back=world(x,y);
    return {angle:mapAngle,error:Math.hypot(back[0]-p[0],back[1]-p[1]),area:measure(features[0])};
   });
   assert.ok(Math.abs(state.angle-degrees*Math.PI/180)<1e-10,JSON.stringify({degrees,...state}));
   assert.ok(state.error<1e-8);
   assert.equal(state.area,fitted.area);
   await page.mouse.move(mapRect.x+mapRect.width*.52,mapRect.y+mapRect.height*.45);
   assert.equal(await loupe.isVisible(),true);
   await button('Fit operational boundary').click();
   await button('Edit Operational Boundary').click();
   const before=await page.evaluate(()=>({scale,ox,oy,mapAngle}));
   await dragMidpoint(1,22);
   assert.equal(await page.evaluate(()=>features[0].points.length),5);
   await button('Cancel boundary changes').click();
   assert.equal(await page.evaluate(()=>features[0].points.length),4);
   assert.deepEqual(await page.evaluate(()=>({scale,ox,oy,mapAngle})),before);
  }
  await button('Rotate map right').click();
  await button('Rotate map left').click();
  await button('Reset to north up').click();
  assert.equal(await angle.inputValue(),'0');
  await button('Automatically align to site').click();
  await button('Fit operational boundary').click();
  await angle.fill('45');await angle.press('Enter');
  await button('Edit Operational Boundary').click();
  const midpoint=await page.evaluate(()=>{
   const [,a,b]=features[0].points;
   return [(a[0]+b[0])/2,(a[1]+b[1])/2];
  });
  await clickPoint(midpoint);
  assert.equal(await page.evaluate(()=>features[0].points.length),4);
  await dragMidpoint(1,-22);
  await dragMidpoint(1,-16);
  assert.equal(await page.evaluate(()=>features[0].points.length),6);
  await button('Undo boundary step').click();
  assert.equal(await page.evaluate(()=>features[0].points.length),5);
  await button('Redo boundary step').click();
  await button('Confirm boundary changes').click();
  assert.ok(await page.evaluate(()=>measure(features[0]))>fitted.area);
  assert.equal(await page.locator('#mode').inputValue(),'area');
  await page.locator('#mapTools').getByRole('button',{name:'Undo',exact:true}).click();
  assert.equal(await page.evaluate(()=>features[0].points.length),5);
  await page.locator('#mapTools').getByRole('button',{name:'Redo',exact:true}).click();
  assert.equal(await page.evaluate(()=>features[0].points.length),6);
  await button('Edit Operational Boundary').click();
  const fromVertex=await page.evaluate(()=>screen(features[0].points[2]));
  const mapBox=await page.locator('#map').boundingBox();
  await page.mouse.move(mapBox.x+fromVertex[0],mapBox.y+fromVertex[1]);await page.mouse.down();
  await page.mouse.move(mapBox.x+fromVertex[0]+8,mapBox.y+fromVertex[1]-5,{steps:4});await page.mouse.up();
  assert.notDeepEqual(await page.evaluate(()=>screen(features[0].points[2])),fromVertex);
  await clickPoint(await page.evaluate(()=>features[0].points[2]));
  await button('Delete selected vertex').click();
  await button('Confirm boundary changes').click();
  assert.equal(await page.evaluate(()=>features[0].points.length),5);
  await button('Review & Group').click();
  await page.locator('#measurement-review').waitFor();
  assert.equal(await page.evaluate(()=>mapAngle),Math.PI/4);
  await button('Survey Workspace').click();
  const download=page.waitForEvent('download');
  await button('Save project').click();
  const project=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
  assert.equal(project.view.mapAngle,Math.PI/4);
  assert.deepEqual(project.loupe,{enabled:true,magnification:4,corner:'top-left'});
  assert.equal(project.features[0].points.length,5);
  assert.equal(project.details.type,'training');
  assert.equal(project.verification.observations.decision.outcome,'Skipped — Training Dataset');
  assert.deepEqual(project.verification.observations.alignment,[]);
  await button('Reset to north up').click();
  await button('1. Load survey').click();
  await page.locator('#project').setInputFiles({name:'skip.talos.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  await page.waitForFunction(()=>Math.abs(mapAngle-Math.PI/4)<1e-10);
  assert.match(await page.locator('#ready').innerText(),/Validation skipped — Training dataset only/);
  await button('6. Generate report').click();
  const popup=page.waitForEvent('popup');
  await button('Generate PDF report').click();
  const report=await popup;
  await report.getByText('Validation skipped — Training dataset only',{exact:false}).last().waitFor();
  const local=await context.newPage();
  await local.goto(url);
  await local.getByRole('button',{name:/Load \/ New GIS Project/}).click({noWaitAfter:true});
  await local.locator('input[webkitdirectory]').setInputFiles(demo);
  await local.getByRole('button',{name:/Start a new survey/}).click();
  await local.getByRole('button',{name:'Open Survey Verification',exact:true}).click();
  await local.locator('#verification-wizard').waitFor();
  assert.equal(await local.getByRole('button',{name:'Skip Validation — Training Only'}).count(),0);
  await local.getByRole('button',{name:'Close wizard'}).click();
  await local.getByRole('button',{name:'Advanced Mode',exact:true}).click();
  await local.getByText('Survey details and review',{exact:true}).click();
  await local.getByLabel('Survey type',{exact:true}).selectOption('training');
  await local.getByRole('button',{name:'Survey Verification',exact:true}).click();
  assert.equal(await local.getByRole('button',{name:'Skip Validation — Training Only'}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: HQ demo skip, automatic boundary entry and fit, rotated coordinate round trips, review orientation, project download, report notice and local bypass exclusion.');
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
