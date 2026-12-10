const assert = require('node:assert/strict');
const {chromium} = require(process.env.TALOS_PLAYWRIGHT || 'playwright');

async function run() {
  const browser = await chromium.launch({executablePath:process.env.TALOS_CHROMIUM});
  try {
    const context = await browser.newContext({acceptDownloads:true});
    if(process.env.TALOS_BROWSER_ROUTES) await require(process.env.TALOS_BROWSER_ROUTES).routeDependencies(context);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    const button = name=>page.getByRole('button',{name,exact:true});
    await page.goto(process.env.TALOS_URL || 'http://127.0.0.1:8768/');
    await page.getByRole('button',{name:/Demo.*Explore and practise/}).click();
    await button('Open Survey Verification').click();
    await page.getByRole('heading',{name:'No survey markers were imported'}).waitFor({timeout:8000}).catch(async error=>{
      console.error(await page.locator('dialog[open]').allTextContents(),errors);
      throw error;
    });
    assert.equal(await button('2. Verify survey').getAttribute('aria-current'),'step');
    await page.getByLabel('Verification decision').selectOption('Verification unavailable');
    await page.getByLabel('Decision explanation').fill('No targets in public training package');
    await page.getByRole('dialog').getByLabel('Operator',{exact:true}).fill('QA operator');
    await button('Confirm decision & continue').click();
    assert.equal(await button('3. Define boundary').getAttribute('aria-current'),'step');
    assert.equal(await button('Continue to measurements').isDisabled(),true);
    const downloadPromise=page.waitForEvent('download');
    await button('Save project').click();
    const path=await (await downloadPromise).path();
    const saved=JSON.parse(await require('node:fs/promises').readFile(path,'utf8'));
    assert.equal(saved.verification.observations.decision.outcome,'Verification unavailable');
    assert.equal(saved.features.length,0);
    await button('1. Load survey').click();
    await page.locator('#project').setInputFiles({name:'training.talos.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
    await page.getByText('Verification unavailable',{exact:false}).first().waitFor();
    await button('Advanced Mode').click();
    await button('Survey Verification').click();
    assert.equal(await page.getByLabel('Decision explanation').inputValue(),'No targets in public training package');
    await button('Close wizard').click();
    await button('Standard Mode').click();
    await button('6. Generate report').click();
    const popupPromise=page.waitForEvent('popup');
    await button('Generate PDF report').click();
    const popup=await popupPromise;
    await popup.getByText(/Verification unavailable · No targets/).waitFor();
    const fs=require('node:fs/promises'), pathModule=require('node:path');
    const fixture=await fs.mkdtemp(pathModule.join(require('node:os').tmpdir(),'talos-wizard-'));
    try{
      require('node:child_process').execFileSync('python3',[pathModule.join(__dirname,'generate-synthetic-bng.py'),fixture]);
      await fs.writeFile(pathModule.join(fixture,'synthetic.csv'),'Name,Easting,Northing\nP10,450080,350060\nP2,450060,350060\nP1,450040,350040\n');
      const survey=await context.newPage();
      survey.on('pageerror',error=>errors.push(error.message));
      const click=name=>survey.getByRole('button',{name,exact:true}).click();
      await survey.goto(process.env.TALOS_URL || 'http://127.0.0.1:8768/');
      const hosted=await context.newPage();
      hosted.on('pageerror',error=>errors.push(error.message));
      const demoDir=pathModule.join(__dirname,'..','demo');
      const reportName=(await fs.readdir(demoDir)).find(name=>name.endsWith('.pdf'));
      const assets={
        'Replacement imagery.TIFF':pathModule.join(fixture,'synthetic.tif'),
        'Alignment.TFW':pathModule.join(fixture,'synthetic.tfw'),
        'Field control.CSV':pathModule.join(fixture,'synthetic.csv'),
        'Processing.PDF':pathModule.join(demoDir,reportName)
      };
      let ambiguous=true;
      await hosted.route(url=>url.pathname.endsWith('/contents/demo'),route=>route.fulfill({
        json:[...Object.keys(assets),'README.md',...(ambiguous?['Competing.tif']:[])].map(name=>({name,type:'file',sha:'fixture'})),
        headers:{'Access-Control-Allow-Origin':'*'}
      }));
      await hosted.route(url=>url.pathname.includes('/demo/'),route=>route.fulfill({
        path:assets[decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop())]
      }));
      await hosted.goto(process.env.TALOS_URL || 'http://127.0.0.1:8768/');
      const load=hosted.getByRole('button',{name:'Load Demo Data'});
      await hosted.getByRole('button',{name:/Demo.*Explore and practise/}).click();
      await hosted.getByText(/Multiple GeoTIFF files/).waitFor();
      ambiguous=false;
      await load.click();
      await hosted.getByRole('button',{name:'Open Survey Verification',exact:true}).click();
      await hosted.getByRole('heading',{name:/Marker 1 of 3 · P1 ·/}).waitFor();
      await hosted.locator('#verification-wizard summary').filter({hasText:'Survey import summary'}).click();
      await hosted.getByText('Replacement imagery.TIFF',{exact:true}).last().waitFor();
      await hosted.getByText(/3 imported ·/).last().waitFor();
      await hosted.getByText(/Imported · Survey team must confirm/).last().waitFor();
      await hosted.getByRole('dialog').getByText('TRAINING DATA — NOT FOR COMMERCIAL USE',{exact:true}).waitFor();
      await survey.getByRole('button',{name:/Load \/ New GIS Project/}).click();
      await survey.locator('input[webkitdirectory]').setInputFiles(fixture);
      await survey.getByRole('button',{name:/Start a new survey/}).click();
      await click('Open Survey Verification');
      await survey.getByRole('heading',{name:/Marker 1 of 3 · P1 ·/}).waitFor();
      await survey.getByText(/609.6 × 609.6 mm/).waitFor();
      await survey.getByRole('dialog').getByLabel('Operator',{exact:true}).fill('Marker QA');
      const view=survey.getByLabel('Interactive survey marker overlay');
      async function drag(a,b){
        await view.scrollIntoViewIfNeeded();
        const {x,y,width,height}=await view.boundingBox();
        const pointer=([u,v])=>survey.mouse.move(x+u*width/840,y+v*height/360);
        await pointer(a);await survey.mouse.down();await pointer(b);await survey.mouse.up();
      }
      const lock=survey.getByLabel('Lock square');
      assert.equal(await lock.isChecked(),true);
      assert.equal(await survey.locator('#verification-wizard details').last().getAttribute('open'),null);
      const aligned=survey.getByRole('button',{name:'Aligned',exact:true});
      const tint=()=>aligned.evaluate(node=>getComputedStyle(node).backgroundColor);
      const baseTint=await tint();await aligned.hover();assert.notEqual(await tint(),baseTint);
      await click('Discrepancy');
      assert.equal(await survey.getByLabel('Observation (optional)').isVisible(),true);
      await click('Aligned');
      assert.equal(await aligned.getAttribute('aria-pressed'),'true');
      assert.equal(await aligned.locator('.selection-tick').isVisible(),true);
      await drag([490,250],[513,273]);
      const scaled=(await survey.getByText(/mm · Δ/).innerText()).match(/^(\d+\.\d+) × (\d+\.\d+) mm/);
      assert.ok(Math.abs(Number(scaled[1])-809.6)<5,scaled[0]);
      assert.equal(scaled[1],scaled[2]);
      await click('Reset overlay');
      await lock.uncheck();
      await drag([420,180],[430,185]);
      await drag([500,185],[523,185]);
      await survey.getByText(/809.[0-9] × 609.6 mm|810.[0-9] × 609.6 mm/).waitFor();
      await drag([430,89],[526,185]);
      await click('Aligned');
      await survey.getByLabel('I checked the overlay against the visible marker').check();
      await click('Confirm & Next');
      await survey.getByRole('heading',{name:/Marker 2 of 3 · P2 ·/}).waitFor();
      await click('Previous');
      await survey.getByText('Previously recorded: Visually aligned').waitFor();
      await survey.getByText(/809.[0-9] × 609.6 mm|810.[0-9] × 609.6 mm/).waitFor();
      await click('Confirm & Next');
      await click('Not Visible');
      assert.equal(await survey.getByLabel('I checked the overlay against the visible marker').isDisabled(),true);
      await click('Confirm & Next');
      await survey.getByRole('heading',{name:/Marker 3 of 3 · P10 ·/}).waitFor();
      await click('Skip with Reason');
      await survey.getByLabel('Marker notes').fill('Obscured by shadow');
      await click('Skip with Reason');
      await survey.getByRole('heading',{name:'Verification summary · 3 of 3 recorded'}).waitFor();
      await survey.getByLabel('Verification decision').selectOption('Completed with limitations');
      await survey.getByLabel('Decision explanation').fill('Synthetic overlay interaction check');
      await click('Confirm decision & continue');
      assert.equal(await survey.locator('#mode').inputValue(),'area');
      assert.equal(await survey.locator('#kind').inputValue(),'Total operational land');
      const exported=survey.waitForEvent('download');await click('Save project');
      const snapshot=JSON.parse(await fs.readFile(await (await exported).path(),'utf8'));
      const [first,second,third]=snapshot.verification.observations.alignment;
      assert.ok(Math.abs(first.dimensions.width-809.6)<2);
      assert.ok(Math.abs(first.dimensions.overlay.a-Math.PI/2)<.05);
      assert.ok(Math.abs(first.dimensions.overlay.x-10/230)<.01);
      assert.equal(second.status,'Target not identifiable');
      assert.equal(third.notes,'Obscured by shadow');
      assert.equal(snapshot.features.length,0);
      await click('1. Load survey');
      await survey.locator('#project').setInputFiles({name:'markers.talos.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(snapshot))});
      await click('Advanced Mode');await click('Survey Verification');
      await survey.getByRole('heading',{name:'Verification summary · 3 of 3 recorded'}).waitFor();
      await click('P1 · Visually aligned');
      await survey.getByText(/809.[0-9] × 609.6 mm|810.[0-9] × 609.6 mm/).waitFor();
    }finally{await fs.rm(fixture,{force:true,recursive:true})}
    assert.deepEqual(errors,[]);
    console.log('PASS: automatic wizard and marker ordering, overlay drag/resize/rotation, previous, skip, decisions, boundary activation, reopen, shared modes and report output.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
