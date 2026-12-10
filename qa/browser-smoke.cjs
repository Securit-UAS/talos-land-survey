// Run with a local server or deployed application and Playwright Chromium.
// TALOS_URL=https://... node qa/browser-smoke.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const {chromium} = require(process.env.TALOS_PLAYWRIGHT || 'playwright');
const url = process.env.TALOS_URL || 'http://127.0.0.1:8766/';

async function run() {
  const work = await fs.mkdtemp(path.join(os.tmpdir(),'talos-qa-'));
  let browser;
  try {
    execFileSync('python3',[path.join(__dirname,'generate-synthetic-bng.py'),work]);
    browser = await chromium.launch({executablePath:process.env.TALOS_CHROMIUM,args:['--no-sandbox']});
    const context = await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
    await context.addInitScript(()=>{try{localStorage.setItem('talos-interface','advanced')}catch{}});
    if(process.env.TALOS_BROWSER_ROUTES) await require(process.env.TALOS_BROWSER_ROUTES).routeDependencies(context);
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors = [];
    context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
    const button = (name, scope=page) => scope.getByRole('button',{name,exact:true});
    const review = page.locator('#measurement-review');
    const status = page.locator('#status');
    const rows = page.locator('#rows tr');
    let reply = true;
    page.on('dialog',async dialog=>{
      if(dialog.type()==='alert'){errors.push(dialog.message());await dialog.dismiss();return;}
      if(reply===false)await dialog.dismiss();
      else await dialog.accept(typeof reply==='string'?reply:undefined);
    });
    const find = async (selector, pattern) => assert.match(await page.locator(selector).textContent(),pattern);
    async function saveDownload(name, scope=page) {
      const result=scope.waitForEvent('download');
      await button(name,scope).click();
      return fs.readFile(await (await result).path());
    }
    async function classify(name) {
      await button('Classification').click();
      const search = page.getByPlaceholder('Search classifications…');
      await search.fill(name);
      await button(name,page.locator('#classification-menu')).click();
    }
    await page.goto(url);
    await page.keyboard.press('Escape');
    await page.getByText('Advanced / survey QA',{exact:true}).click();
    await page.locator('#tiff').setInputFiles(path.join(work,'synthetic.tif'));
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('50.00 cm'));
    await page.locator('#tfw').setInputFiles(path.join(work,'synthetic.tfw'));
    await page.waitForFunction(()=>document.querySelector('#packageSummary').textContent.includes('Agrees'));
    await page.locator('#csv').setInputFiles(path.join(work,'synthetic.csv'));
    assert.match(await status.textContent(),/EPSG:27700/);
    await button('Fit map').click();
    async function clickPoint(x,y, double=false) {
      const bounds=await page.locator('#map').boundingBox();
      const size=Math.min(bounds.width,bounds.height);
      const px=bounds.x+(bounds.width-size)/2+x*size/200;
      const py=bounds.y+(bounds.height-size)/2+(200-y)*size/200;
      if(double) await page.mouse.dblclick(px,py);
      else await page.mouse.click(px,py);
    }
    async function rectangle(kind,x1,y1,x2,y2,close=false) {
      await classify(kind);
      for(const point of [[x1,y1],[x2,y1],[x2,y2],[x1,y2]])await clickPoint(...point);
      if(close)await clickPoint(x1,y1);
      else await button('Finish drawing').click();
    }
    await button('Classification').click();
    await page.getByPlaceholder('Search classifications…').fill('nonsense text');
    await page.getByText('No matching classifications.',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#classification-menu').isVisible(),false);
    await button('Classification').click();
    await page.locator('header h1').click();
    assert.equal(await page.locator('#classification-menu').isVisible(),false);
    await rectangle('Total operational land',40,40,140,140,true);
    assert.match(await rows.first().innerText(),/10000\.00 m²/);
    await classify('General distance');
    assert.equal(await page.locator('#mode').inputValue(),'line');
    await clickPoint(41,41);
    reply=false;
    await classify('Hardstanding');
    assert.equal(await page.locator('#mode').inputValue(),'line');
    await page.keyboard.press('Escape');
    reply=true;
    await clickPoint(139,41);
    await button('Finish drawing').click();
    assert.match(await rows.nth(1).innerText(),/100\.00 m/);
    await classify('General distance');
    await clickPoint(70,41);
    await clickPoint(70,139,true);
    assert.match(await rows.nth(2).innerText(),/100\.00 m/);
    for(const ends of [[[140,80],[80,140]],[[80,140],[140,80]]]){
      await classify('Grassland and landscaping');
      await button('Trace boundary').click();
      for(const p of ends)await clickPoint(...p);
      await button('Finish drawing').click();
      assert.match(await rows.nth(3).innerText(),/1800\.00 m²/);
      await button('Undo',page.locator('#mapTools')).click();
    }
    await rectangle('Car parking',60,60,80,80);
    await rectangle('Roads and vehicle access',90,40,100,140);
    await rectangle('Building footprint',120,120,160,160);
    // Use the coordinate editor for corners without synthetic GCP markers.
    await rectangle('Hardstanding',110,55,130,75);
    await page.locator('#editPoints').fill('450070,350070\n450089,350070\n450089,350090\n450070,350090');
    await page.locator('#apply').click();
    const recon='aside section:has(h2:text-is("Land reconciliation"))';
    await find(recon,/Overlapping land: 100\.00/);
    await find(recon,/Unique classified: 2080\.00/);
    await find(recon,/Unclassified: 7920\.00/);
    await find(recon,/Outside boundary: 1200\.00/);
    await button('Measurement Review').click();
    const progress=page.locator('#classification-progress');
    await find('#classification-progress',/Percentage classified20\.8%/);
    await find('#classification-progress',/Overlapping measurement area100\.00 m²/);
    await button('Classify remaining land',progress).click();
    await button('Cancel',page.getByRole('dialog')).click();
    await button('Survey Workspace').click();
    await classify('Grassland and landscaping');
    await button('Fill gaps').click();
    const gaps=page.getByRole('dialog');
    await gaps.locator('select').nth(1).selectOption('Grassland and landscaping');
    await button('Apply type to selected gaps',gaps).click();
    await button('Preview selected gaps',gaps).click();
    await button('Apply reviewed changes',gaps).click();
    await find(recon,/Unclassified: 0\.00/);
    await button('Undo',page.locator('#mapTools')).click();
    await find(recon,/Unclassified: 7920\.00/);
    await button('Redo',page.locator('#mapTools')).click();
    await find(recon,/Unclassified: 0\.00/);
    assert.equal(await rows.count(),9);
    await rows.nth(3).locator('td').first().click();
    await button('Lock feature').click();
    await button('Hide feature').click();
    await page.getByText('Survey details and review',{exact:true}).click();
    await page.getByLabel('Boundary provenance',{exact:true}).fill('Synthetic coordinates');
    const bounds=await page.locator('#map').boundingBox();
    await page.mouse.move(bounds.x+bounds.width*.55,bounds.y+bounds.height*.5);
    await page.mouse.wheel(0,-160);
    const viewBeforeReview=JSON.parse(await saveDownload('Save project')).view;
    await button('Measurement Review').click();
    await find('#classification-progress',/Percentage classified100\.0%/);
    await find('#classification-progress',/Geometry review required: overlapping measurements; measurements outside/);
    assert.equal(await page.locator('main').isVisible(),false);
    assert.equal(await review.getByLabel('Classification for F004',{exact:true}).isEnabled(),false);
    await review.getByLabel('Select F005',{exact:true}).check();
    const matching=review.getByLabel('Match visible results by');
    await matching.selectOption('name');
    await button('Select matching',review).click();
    assert.match(await review.innerText(),/selected ·.*summed/);
    const hiddenClass=await review.getByLabel('Classification for F004',{exact:true}).inputValue();
    await review.getByLabel('Select classification',{exact:true}).selectOption(hiddenClass);
    await button('Select all visible results',review).click();
    assert.equal(await review.getByLabel('Select F004',{exact:true}).isChecked(),false);
    await button('Clear selection',review).click();
    await review.getByLabel('Select classification',{exact:true}).selectOption('');
    await review.getByLabel('Select F005',{exact:true}).check();
    await review.getByLabel('Select F006',{exact:true}).check();
    await review.getByLabel('Group name',{exact:true}).fill('Training parcels');
    await button('Group selected',review).click();
    reply=true;
    await find('#measurement-review',/2600\.00 m² summed/);
    assert.equal(await review.getByLabel('Name for F005',{exact:true}).count(),0);
    await button('Expand Training parcels (2)',review).click();
    reply='Measured parcels';
    await button('Rename group',review).click();
    reply=true;
    await review.getByLabel('Name for F005',{exact:true}).fill('Access strip');
    await review.getByLabel('Name for F005',{exact:true}).press('Tab');
    await review.getByLabel('Surface material for F005',{exact:true}).selectOption('Asphalt / tarmac');
    await review.getByText('Advanced review tools',{exact:true}).click();
    await review.getByLabel('Select group Measured parcels',{exact:true}).check();
    await review.getByLabel('Bulk classification',{exact:true}).selectOption('Hardstanding');
    assert.match(await review.getByRole('row').filter({has:page.getByRole('cell',{name:'Hardstanding',exact:true})}).last().innerText(), /1780\.00 m²/);
    await review.getByLabel('Select classification',{exact:true}).selectOption('Hardstanding');
    await button('Clear selection',review).click();
    await button('Select filtered classification',review).click();
    assert.equal(await review.getByLabel('Select F005',{exact:true}).isChecked(),true);
    await button('Zoom to selected geometry',review).click();
    await review.getByLabel('Select classification',{exact:true}).selectOption('');
    await button('Undo',review).click();
    await button('Redo',review).click();
    await button('Survey Workspace').click();
    const saved=await saveDownload('Save project');
    const project=JSON.parse(saved);
    assert.deepEqual(project.view,viewBeforeReview);
    assert.equal(project.details.boundarySource,'Synthetic coordinates');
    assert.equal(project.features[3].locked,true);
    assert.ok(project.features.some(f=>f.holes?.length));
    assert.equal(project.features[4].reviewGroupName,'Measured parcels');
    const projectPath=path.join(work,'survey.talos.json');
    await fs.writeFile(projectPath,saved);
    await page.getByLabel('Boundary provenance',{exact:true}).fill('Unsaved');
    reply=false;
    await page.locator('#project').setInputFiles(projectPath);
    assert.equal(await page.getByLabel('Boundary provenance',{exact:true}).inputValue(),'Unsaved');
    reply=true;
    await page.locator('#project').setInputFiles(projectPath);
    await page.waitForFunction(()=>document.querySelector('[aria-label="Boundary provenance"]').value==='Synthetic coordinates');
    assert.equal(await rows.count(),9);
    const csv=(await saveDownload('CSV schedule')).toString();
    assert.match(csv,/Measured parcels/);
    assert.match(csv,/Asphalt \/ tarmac/);
    await button('Fit map').click();
    await rectangle('Excluded land',103,73,113,83);
    await find(recon,/Excluded within operational land: (?!0\.00)/);
    await button('Undo',page.locator('#mapTools')).click();
    await classify('Custom');
    await page.locator('#custom').fill('QA observation');
    await button('Point',page.locator('#mapTools')).click();
    await clickPoint(60,60);
    assert.match(await rows.last().innerText(),/QA observation.*450060\.000, 350060\.000/s);
    await button('Undo',page.locator('#mapTools')).click();
    const annotated=await saveDownload('Annotated PNG'), clean=await saveDownload('Clean PNG');
    assert.equal(annotated.subarray(1,4).toString(),'PNG');
    assert.equal(annotated.readUInt32BE(16),2400);
    assert.equal(annotated.readUInt32BE(20),1500);
    assert.equal(clean.subarray(1,4).toString(),'PNG');
    assert.notDeepEqual(annotated,clean);
    await page.mouse.move(bounds.x+bounds.width*.52,bounds.y+bounds.height*.5);
    await page.mouse.wheel(0,-350);
    assert.deepEqual(await saveDownload('Annotated PNG'),annotated,'export framing should ignore workspace zoom');
    const reportEvent=page.waitForEvent('popup');
    await button('Print / PDF report').click();
    const report=await reportEvent;
    await report.getByRole('heading',{name:'Grouped measurement schedule'}).waitFor();
    assert.match(await report.locator('body').innerText(),/Desktop interpretation/);
    assert.match(await report.locator('body').innerText(),/Measured parcels/);
    assert.match(await report.locator('body').innerText(),/Land classification progress/);
    const pdf=await report.pdf({preferCSSPageSize:true});
    assert.match(pdf.subarray(0,8).toString(),/^%PDF/);
    const editing=JSON.parse(saved);
    const area=(kind,points,extra={})=>({type:'area',kind,color:'#f87171',points,...extra});
    editing.features=[
      area('Total operational land',[[450030,350030],[450130,350030],[450130,350130],[450030,350130]],{locked:true}),
      area('Building footprint',[[450050,350050],[450070,350050],[450070,350070],[450050,350070]],{
        holes:[[[450057,350057],[450063,350057],[450063,350063],[450057,350063]]]
      }),
      area('Building footprint',[[450122,350073],[450129,350073],[450129,350087],[450122,350087]]),
      {type:'line',kind:'General distance',color:'#ffffff',points:[[450086,350065],[450106,350065]]},
      {type:'point',kind:'Control',color:'#ffffff',points:[[450096,350072]]}
    ];
    await page.locator('#project').setInputFiles({name:'midpoints.talos.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(editing))});
    await page.getByText('Advanced / survey QA',{exact:true}).evaluate(node=>node.parentElement.open).then(async open=>{if(!open)await page.getByText('Advanced / survey QA',{exact:true}).click()});
    const rotation=page.getByRole('spinbutton',{name:'Manual map rotation (degrees)'});
    await rotation.fill('30');await rotation.press('Enter');
    await button('Fit operational boundary').click();
    async function dragGrid(from,to,nudge=0){
      const [a,b]=await page.evaluate(([from,to])=>[screen(from),screen(to)],[from,to]);
      const box=await page.locator('#map').boundingBox();
      await page.mouse.move(box.x+a[0],box.y+a[1]);await page.mouse.down();
      await page.mouse.move(box.x+b[0]+nudge,box.y+b[1],{steps:4});await page.mouse.up();
    }
    await button('Edit Operational Boundary').click();
    assert.equal(await button('Delete selected vertex').isDisabled(),true);
    await button('Unlock boundary').click();
    await dragGrid([450130,350080],[450115,350080]);
    await button('Confirm boundary changes').click();
    await find(recon,/Outside boundary: (?!0\.00)/);
    assert.ok(Math.abs(await page.evaluate(()=>measure(features[0]))-9250)<15);
    await button('Undo',page.locator('#mapTools')).click();
    assert.equal(await page.evaluate(()=>measure(features[0])),10000);
    await button('Undo',page.locator('#mapTools')).click();
    assert.equal(await page.evaluate(()=>features[0].locked),true);
    await rows.nth(1).locator('td').first().click();
    await dragGrid([450060,350057],[450060,350055]);
    assert.equal(await page.evaluate(()=>features[1].holes[0].length),5);
    assert.ok(Math.abs(await page.evaluate(()=>measure(features[1]))-358)<1);
    assert.equal(await page.evaluate(()=>measure(features[2])),98);
    await rows.nth(3).locator('td').first().click();
    await dragGrid([450096,350065],[450096,350072],2);
    assert.deepEqual(await page.evaluate(()=>features[3].points[1]),[450096,350072]);
    assert.ok(Math.abs(await page.evaluate(()=>measure(features[3]))-2*Math.sqrt(149))<1e-8);
    await button('Undo',page.locator('#mapTools')).click();
    assert.equal(await page.evaluate(()=>measure(features[3])),20);
    await button('Measurement Review').click();
    for(const criterion of ['kind','surface','combined','name']){
      await button('Clear selection',review).click();
      await review.getByLabel('Select F002',{exact:true}).check();
      await review.getByLabel('Match visible results by',{exact:true}).selectOption(criterion);
      await button('Select matching',review).click();
      assert.equal(await review.getByLabel('Select F003',{exact:true}).isChecked(),true);
      assert.equal(await review.getByLabel('Select F004',{exact:true}).isChecked(),false);
    }
    await review.getByLabel('Select F004',{exact:true}).check();
    assert.equal(await button('Group selected',review).isDisabled(),true);
    await button('Survey Workspace').click();
    console.log('PASS geometry editing: rotated boundary reduction, locked boundary, hole midpoint, isolated component, snapped polyline and exact length.');
    const loadTest=JSON.parse(saved);
    loadTest.site='Synthetic schedule load test';
    loadTest.features=[project.features[0],...Array.from({length:250},(_,i)=>{
      const x=450040+(i%25)*4, y=350040+Math.floor(i/25)*4;
      return {type:'area',kind:'Hardstanding',color:'#eab308',points:[[x,y],[x+2,y],[x+2,y+2],[x,y+2]]};
    })];
    const loadPath=path.join(work,'load.talos.json');
    await fs.writeFile(loadPath,JSON.stringify(loadTest));
    const loadStart=Date.now();
    await page.locator('#project').setInputFiles(loadPath);
    await page.waitForFunction(()=>document.querySelectorAll('#rows tr').length===251);
    await find(recon,/Unique classified: 1000\.00/);
    await button('Measurement Review').click();
    await review.getByLabel('Name for F251',{exact:true}).waitFor();
    console.log('Loaded and opened review for 251 synthetic features in '+(Date.now()-loadStart)+' ms.');
    console.log('PASS synthetic: registration, actual map clicks, first-vertex closure, vertex and edge snap, both trace directions, double-click, reconciliation, holes and disjoint fill, history, review locks, group editing, metadata, project reopen, CSV, PNG and PDF.');

    const demo=await context.newPage();
    demo.on('pageerror',e=>errors.push(e.message));
    demo.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
    await demo.setViewportSize({width:1280,height:800});
    await demo.goto(url);
    await demo.getByRole('button',{name:/Demo.*Explore and practise/}).click();
    await demo.locator('dialog[open]').waitFor({state:'hidden',timeout:25000});
    assert.match(await demo.locator('#ready').innerText(),/TRAINING DATA/);
    assert.match(await demo.locator('#packageSummary').textContent(),/capture: Nov 06, 2026|capture: \w+ \d+, \d{4}/);
    const demoBounds=await demo.locator('#map').boundingBox();
    await button('Draw area',demo).click();
    for(const [x,y] of [[.43,.42],[.59,.42],[.59,.65],[.43,.65]])await demo.mouse.click(demoBounds.x+demoBounds.width*x,demoBounds.y+demoBounds.height*y);
    await button('Finish drawing',demo).click();
    assert.equal(await demo.locator('#rows tr').count(),1);
    await button('Hide sidebar',demo).click();
    await button('Show sidebar',demo).click();
    await button('Measurement Review',demo).click();
    await demo.getByLabel('Select F001',{exact:true}).check();
    await demo.getByText('Advanced review tools',{exact:true}).click();
    await button('Zoom to selected geometry',demo).click();
    await button('Survey Workspace',demo).click();
    const demoEvent=demo.waitForEvent('popup');
    await button('Print / PDF report',demo).click();
    const demoReport=await demoEvent;
    await demoReport.getByText('TRAINING DATA — NOT FOR COMMERCIAL USE',{exact:true}).first().waitFor();
    assert.match((await demoReport.pdf({preferCSSPageSize:true})).subarray(0,8).toString(),/^%PDF/);
    const listing=url=>url.hostname==='api.github.com'&&url.pathname.endsWith('/contents/demo');
    await demo.route(listing, async route=>{
      const entries=process.env.TALOS_DEMO_LISTING
        ? JSON.parse(await fs.readFile(process.env.TALOS_DEMO_LISTING,'utf8'))
        : await (await route.fetch()).json();
      await route.fulfill({json:entries.filter(entry=>!/\.(tfw|csv)$/i.test(entry.name)),
        headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await demo.reload();
    await demo.getByRole('button',{name:/Demo.*Explore and practise/}).click();
    await demo.locator('dialog[open]').waitFor({state:'hidden',timeout:25000});
    assert.match(await demo.locator('#packageSummary').textContent(),/tfw: Not supplied/);
    assert.match(await demo.locator('#packageSummary').textContent(),/control: No control supplied/);
    assert.deepEqual(errors,[]);
    console.log('PASS demo: original file discovery and report parse, training marking, drawing, sidebar, selection/preview, print output, no uncaught page errors at 1440×900 and 1280×800.');
  } finally {
    await browser?.close();
    await fs.rm(work,{recursive:true,force:true});
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
