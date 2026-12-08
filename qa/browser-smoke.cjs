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
    if(process.env.TALOS_BROWSER_ROUTES) await require(process.env.TALOS_BROWSER_ROUTES).routeDependencies(context);
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const errors = [];
    context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    page.on('pageerror',e=>errors.push(e.message));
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
    await button('Close / manual import').click();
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
    await rectangle('Total operational land',40,40,140,140,true);
    assert.match(await rows.first().innerText(),/10000\.00 m²/);
    await classify('General distance');
    assert.equal(await page.locator('#mode').inputValue(),'line');
    for(const p of [[41,41],[139,41]])await clickPoint(...p);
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
    await classify('Grassland and landscaping');
    await button('Fill remaining land').click();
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
    await button('Measurement Review').click();
    assert.equal(await page.locator('main').isVisible(),false);
    assert.equal(await review.getByLabel('Classification for F004',{exact:true}).isEnabled(),false);
    await review.getByLabel('Select F005',{exact:true}).check();
    await review.getByLabel('Select F006',{exact:true}).check();
    reply='Training parcels';
    await button('Group selected',review).click();
    reply=true;
    await find('#measurement-review',/2600\.00 m² summed/);
    await button('Collapse Training parcels (2)',review).click();
    assert.equal(await review.getByLabel('Name for F005',{exact:true}).count(),0);
    await button('Expand Training parcels (2)',review).click();
    reply='Measured parcels';
    await button('Rename group',review).click();
    reply=true;
    await review.getByLabel('Name for F005',{exact:true}).fill('Access strip');
    await review.getByLabel('Name for F005',{exact:true}).press('Tab');
    await review.getByLabel('Surface material for F005',{exact:true}).selectOption('Asphalt / tarmac');
    await review.getByLabel('Bulk classification',{exact:true}).selectOption('Hardstanding');
    assert.match(await review.getByRole('row').filter({has:page.getByRole('cell',{name:'Hardstanding',exact:true})}).last().innerText(), /1780\.00 m²/);
    await button('Zoom to selected geometry',review).click();
    await button('Undo',review).click();
    await button('Redo',review).click();
    await button('Survey Workspace').click();
    const saved=await saveDownload('Save project');
    const project=JSON.parse(saved);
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
    const annotated=await saveDownload('Annotated PNG'), clean=await saveDownload('Clean PNG');
    assert.equal(annotated.subarray(1,4).toString(),'PNG');
    assert.equal(clean.subarray(1,4).toString(),'PNG');
    assert.notDeepEqual(annotated,clean);
    const reportEvent=page.waitForEvent('popup');
    await button('Print / PDF report').click();
    const report=await reportEvent;
    await report.getByRole('heading',{name:'Grouped measurement schedule'}).waitFor();
    assert.match(await report.locator('body').innerText(),/Desktop interpretation/);
    assert.match(await report.locator('body').innerText(),/Measured parcels/);
    const pdf=await report.pdf({preferCSSPageSize:true});
    assert.match(pdf.subarray(0,8).toString(),/^%PDF/);
    console.log('PASS synthetic: registration, actual map clicks, first-vertex closure, vertex and edge snap, both trace directions, double-click, reconciliation, holes and disjoint fill, history, review locks, group editing, metadata, project reopen, CSV, PNG and PDF.');

    const demo=await context.newPage();
    demo.on('pageerror',e=>errors.push(e.message));
    await demo.setViewportSize({width:1280,height:800});
    await demo.goto(url);
    await button('Load Demo Data',demo).click();
    await demo.locator('dialog').waitFor({state:'hidden',timeout:25000});
    assert.match(await demo.locator('#ready').innerText(),/TRAINING DATA/);
    assert.match(await demo.locator('#packageSummary').textContent(),/capture: Nov 06, 2026|capture: \w+ \d+, \d{4}/);
    const bounds=await demo.locator('#map').boundingBox();
    await button('Draw area',demo).click();
    for(const [x,y] of [[.43,.42],[.59,.42],[.59,.65],[.43,.65]])await demo.mouse.click(bounds.x+bounds.width*x,bounds.y+bounds.height*y);
    await button('Finish drawing',demo).click();
    assert.equal(await demo.locator('#rows tr').count(),1);
    await button('Hide sidebar',demo).click();
    await button('Show sidebar',demo).click();
    await button('Measurement Review',demo).click();
    await demo.getByLabel('Select F001',{exact:true}).check();
    await button('Zoom to selected geometry',demo).click();
    await button('Survey Workspace',demo).click();
    const demoEvent=demo.waitForEvent('popup');
    await button('Print / PDF report',demo).click();
    const demoReport=await demoEvent;
    await demoReport.getByText('TRAINING DATA — NOT FOR COMMERCIAL USE',{exact:true}).first().waitFor();
    assert.match((await demoReport.pdf({preferCSSPageSize:true})).subarray(0,8).toString(),/^%PDF/);
    assert.deepEqual(errors,[]);
    console.log('PASS demo: original file discovery and report parse, training marking, drawing, sidebar, selection/preview, print output, no uncaught page errors at 1440×900 and 1280×800.');
  } finally {
    await browser?.close();
    await fs.rm(work,{recursive:true,force:true});
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
