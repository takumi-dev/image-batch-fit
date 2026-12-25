// Smoke-test the generated, standalone page in CI.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(pathToFileURL(resolve('docs/index.html')).href + '?lang=en');
    await page.getByText(/Both limits met/).waitFor();
    assert.equal(await page.getByRole('link', { name: /Save/ }).count(), 3);
    const sizes = await page
      .locator('#list a')
      .evaluateAll(async (links) =>
        Promise.all(links.map(async (a) => (await (await fetch(a.href)).blob()).size)),
      );
    assert.ok(sizes.every((n) => n > 0 && n <= 240000));
    assert.ok(sizes.reduce((a, b) => a + b, 0) <= 480000);
    await page.getByLabel('Total limit (KB)').fill('1');
    await page.getByRole('button', { name: 'Fit photos' }).click();
    await page.getByText('Increase the limit').waitFor();
    assert.equal(await page.locator('#list a').count(), 0);
    await page.getByRole('button', { name: 'Use samples' }).click();
    await page.getByText(/Both limits met/).waitFor();
    const code = await page.locator('#code').inputValue();
    assert.ok(code.includes('prepareUpload('));
    await page.getByRole('button', { name: 'Copy code' }).click();
    await page
      .locator('#copyStatus')
      .filter({ hasText: /Copied|selected/ })
      .waitFor();
    if (await page.locator('.dx details[open]').count()) {
      await page.locator('.dx summary').click();
    }
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.screenshot({ path: 'image-batch-fit-demo.png', fullPage: true });
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
