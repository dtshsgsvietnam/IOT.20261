import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const evidence = fileURLToPath(new URL('../../docs/testing/evidence/', import.meta.url));
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe'
});
const result = { timestamp: new Date().toISOString(), admin: [], customer: [] };

async function signIn(page, username, password) {
  await page.goto('http://localhost:5173/login');
  await page.locator('#login-username').fill(username);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/(admin|customer)\/parking/);
}

async function visit(page, route, heading, screenshot, list) {
  await page.goto(`http://localhost:5173${route}`);
  await page.getByRole('heading', { name: heading, exact: true }).first().waitFor();
  await page.waitForTimeout(300);
  if (screenshot) await page.screenshot({ path: `${evidence}${screenshot}`, fullPage: true });
  list.push(route);
}

try {
  const adminContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const admin = await adminContext.newPage();
  const pageErrors = [];
  admin.on('pageerror', error => pageErrors.push(error.message));
  await signIn(admin, 'admin', process.env.SEED_ADMIN_PASSWORD);
  await visit(admin, '/admin/parking', 'Điều khiển Barie', 'fr11-remote-barrier.png', result.admin);
  await visit(admin, '/admin/sessions', 'Danh sách lượt gửi xe', 'fr7-sessions.png', result.admin);
  await visit(admin, '/admin/customers', 'Danh sách khách hàng', 'fr8-customers.png', result.admin);
  await visit(admin, '/admin/billing', 'Danh sách hóa đơn', 'fr12-billing-realtime.png', result.admin);
  await visit(admin, '/admin/hardware', 'Thiết bị', 'fr9-hardware.png', result.admin);
  assert.deepEqual(pageErrors, []);
  result.adminPageErrors = 0;
  await adminContext.close();

  const customerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const customer = await customerContext.newPage();
  const customerErrors = [];
  customer.on('pageerror', error => customerErrors.push(error.message));
  await signIn(customer, 'demo', process.env.SEED_CUSTOMER_PASSWORD);
  await visit(customer, '/customer/parking', 'Trạng thái xe của bạn', 'fr6-customer-ui.png', result.customer);
  await visit(customer, '/customer/sessions', 'Danh sách lượt gửi xe', null, result.customer);
  await visit(customer, '/customer/account', 'Thông tin tài khoản', null, result.customer);
  await visit(customer, '/customer/billing', 'Thanh toán QR', null, result.customer);
  assert.deepEqual(customerErrors, []);
  result.customerPageErrors = 0;
  await customerContext.close();

  const mobileContext = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, deviceScaleFactor: 1 });
  const mobile = await mobileContext.newPage();
  await signIn(mobile, 'demo', process.env.SEED_CUSTOMER_PASSWORD);
  await visit(mobile, '/customer/parking', 'Trạng thái xe của bạn', 'nfr5-responsive.png', []);
  result.mobile = await mobile.evaluate(() => ({ viewport: innerWidth, documentWidth: document.documentElement.scrollWidth }));
  assert.ok(result.mobile.documentWidth <= result.mobile.viewport, 'horizontal overflow on mobile');
  await mobileContext.close();
  await writeFile(`${evidence}ui-checks.json`, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
