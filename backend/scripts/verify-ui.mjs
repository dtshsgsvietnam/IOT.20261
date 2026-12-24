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
const result = {
  timestamp: new Date().toISOString(),
  admin: [],
  customer: [],
  interactions: {}
};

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

  // FR7: Visit sessions and exercise UID + date range filters on the UI
  await visit(admin, '/admin/sessions', 'Danh sách lượt gửi xe', null, result.admin);
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
  await admin.locator('#filter-uid').fill('3A AB 26 35');
  await admin.locator('#filter-from').fill(weekAgo);
  await admin.locator('#filter-to').fill(today);
  await admin.getByRole('button', { name: 'Tìm kiếm' }).click();
  await admin.waitForTimeout(400);
  const filteredRows = await admin.locator('tbody tr').count();
  assert.ok(filteredRows >= 1, 'Expected at least 1 row for filtered UID 3A AB 26 35');
  await admin.screenshot({ path: `${evidence}fr7-sessions.png`, fullPage: true });
  await admin.getByRole('button', { name: 'Xóa lọc' }).click();
  await admin.waitForTimeout(300);
  result.interactions.fr7SessionFilter = { uid: '3A AB 26 35', from: weekAgo, to: today, rows: filteredRows };

  // FR8: Exercise create customer, edit phone, lock and unlock RFID card via UI
  await visit(admin, '/admin/customers', 'Danh sách khách hàng', null, result.admin);
  const stamp = String(Date.now()).slice(-6);
  const testUser = `uitest_${stamp}`;
  const testUid = `UI ${stamp.slice(0, 2)} ${stamp.slice(2, 4)} ${stamp.slice(4, 6)}`;
  await admin.getByRole('button', { name: '+ Thêm khách hàng' }).click();
  await admin.locator('#cust-fullname').fill('Khách Kiểm Thử UI');
  await admin.locator('#cust-phone').fill('0912345678');
  await admin.locator('#cust-username').fill(testUser);
  await admin.locator('#cust-uid').fill(testUid);
  await admin.locator('#cust-password').fill('UiTestPass123!');
  await admin.getByRole('button', { name: 'Tạo khách hàng' }).click();
  await admin.locator('.notice-success').waitFor();

  const row = admin.locator('tbody tr', { hasText: testUser });
  await row.waitFor();
  await row.getByRole('button', { name: 'Sửa' }).click();
  await admin.locator('#edit-phone').fill('0988888888');
  await admin.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await admin.locator('.notice-success', { hasText: 'Đã cập nhật thông tin' }).waitFor();

  await row.getByRole('button', { name: 'Khóa thẻ' }).click();
  await admin.locator('.notice-success', { hasText: 'Đã khóa thẻ' }).waitFor();
  await admin.screenshot({ path: `${evidence}fr8-customers.png`, fullPage: true });

  await row.getByRole('button', { name: 'Mở khóa' }).click();
  await admin.locator('.notice-success', { hasText: 'Đã mở khóa thẻ' }).waitFor();
  result.interactions.fr8CustomerCrud = {
    username: testUser,
    uid: testUid,
    created: true,
    editedPhone: '0988888888',
    lockedAndUnlocked: true
  };

  await visit(admin, '/admin/billing', 'Danh sách hóa đơn', 'fr12-billing-realtime.png', result.admin);
  await visit(admin, '/admin/hardware', 'Thiết bị', 'fr9-hardware.png', result.admin);
  assert.deepEqual(pageErrors, []);
  result.adminPageErrors = 0;
  await adminContext.close();

  // FR6: Visit all 4 customer pages + exercise change-password flow on UI (using temp test account)
  const customerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const customer = await customerContext.newPage();
  const customerErrors = [];
  customer.on('pageerror', error => customerErrors.push(error.message));
  await signIn(customer, 'demo', process.env.SEED_CUSTOMER_PASSWORD);
  await visit(customer, '/customer/parking', 'Trạng thái xe của bạn', 'fr6-customer-ui.png', result.customer);
  await visit(customer, '/customer/sessions', 'Danh sách lượt gửi xe', null, result.customer);
  await visit(customer, '/customer/account', 'Thông tin tài khoản', null, result.customer);
  await visit(customer, '/customer/billing', 'Thanh toán QR', null, result.customer);
  await customerContext.close();

  const pwContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pwPage = await pwContext.newPage();
  pwPage.on('pageerror', error => customerErrors.push(error.message));
  await signIn(pwPage, testUser, 'UiTestPass123!');
  await visit(pwPage, '/customer/account', 'Thông tin tài khoản', null, []);
  await pwPage.locator('#pw-current').fill('UiTestPass123!');
  await pwPage.locator('#pw-new').fill('UiTestNew456!');
  await pwPage.locator('#pw-confirm').fill('UiTestNew456!');
  await pwPage.getByRole('button', { name: 'Cập nhật mật khẩu' }).click();
  await pwPage.waitForURL(/\/login/);
  await signIn(pwPage, testUser, 'UiTestNew456!');
  result.interactions.fr6ChangePassword = { username: testUser, redirectedToLogin: true, reloginWithNewPassword: true };
  assert.deepEqual(customerErrors, []);
  result.customerPageErrors = 0;
  await pwContext.close();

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
