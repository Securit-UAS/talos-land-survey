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
  await button('Load Demo Data').click();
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
  const angle=page.getByRole('spinbutton',{name:'Manual map rotation (degrees)'});
  for(const degrees of [30,45,90,-37.5]){
   await angle.fill(String(degrees));await angle.press('Enter');
   const state=await page.evaluate(()=>{
    const p=features[0].points[0], [x,y]=screen(p),back=world(x,y);
    return {angle:mapAngle,error:Math.hypot(back[0]-p[0],back[1]-p[1]),area:measure(features[0])};
   });
   assert.ok(Math.abs(state.angle-degrees*Math.PI/180)<1e-10,JSON.stringify({degrees,...state}));
   assert.ok(state.error<1e-8);
   assert.equal(state.area,fitted.area);
  }
  await button('Rotate map right').click();
  await button('Rotate map left').click();
  await button('Reset to north up').click();
  assert.equal(await angle.inputValue(),'0');
  await button('Automatically align to site').click();
  await button('Fit operational boundary').click();
  await angle.fill('45');await angle.press('Enter');
  await button('Review & Group').click();
  await page.locator('#measurement-review').waitFor();
  assert.equal(await page.evaluate(()=>mapAngle),Math.PI/4);
  await button('Survey Workspace').click();
  const download=page.waitForEvent('download');
  await button('Save project').click();
  const project=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
  assert.equal(project.view.mapAngle,Math.PI/4);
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
  await local.locator('input[webkitdirectory]').setInputFiles(demo);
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
