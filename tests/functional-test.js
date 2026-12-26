// Checks the app's behaviour (validation, add, filter, sort, delete, persistence) with Playwright.
// Usage: npm install && node tests/functional-test.js
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');

const url = 'file://' + path.resolve(__dirname, '..', 'index.html');

async function add(page, company, role, deadline, status) {
  await page.fill('#company', company);
  await page.fill('#role', role);
  await page.fill('#deadline', deadline);
  if (status) await page.selectOption('#status', status);
  await page.click('button[type=submit]');
}

const rowCount = page => page.locator('#app-rows tr').count();

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(url);

  // Empty required fields show an error and move focus to the first invalid field.
  await page.click('button[type=submit]');
  assert.strictEqual(await page.getAttribute('#company', 'aria-invalid'), 'true');
  assert.strictEqual(await page.getAttribute('#role', 'aria-invalid'), 'true');
  assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'company');
  assert.strictEqual(await rowCount(page), 0);

  // Valid entries are added and sorted by deadline, soonest first.
  await add(page, 'Beta Corp', 'Analyst', '2026-12-01');
  await add(page, 'Alpha Inc', 'Developer', '2026-11-01');
  assert.strictEqual(await rowCount(page), 2);
  assert.strictEqual(await page.locator('#app-rows tr').first().locator('td').first().textContent(), 'Alpha Inc');
  assert.ok((await page.textContent('#summary')).includes('Showing 2 of 2'));

  // An application with no deadline is listed last.
  await add(page, 'Gamma Ltd', 'Intern', '');
  assert.strictEqual(await rowCount(page), 3);
  assert.strictEqual(await page.locator('#app-rows tr').last().locator('td').first().textContent(), 'Gamma Ltd');
  await page.click('button[aria-label="Delete Gamma Ltd Intern"]');
  assert.strictEqual(await rowCount(page), 2);

  // Search narrows the list by company or role.
  await page.fill('#search', 'beta');
  assert.strictEqual(await rowCount(page), 1);
  await page.fill('#search', '');

  // Status filter and in-place status change.
  await page.locator('#app-rows tr').first().locator('select').selectOption('Interview');
  await page.selectOption('#filter-status', 'Interview');
  assert.strictEqual(await rowCount(page), 1);
  await page.selectOption('#filter-status', 'All');

  // Data survives a reload (localStorage).
  await page.reload();
  assert.strictEqual(await rowCount(page), 2);

  // Text typed into the form is shown as text, never parsed as HTML.
  await add(page, '<b>Bold</b> Co', 'Dev <i>role</i>', '2027-01-01');
  assert.strictEqual(await page.locator('#app-rows b, #app-rows i').count(), 0);
  assert.strictEqual(await page.locator('#app-rows tr').last().locator('td').first().textContent(), '<b>Bold</b> Co');
  await page.click('button[aria-label="Delete <b>Bold</b> Co Dev <i>role</i>"]');
  assert.strictEqual(await rowCount(page), 2);

  // Whitespace-only input counts as empty, and the errors clear once valid values are added.
  await page.fill('#company', '   ');
  await page.fill('#role', '   ');
  await page.click('button[type=submit]');
  assert.strictEqual(await rowCount(page), 2);
  assert.strictEqual(await page.getAttribute('#company', 'aria-invalid'), 'true');
  await add(page, 'Delta Co', 'Tester', '2027-02-01');
  assert.strictEqual(await page.getAttribute('#company', 'aria-invalid'), 'false');
  assert.strictEqual(await page.locator('#company-error').isHidden(), true);
  await page.click('button[aria-label="Delete Delta Co Tester"]');

  // Changing a status is announced in the live region.
  await page.locator('#app-rows tr').first().locator('select').selectOption('Offer');
  assert.ok((await page.textContent('#summary')).includes('status changed to Offer'));

  // Damaged saved data does not break the page: it starts with an empty list.
  await page.evaluate(() => localStorage.setItem('coopApplications', '{not json'));
  await page.reload();
  assert.strictEqual(await rowCount(page), 0);
  await add(page, 'Alpha Inc', 'Developer', '2026-11-01');
  assert.strictEqual(await rowCount(page), 1);
  await add(page, 'Gamma Ltd', 'Intern', '');

  // Search matches the role as well as the company, ignores case, and combines with the status filter.
  await page.fill('#search', 'INTERN');
  assert.strictEqual(await rowCount(page), 1);
  assert.strictEqual(await page.locator('#app-rows tr').first().locator('td').first().textContent(), 'Gamma Ltd');
  await page.fill('#search', 'zzz');
  assert.strictEqual(await rowCount(page), 0);
  assert.ok((await page.textContent('#summary')).includes('Showing 0 of 2'));
  await page.fill('#search', 'gamma');
  await page.selectOption('#filter-status', 'Offer');
  assert.strictEqual(await rowCount(page), 0);
  await page.selectOption('#filter-status', 'All');
  await page.fill('#search', '');
  assert.strictEqual(await rowCount(page), 2);

  // Delete removes the row and sends focus to the status filter.
  await page.click('button[aria-label="Delete Alpha Inc Developer"]');
  assert.strictEqual(await rowCount(page), 1);
  assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'filter-status');
  assert.ok((await page.textContent('#summary')).includes('Deleted Alpha Inc.'));

  console.log('Functional tests passed');
  await browser.close();
})().catch(err => { console.error(err); process.exit(1); });
