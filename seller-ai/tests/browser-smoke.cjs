/* Run from seller-ai with the repository's Playwright dev dependency installed. */
const assert = require('node:assert/strict');
const { createHmac, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright');

async function main() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seller-ai-browser-'));
  const database = path.join(directory, 'catalogue.sqlite3');
  const port = process.env.SELLER_AI_TEST_PORT || '5072';
  const base = `http://127.0.0.1:${port}/vidyora-ai/`;
  const signingKey = randomBytes(32).toString('hex');
  const env = { ...process.env, SELLER_AI_DB: database, SELLER_AI_PROVIDERS: 'development', SELLER_AI_SSO_SECRET: signingKey,
    SELLER_AI_PREFIX: '/vidyora-ai', SELLER_AI_SECURE_COOKIE: '0', SELLER_AI_STANDALONE_SIGN_IN: '1' };
  const python = '.venv/bin/python';
  const password = 'browser-fixture-passphrase';
  execFileSync(python, ['-c', `
from seller_ai.db import connect, database_path, initialize, create_owner
from PIL import Image
database = database_path()
initialize(database)
create_owner(connect(database), "browser@example.test", "${password}", "Browser test")
Image.new("RGB", (40, 30), "blue").save(database.with_suffix(".png"))
`], { env });
  const server = spawn(python, ['-m', 'flask', '--app', 'seller_ai.app', 'run', '--port', port], { env, stdio: 'ignore' });
  let browser;
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      const response = await fetch(base + 'api/health').catch(() => null);
      if (response?.ok) break;
      if (attempt === 59) throw new Error('Seller AI failed to start on the test port.');
      await delay(200);
    }
    browser = await chromium.launch({ executablePath: process.env.SELLER_AI_BROWSER_EXECUTABLE || undefined });
    const local = await browser.newPage();
    await local.goto(base);
    await local.getByLabel('Email').fill('browser@example.test');
    await local.getByLabel('Password').fill(password);
    await local.getByRole('button', { name: 'Sign in' }).click();
    await local.getByRole('heading', { name: 'Workspace overview' }).waitFor();
    await local.close();
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    const runWorker = () => execFileSync(python, ['-m', 'flask', '--app', 'seller_ai.app', 'worker', '--once'], { env });
    async function openTool(name) {
      const more = page.getByText('More tools', { exact: true });
      if (!await more.evaluate((node) => node.parentElement.open)) await more.click();
      await page.getByRole('link', { name, exact: true }).click();
    }
    page.on('pageerror', (error) => errors.push(error.message));
    const payload = Buffer.from(JSON.stringify({
      email: 'browser@example.test', name: 'Browser test', exp: Math.floor(Date.now() / 1000) + 30,
    })).toString('base64url');
    const signature = createHmac('sha256', signingKey).update(payload).digest('base64url');
    await page.goto(base + 'api/sso/consume?token=' + payload + '.' + signature);
    await page.getByRole('heading', { name: 'Workspace overview' }).waitFor();

    await page.getByRole('link', { name: 'Add product' }).last().click();
    await page.getByRole('link', { name: 'Enter manually' }).click();
    await page.getByLabel('Seller SKU').fill('BROWSER-SHIRT-001');
    await page.getByPlaceholder('Add any details you know about the product').fill('Blue shirt');
    await page.locator('#new-images').setInputFiles(database.replace('.sqlite3', '.png'));
    await page.getByRole('button', { name: 'Create draft' }).click();
    await page.getByRole('heading', { name: 'Product mapping studio' }).waitFor();
    await page.locator('.gallery img').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Analyse with AI' }).click();
    await page.getByRole('link', { name: 'View processing jobs' }).click();
    await page.getByRole('button', { name: 'Pause workspace queue' }).click();
    await page.getByRole('button', { name: 'Resume workspace queue' }).waitFor();
    execFileSync(python, ['-m', 'flask', '--app', 'seller_ai.app', 'worker', '--once'], { env });
    await page.getByText('Queued', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Resume workspace queue' }).click();
    await page.getByRole('button', { name: 'Pause workspace queue' }).waitFor();
    execFileSync(python, ['-m', 'flask', '--app', 'seller_ai.app', 'worker', '--once'], { env });
    await page.getByRole('button', { name: 'Refresh' }).click();
    await page.getByText('Completed', { exact: true }).waitFor();
    await page.getByRole('link', { name: /^Notifications/ }).click();
    await page.getByText('1 unread', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Mark all read' }).click();
    await page.getByText('0 unread', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'BROWSER-SHIRT-001' }).click();
    await page.getByRole('heading', { name: 'Product mapping studio' }).waitFor();
    const productRoute = new URL(page.url()).hash;
    // Premium category picker keeps the native <select> for value; assert via the control.
    const productType = page.locator('.category-picker select').last();
    await productType.waitFor();
    assert.equal(await productType.inputValue(), 'shirt');
    await page.getByRole('checkbox', { name: 'Verify Name', exact: true }).check();
    await page.getByRole('button', { name: 'Approve product' }).click();
    await page.getByText('Product approved.').waitFor();
    await page.getByText(/unverified suggestions stay out of marketplace files|Required catalogue fields are verified/).waitFor();

    await openTool('Bulk import');
    await page.locator('#catalogue-file').setInputFiles({
      name: 'catalogue.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Seller SKU,Product Name,Category\nBROWSER-RING,Simple Ring,Ring\n'),
    });
    await page.getByRole('button', { name: 'Preview workbook' }).click();
    await page.getByRole('cell', { name: 'Seller SKU', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Prepare import preview' }).click();
    await page.getByText('Waiting for preview').waitFor();
    runWorker();
    await page.getByRole('button', { name: 'Apply reviewed import' }).click();
    await page.getByText('Applying changes').waitFor();
    runWorker();
    runWorker();
    await page.getByText('1 products added', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'Open catalogue' }).click();
    await page.getByRole('link', { name: 'Simple Ring' }).waitFor();
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Export Excel' }).click();
    const download = await downloadEvent;
    assert.equal(download.suggestedFilename(), 'vidyora-master-catalogue.xlsx');
    assert.equal(fs.readFileSync(await download.path()).subarray(0, 2).toString(), 'PK');

    await openTool('Templates & mapping');
    await page.getByRole('heading', { name: 'Marketplace templates' }).waitFor();
    await page.getByLabel('Master category').selectOption('shirt');
    await page.getByLabel('Template name').fill('Browser test template');
    await page.locator('#marketplace-template').setInputFiles({
      name: 'development-template.csv', mimeType: 'text/csv', buffer: Buffer.from('Seller SKU,Product Name,Brand\n'),
    });
    await page.getByRole('button', { name: 'Inspect template' }).click();
    await page.getByRole('button', { name: 'Add template version' }).click();
    await page.getByRole('checkbox', { name: 'Require Brand' }).check();
    await page.getByRole('button', { name: 'Save reviewed mapping' }).click();
    await page.getByText('Template mapping saved.').waitFor();
    await page.goto(base + productRoute);
    await page.getByRole('link', { name: 'List on marketplaces' }).click();
    await page.getByRole('heading', { name: 'Marketplace launch' }).waitFor();
    for (const market of ['Flipkart', 'Myntra', 'Amazon India', 'Meesho']) {
      await page.getByRole('button', { name: new RegExp('^' + market + ' ·') }).waitFor();
    }
    await page.getByRole('button', { name: 'Myntra · Template needed' }).click();
    await page.getByRole('link', { name: 'Add category template' }).waitFor();
    await page.getByRole('button', { name: /^Amazon India ·/ }).click();
    await page.getByRole('button', { name: 'Check listing' }).click();
    await page.getByRole('link', { name: 'Review Brand', exact: true }).click();
    const brand = page.getByLabel('Brand', { exact: true });
    assert.ok(await brand.evaluate((element) => element === document.activeElement));
    await brand.fill('Browser fixture brand');
    await page.getByRole('checkbox', { name: 'Verify Brand', exact: true }).check();
    await page.getByRole('button', { name: 'Approve product' }).click();
    await page.getByText('Product approved.').waitFor();
    await page.getByRole('link', { name: 'List on marketplaces' }).click();
    await page.getByRole('button', { name: 'Check listing' }).click();
    await page.getByRole('button', { name: 'Prepare upload file' }).click();
    const listingDownload = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download listing file' }).click();
    const marketplaceFile = await listingDownload;
    assert.match(fs.readFileSync(await marketplaceFile.path(), 'utf8'), /BROWSER-SHIRT-001,Shirt/);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--brand').trim()), '#8b2e2e');
    assert.ok(await page.evaluate(() => document.fonts.check('600 20px "Bodoni Moda"')));

    await page.getByRole('link', { name: 'Record upload or view QC' }).click();
    await page.getByRole('heading', { name: 'Seller-panel uploads' }).waitFor();
    assert.equal(await page.getByRole('link', { name: /Open Amazon Seller Central India/ }).getAttribute('href'), 'https://sellercentral.amazon.in/');
    await page.getByLabel('Seller panel upload reference').fill('BROWSER-SYNTHETIC-QC');
    await page.getByRole('button', { name: 'Record portal reference' }).click();
    await page.getByRole('heading', { name: 'Upload reference BROWSER-SYNTHETIC-QC' }).waitFor();
    await page.locator('input[id^="report-"]').setInputFiles({
      name: 'browser-qc.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Seller SKU,Status,Error Message\nBROWSER-SHIRT-001,PASSED,\n'),
    });
    await page.getByRole('button', { name: 'Inspect QC report' }).click();
    await page.getByRole('button', { name: 'Import QC evidence' }).click();
    await page.getByText('browser-qc.csv · 1 passed', { exact: true }).click();
    await page.getByText('This report contains a passing status for every submitted SKU.').waitFor();
    await page.getByRole('link', { name: 'Back to marketplace launch' }).click();
    await page.getByRole('button', { name: 'Amazon India · QC passed' }).waitFor();
    await page.getByText(/Check the listing page in the seller panel/).waitFor();
    await page.getByLabel('Shopper listing URL', { exact: true }).fill('https://www.amazon.in/dp/AUDIT00001');
    await page.getByRole('checkbox', { name: /I opened this listing/ }).check();
    await page.getByRole('button', { name: 'Record live confirmation' }).click();
    await page.getByRole('button', { name: 'Amazon India · Live confirmed' }).waitFor();
    const launchRoute = new URL(page.url()).hash;

    await page.getByRole('link', { name: 'Add product', exact: true }).last().click();
    await page.getByRole('button', { name: 'Upload photos' }).click();
    await page.getByRole('dialog', { name: 'Add product with AI' }).waitFor();
    await page.getByText('Add extra details (optional)', { exact: true }).click();
    await page.getByRole('dialog').getByLabel('Extra details').fill('Photo fixture shows a shirt.');
    const creation = page.waitForResponse((response) => response.url().endsWith('/api/products/photo-draft')
      && response.request().method() === 'POST' && response.status() === 202);
    await page.locator('#photo-draft-images').setInputFiles(database.replace('.sqlite3', '.png'));
    const queuedPhoto = await (await creation).json();
    assert.match(queuedPhoto.product.sku, /^DRAFT-/);
    execFileSync(python, ['-m', 'flask', '--app', 'seller_ai.app', 'worker', '--once'], { env });
    const suggested = page.getByRole('dialog').getByLabel('Name', { exact: true });
    await suggested.waitFor();
    assert.equal(await suggested.inputValue(), 'Shirt');
    await suggested.fill('Photo mapped shirt');
    await page.getByRole('checkbox', { name: 'Confirm Name' }).check();
    await page.getByRole('button', { name: 'Apply to form' }).click();
    await page.getByRole('heading', { name: 'Product mapping studio' }).waitFor();
    assert.equal(await page.getByLabel('Name *', { exact: true }).inputValue(), 'Photo mapped shirt');
    assert.ok(await page.getByRole('checkbox', { name: 'Verify Name', exact: true }).isChecked());

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + launchRoute);
    await page.getByRole('button', { name: 'Amazon India · Live confirmed' }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole('link', { name: 'Add product', exact: true }).last().click();
    await page.getByRole('button', { name: 'Upload photos' }).click();
    const mobileDrawer = page.getByRole('dialog', { name: 'Add product with AI' });
    await mobileDrawer.waitFor();
    const drawerBounds = await mobileDrawer.boundingBox();
    assert.ok(drawerBounds.x >= 0 && drawerBounds.x + drawerBounds.width <= 390);
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Overview', exact: true }).click();
    await page.getByRole('heading', { name: 'Workspace overview' }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await openTool('Amazon batches');
    await page.getByRole('heading', { name: 'Connection needed' }).waitFor();
    await openTool('Price & stock');
    await page.locator('#reconcile-report').setInputFiles({
      name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from('sku,stock\nBROWSER-SHIRT-001,10\n'),
    });
    await page.getByRole('button', { name: 'Preview changes' }).click();
    await page.getByRole('button', { name: 'Apply confirmed changes' }).click();
    await page.getByText('1 catalogue products updated.').waitFor();
    await openTool('Orders & stock');
    await page.locator('#order-stock-report').setInputFiles({
      name: 'orders.csv', mimeType: 'text/csv',
      buffer: Buffer.from('order_id,line_id,sku,source_version,reserved_units\nBROWSER-ORDER,ONE,BROWSER-SHIRT-001,1,2\n'),
    });
    await page.getByRole('button', { name: 'Preview order stock changes' }).click();
    await page.getByRole('checkbox', { name: /order quantities/ }).check();
    await page.getByRole('button', { name: 'Apply order stock changes' }).click();
    await page.getByText('10 → 8', { exact: true }).waitFor();

    const legacy = await page.request.post(base + 'api/templates', {
      headers: { 'X-Seller-AI': '1' },
      multipart: {
        file: fs.createReadStream(path.join(__dirname, 'fixtures', 'synthetic-legacy-listing.xls')),
        marketplace: 'flipkart', category: 'shirt', sheet: 'Listing', header: '1', first: '2',
        label: 'Browser legacy workbook',
      },
    });
    assert.equal(legacy.status(), 201, await legacy.text());
    const { template } = await legacy.json();
    const reviewed = await page.request.patch(base + 'api/templates/' + template.id, {
      headers: { 'X-Seller-AI': '1' },
      data: { revision: template.revision, fields: template.settings.fields },
    });
    assert.equal(reviewed.status(), 200, await reviewed.text());
    await page.goto(base + launchRoute);
    await page.getByRole('button', { name: /^Flipkart ·/ }).click();
    await page.getByLabel('Legacy XLS output').selectOption('handoff');
    await page.getByRole('button', { name: 'Check listing' }).click();
    await page.getByRole('checkbox', { name: 'I reviewed the warnings.' }).check();
    await page.getByRole('button', { name: 'Prepare upload file' }).click();
    await page.getByRole('link', { name: 'Download XLS handoff' }).waitFor();
    await page.getByText('Prepare multiple marketplaces', { exact: true }).click();
    await page.getByRole('checkbox', { name: 'Amazon India', exact: true }).check();
    await page.getByRole('checkbox', { name: 'Flipkart', exact: true }).check();
    await page.getByRole('button', { name: 'Preview selected marketplaces' }).click();
    const multiExport = page.getByRole('button', { name: /^Export [12] ready marketplace files$/ });
    await multiExport.waitFor();
    const warnings = page.getByRole('checkbox', { name: 'I reviewed export warnings' });
    if (await warnings.count()) await warnings.check();
    await multiExport.click();
    await page.getByRole('link', { name: 'Record seller-panel upload', exact: true }).first().waitFor();
    assert.deepEqual(errors, []);
    console.log('Passed Chromium SSO, photo drafts, marketplace correction and QC, mobile layout, batch setup and order-driven stock reconciliation.');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
