import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export async function runInvoiceCases({ browser, httpsOrigin: origin, sql, root, logDirectory }) {
  const password = randomBytes(18).toString('hex');
  const contexts = [];
  const errors = [];
  const cases = [];
  const adminPath = '/admin/invoices';
  const customerPath = '/account/invoices';
  const previewPath = '/api/v1/admin/orders/invoice-preview';
  const issuePath = '/api/v1/admin/orders/inv-order-combo/invoice';
  let currentCase;

  async function check(name, work) {
    currentCase = name;
    await work();
    cases.push(name);
    console.log('PASS ' + name);
  }

  async function context(viewport = { width: 1440, height: 1000 }) {
    const result = await browser.newContext({ ignoreHTTPSErrors: true, viewport });
    contexts.push(result);
    return result;
  }

  async function login(ctx, user, target) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.name));
    await page.goto(origin + target);
    await page.getByLabel('Tên tài khoản').fill(user);
    await page.getByLabel('Mật khẩu', { exact: false }).fill(password);
    const loginResponse = page.waitForResponse(res => res.url().endsWith('/auth/login') && res.request().method() === 'POST');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    assert.equal((await loginResponse).status(), 200);
    return page;
  }

  async function openIssue(page) {
    await page.getByRole('button', { name: 'Phát hành từ đơn hàng' }).click();
    return page.getByRole('dialog');
  }

  async function loginAdmin() {
    const page = await login(await context(), 'invoice-test-admin', '/admin');
    await page.getByRole('button', { name: 'Quản lý cửa hàng' }).click();
    await page.getByRole('link', { name: 'Quản lý hóa đơn', exact: true }).click();
    assert.equal(new URL(page.url()).pathname, adminPath);
    return page;
  }

  async function lookup(page, dialog, code, status = 200) {
    await dialog.getByRole('textbox', { name: 'Mã đơn hàng' }).fill(code);
    const lookupResponse = page.waitForResponse(res => new URL(res.url()).pathname === previewPath);
    await dialog.getByRole('button', { name: 'Tra cứu' }).click();
    const response = await lookupResponse;
    assert.equal(new URL(response.url()).searchParams.get('orderNumber'), code);
    assert.equal(response.status(), status);
  }

  async function issue(page, dialog, status, doubleClick = false) {
    const result = page.waitForResponse(res => new URL(res.url()).pathname === issuePath && res.request().method() === 'POST');
    const confirm = dialog.getByRole('button', { name: 'Xác nhận phát hành' });
    if (doubleClick) await confirm.evaluate(button => { button.click(); button.click(); });
    else await confirm.click();
    const response = await result;
    assert.equal(response.status(), status);
    return (await response.json());
  }

  async function checkMobileTable(page) {
    const dimensions = await page.getByRole('region', { name: 'Chi tiết sản phẩm' })
      .evaluate(node => ({ viewport: innerWidth, width: node.clientWidth, content: node.scrollWidth }));
    assert.ok(dimensions.width > 0 && dimensions.width <= dimensions.viewport && dimensions.content > dimensions.width);
    await page.getByText('Cuộn ngang để xem đơn giá và thành tiền.').waitFor();
  }

  try {
    await check('INV-04 fixture Flyway V1–V6 và tài khoản thật', async () => {
      assert.equal(sql('SELECT MAX(CAST(version AS UNSIGNED)) FROM flyway_schema_history WHERE success = 1;'), '6');
      sql(readFileSync(path.join(root, 'backend/src/test/resources/invoice/source-orders.sql'), 'utf8'));
      sql("INSERT INTO USER_ROLE (user_id, role_id) VALUES ('inv-admin', 'inv-role-customer');");
      const registration = await context();
      const csrf = await registration.request.get(origin + '/api/v1/auth/csrf');
      assert.equal(csrf.status(), 200);
      const { token } = (await csrf.json()).data;
      const seed = await registration.request.post(origin + '/api/v1/auth/register', {
        headers: { Origin: origin, 'X-XSRF-TOKEN': token },
        data: { username: 'invoice-browser-seed', displayName: 'Invoice fixture', email: 'invoice-browser@example.test', password },
      });
      assert.equal(seed.status(), 201);
      sql(`UPDATE USER_ACCOUNT fixtures JOIN USER_ACCOUNT seed ON seed.username = 'invoice-browser-seed'
           SET fixtures.password_hash = seed.password_hash WHERE fixtures.user_id IN ('inv-admin', 'inv-user-a', 'inv-user-b');`);
      await registration.close();
    });

    let admin, concurrentAdmin, firstDialog, secondDialog, invoice;
    await check('INV-04 Admin nhập đúng mã và xem lý do đơn bị chặn', async () => {
      admin = await loginAdmin();
      await admin.getByRole('heading', { name: 'Quản lý hóa đơn', exact: true }).waitFor();
      await admin.getByRole('link', { name: 'Quản lý hóa đơn', exact: true }).waitFor();
      firstDialog = await openIssue(admin);
      await lookup(admin, firstDialog, 'DEMO-MISSING-01', 404);
      await firstDialog.getByText('Không tìm thấy đơn hàng.').waitFor();
      await lookup(admin, firstDialog, 'DEMO-UNPAID-01');
      await firstDialog.getByText('Chưa xác nhận thu tiền.').waitFor();
      assert.equal(await firstDialog.getByRole('button', { name: 'Xác nhận phát hành' }).count(), 0);
      await lookup(admin, firstDialog, 'DEMO-COMBO-01');
      await firstDialog.getByText('Combo · Combo thử nghiệm', { exact: true }).first().waitFor();
    });
    await check('INV-04 cập nhật bản xem trước hết hiệu lực và chờ xác nhận mới', async () => {
      sql("UPDATE ORDER_ADDRESS SET address_line = '22 Đường Mẫu' WHERE order_address_id = 'inv-billing';");
      const stale = await issue(admin, firstDialog, 409);
      assert.equal(stale.code, 'STALE_INVOICE_PREVIEW');
      await firstDialog.getByText(/Dữ liệu đơn đã thay đổi/).waitFor();
      await firstDialog.getByText(/22 Đường Mẫu/).waitFor();
      assert.equal(sql('SELECT COUNT(*) FROM INVOICE;'), '0');
      concurrentAdmin = await loginAdmin();
      secondDialog = await openIssue(concurrentAdmin);
      await lookup(concurrentAdmin, secondDialog, 'DEMO-COMBO-01');
    });
    await check('INV-04 phát hành 201 một lần và nhận lại cùng hóa đơn với 200', async () => {
      let posts = 0;
      admin.on('request', request => {
        if (new URL(request.url()).pathname === issuePath && request.method() === 'POST') posts++;
      });
      invoice = (await issue(admin, firstDialog, 201, true)).data;
      assert.equal(invoice.document.totals.grandTotal, '1205000.00');
      await admin.getByRole('heading', { name: 'Hóa đơn ' + invoice.invoiceNumber, exact: true }).waitFor();
      assert.equal(posts, 1);
      assert.equal((await issue(concurrentAdmin, secondDialog, 200)).data.invoiceId, invoice.invoiceId);
      await concurrentAdmin.getByRole('heading', { name: 'Hóa đơn ' + invoice.invoiceNumber, exact: true }).waitFor();
      assert.equal(sql('SELECT COUNT(*) FROM INVOICE;'), '1');
      await admin.getByRole('link', { name: 'Về danh sách hóa đơn' }).click();
      firstDialog = await openIssue(admin);
      await lookup(admin, firstDialog, 'DEMO-COMBO-01');
      await firstDialog.getByRole('link', { name: invoice.invoiceNumber }).click();
      await admin.getByRole('heading', { name: 'Hóa đơn ' + invoice.invoiceNumber, exact: true }).waitFor();
    });
    await check('INV-04 lọc ngày Việt Nam, mã đơn và giữ bộ lọc khi quay lại', async () => {
      await admin.getByRole('link', { name: 'Về danh sách hóa đơn' }).click();
      const date = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
        .format(new Date(invoice.issuedAt));
      await admin.getByLabel('Số hóa đơn').fill(invoice.invoiceNumber);
      await admin.getByLabel('Mã đơn hàng').fill('DEMO-COMBO-01');
      await admin.getByLabel('Từ ngày').fill(date);
      await admin.getByLabel('Đến ngày').fill(date);
      const filtered = admin.waitForResponse(res => new URL(res.url()).pathname === '/api/v1/admin/invoices'
        && new URL(res.url()).searchParams.has('from'));
      await admin.getByRole('button', { name: 'Áp dụng bộ lọc' }).click();
      const response = await filtered;
      const query = new URL(response.url()).searchParams;
      assert.equal(response.status(), 200);
      assert.equal(query.get('from'), date + 'T00:00:00+07:00');
      const next = new Date(Date.parse(date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
      assert.equal(query.get('to'), next + 'T00:00:00+07:00');
      await admin.getByRole('link', { name: invoice.invoiceNumber, exact: true }).click();
      await admin.getByRole('heading', { name: 'Hóa đơn ' + invoice.invoiceNumber, exact: true }).waitFor();
      await admin.getByRole('link', { name: 'Về danh sách hóa đơn' }).click();
      assert.equal(new URL(admin.url()).searchParams.get('orderNumber'), 'DEMO-COMBO-01');
      await admin.getByRole('link', { name: invoice.invoiceNumber, exact: true }).waitFor();
    });
    await check('INV-04 chi tiết Admin cuộn bảng tại 390px', async () => {
      await admin.getByRole('link', { name: invoice.invoiceNumber, exact: true }).click();
      await admin.getByRole('heading', { name: 'Hóa đơn ' + invoice.invoiceNumber, exact: true }).waitFor();
      await admin.setViewportSize({ width: 390, height: 844 });
      await checkMobileTable(admin);
    });
    await check('INV-04 Admin kiêm Customer vào Quản lý hóa đơn từ menu Tài khoản', async () => {
      await concurrentAdmin.goto(origin + '/user');
      await concurrentAdmin.getByRole('link', { name: 'Quản lý hóa đơn', exact: true }).waitFor();
      await concurrentAdmin.getByRole('button', { name: 'Tài khoản', exact: true }).click();
      const action = concurrentAdmin.getByRole('menuitem', { name: 'Quản lý hóa đơn', exact: true });
      await action.waitFor();
      assert.equal(await concurrentAdmin.getByRole('menuitem', { name: 'Hóa đơn của tôi', exact: true }).count(), 0);
      await action.click();
      await concurrentAdmin.getByRole('heading', { name: 'Quản lý hóa đơn', exact: true }).waitFor();
      assert.equal(new URL(concurrentAdmin.url()).pathname, adminPath);

      const deepLink = await login(await context(), 'invoice-test-admin', customerPath + '/' + invoice.invoiceId);
      await deepLink.getByRole('heading', { name: 'Quản lý hóa đơn', exact: true }).waitFor();
      assert.equal(new URL(deepLink.url()).pathname, adminPath);
    });
    await check('INV-04 Customer A đọc snapshot ở 390px, Customer B nhận 404', async () => {
      const detailPath = customerPath + '/' + invoice.invoiceId;
      sql("UPDATE ORDER_ADDRESS SET address_line = '24 Đường Mẫu' WHERE order_address_id = 'inv-billing';");
      const customer = await login(await context({ width: 390, height: 844 }), 'invoice-test-a', detailPath);
      await customer.getByRole('heading', { name: 'Hóa đơn ' + invoice.invoiceNumber, exact: true }).waitFor();
      assert.equal(new URL(customer.url()).pathname, detailPath);
      await customer.getByText('1.205.000,00 VND', { exact: true }).first().waitFor();
      await customer.getByText(/22 Đường Mẫu/).waitFor();
      assert.equal(await customer.getByText(/24 Đường Mẫu/).count(), 0);
      await checkMobileTable(customer);
      await customer.screenshot({ path: path.join(logDirectory, 'customer-mobile.png'), fullPage: true });
      await customer.getByRole('link', { name: 'Về danh sách hóa đơn' }).click();
      await customer.getByRole('link', { name: invoice.invoiceNumber, exact: true }).waitFor();
      await customer.getByRole('link', { name: 'Tài khoản', exact: true }).click();
      await customer.getByRole('link', { name: 'Hóa đơn của tôi', exact: true }).click();
      await customer.getByRole('heading', { name: 'Hóa đơn của tôi', exact: true }).waitFor();
      await customer.getByRole('link', { name: 'Tài khoản', exact: true }).click();
      await customer.getByRole('button', { name: 'Tài khoản', exact: true }).click();
      const action = customer.getByRole('menuitem', { name: 'Hóa đơn của tôi', exact: true });
      await action.waitFor();
      assert.equal(await customer.getByRole('menuitem', { name: 'Quản lý hóa đơn', exact: true }).count(), 0);
      await action.click();
      await customer.getByRole('link', { name: invoice.invoiceNumber, exact: true }).waitFor();

      const other = await login(await context(), 'invoice-test-b', detailPath);
      await other.getByText('Không tìm thấy hóa đơn.', { exact: true }).waitFor();
      assert.equal(await other.getByText('Nguyễn Văn A', { exact: true }).count(), 0);
      await other.getByRole('link', { name: 'Về danh sách hóa đơn' }).click();
      await other.getByText('Chưa có hóa đơn trong danh sách này.', { exact: true }).waitFor();
    });
    assert.deepEqual(errors, []);
    writeFileSync(path.join(logDirectory, 'result.json'), JSON.stringify({ status: 'PASS', cases, errors }, null, 2));
  } catch (error) {
    writeFileSync(path.join(logDirectory, 'result.json'), JSON.stringify({ status: 'FAIL', cases, currentCase, kind: error.name }, null, 2));
    console.error('Failed at ' + currentCase + ' (' + error.name + ')');
    if (error.name === 'TimeoutError') console.error(error.message.split('\n').slice(0, 4).join('\n'));
    throw error;
  } finally {
    await Promise.all(contexts.map(item => item.close()));
  }
}
