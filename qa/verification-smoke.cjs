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
    await button('Load Demo Data').click();
    await button('Open Survey Verification').waitFor();
    await button('3. Define boundary').click();
    assert.equal(await button('2. Verify survey').getAttribute('aria-current'),'step');
    await button('Open Survey Verification').click();
    await page.getByLabel('Verification decision').selectOption('Verification unavailable');
    await page.getByLabel('Decision explanation').fill('No targets in public training package');
    await page.getByRole('dialog').getByLabel('Operator',{exact:true}).fill('QA operator');
    await button('Save verification decision').click();
    await button('Close').click();
    await button('Continue to boundary').click();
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
    await button('Close').click();
    await button('Standard Mode').click();
    await button('6. Generate report').click();
    const popupPromise=page.waitForEvent('popup');
    await button('Generate PDF report').click();
    const popup=await popupPromise;
    await popup.getByText(/Verification unavailable · No targets/).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: verification gate, unavailable decision, project export, shared modes and report output.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
