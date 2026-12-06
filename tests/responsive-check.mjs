// TC16: checks that no page scrolls sideways at phone width (375 px).
//
// Usage (needs Google Chrome and `npm install` in this folder):
//   node responsive-check.mjs                       -> http://localhost:4173 for both sites
//   node responsive-check.mjs <storeUrl> [adminUrl] -> e.g. the live sites
// The admin panel is signed in through the saved demo session, so no password is typed.
import { chromium } from 'playwright-core';

const store = (process.argv[2] || 'http://localhost:4173').replace(/\/$/, '');
const adminBase = (process.argv[3] || store).replace(/\/$/, '');
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const results = [];

async function measure(page, label) {
  await page.waitForTimeout(700);
  const m = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, view: window.innerWidth }));
  const ok = Math.max(m.doc, m.body) <= m.view + 1;
  results.push({ label, width: Math.max(m.doc, m.body), view: m.view, ok });
}

async function newPage(signedIn) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  if (signedIn) await context.addInitScript(() => { try { localStorage.setItem('stocktrack-session-admin', 'u-admin'); } catch (e) { /* ignore */ } });
  return context.newPage();
}

// Storefront
{
  const page = await newPage(false);
  await page.goto(store + '/', { waitUntil: 'load' });
  await page.waitForTimeout(3500); // hero animation
  await measure(page, 'Storefront: top of page');
  for (const [name, sel] of [['shelf', '#shelf'], ['flow', '#flow'], ['value', '#value'], ['system', '#system'], ['back room', '#backroom']]) {
    await page.evaluate(s => document.querySelector(s).scrollIntoView(), sel);
    await measure(page, 'Storefront: ' + name);
  }
  await page.evaluate(() => { window.scrollTo(0, 0); ST.addToCart('p1', 1); document.querySelector('#openBag').click(); });
  await measure(page, 'Storefront: bag open');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('#openAccount').click());
  await measure(page, 'Storefront: account panel open');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('.card[data-id="p6"] .tile').click());
  await measure(page, 'Storefront: product quick view');
  await page.context().close();
}

// Admin: sign-in screen, then every page while signed in
{
  const page = await newPage(false);
  await page.goto(adminBase + '/admin/', { waitUntil: 'load' });
  await page.waitForTimeout(3500);
  await measure(page, 'Admin: sign-in screen');
  await page.context().close();
}
for (const view of ['overview', 'products', 'sell', 'reorder', 'orders', 'purchases', 'suppliers', 'sales', 'customers', 'settings']) {
  const page = await newPage(true);
  await page.goto(adminBase + '/admin/#' + view, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await measure(page, 'Admin: ' + view);
  await page.context().close();
}
await browser.close();

for (const r of results) console.log((r.ok ? 'PASS' : 'FAIL') + '  ' + r.label.padEnd(34) + ' content ' + r.width + ' px / viewport ' + r.view + ' px');
const bad = results.filter(r => !r.ok).length;
console.log('\n' + (results.length - bad) + ' of ' + results.length + ' checks passed');
process.exit(bad ? 1 : 0);
