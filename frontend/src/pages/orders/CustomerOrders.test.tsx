import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from 'App';
import { authSession } from 'auth/session';
import { customerOrderDetailHref, customerOrderSignInDestination } from './customer-order-location';

jest.mock('pages/client-home', () => ({ __esModule: true, default: () => <h1>Cửa hàng</h1> }));

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
const date = '2026-11-02T00:00:01.123456Z';
const number = 'Đơn/+?%2F&';
const title = 'Đơn hàng ' + number;
const invoiceId = '9007199254740993';
const amount = '9007199254740993.17';
const headers = new Headers({ 'Content-Type': 'application/json', 'X-Request-Id': 'order-test' });
const summary = { orderNumber: number, orderedAt: date, status: 'COMPLETED', grandTotal: amount, currencyCode: 'VND' };
const detail = {
  ...summary, completedAt: date,
  totals: { currencyCode: 'VND', listSubtotal: amount, grandTotal: amount, otherDiscountTotal: '10.00',
    comboDiscountTotal: '100.00', shippingFee: '20.00', taxTotal: '5.00' },
  items: [{ sku: 'SKU-1', productName: 'Tên sản phẩm lúc đặt', imageUrl: '/uploads/products/sample.png', quantity: 2, listUnitPrice: '750.00',
    allocatedDiscountAmount: '100.00', lineTotal: '1400.00', comboName: 'Combo lúc đặt' }],
  appliedCombos: [{ comboName: 'Combo lúc đặt', discountAmount: '100.00', currencyCode: 'VND' }],
  shippingAddress: { recipientName: 'Người nhận thử nghiệm', phone: '0900000000', addressLine: 'Địa chỉ lúc đặt',
    wardName: 'Phường 1', districtName: 'Quận 1', provinceName: 'Hồ Chí Minh', postalCode: null, countryCode: 'VN' },
  payment: { method: 'COD', status: 'PENDING', currencyCode: 'USD', paidAmount: '0.00', refundedAmount: '0.00', paidAt: null },
  invoice: { invoiceId, invoiceNumber: 'HD-' + invoiceId },
};
const detailPath = customerOrderDetailHref(number);

function success(data: unknown): Response {
  const body = { code: 'SUCCESS', message: 'Request completed successfully.', requestId: 'order-test', data };
  return { ok: true, status: 200, headers, text: async () => JSON.stringify(body) } as Response;
}

function failure(status: number, code: string): Response {
  const body = { status, code, message: 'Dữ liệu nội bộ', path: '/api/v1/me/orders/detail',
    requestId: 'order-test', details: [] };
  return { ok: false, status, headers, text: async () => JSON.stringify(body) } as Response;
}

function identity(roles = ['CUSTOMER'], id = 'owner') {
  authSession.useStore.setState({ status: 'authenticated', accessToken: id + '-token', user: {
    userId: id, username: id, email: null, displayName: 'Test', roles, status: 'ACTIVE', emailVerified: false,
  } });
}

function requestUrl(url: string) {
  return new URL(url, 'http://fixture.local');
}

function orderRequests() {
  return fetchMock.mock.calls.filter(([url]) => typeof url === 'string'
    && /^\/api\/v1\/(me|admin)\/orders(?:\/|$)/.test(requestUrl(url).pathname));
}

function app(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App/></MemoryRouter>);
}

beforeEach(() => {
  authSession.useStore.setState({ status: 'anonymous', user: null, accessToken: null, error: null, forbidden: false });
  jest.spyOn(authSession, 'bootstrap').mockResolvedValue();
  jest.spyOn(window, 'scroll').mockImplementation(() => undefined);
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: jest.fn(query => ({
    matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(),
    addEventListener: jest.fn(), removeEventListener: jest.fn(),
  })) });
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: jest.fn(() => ({
    observe: jest.fn(), unobserve: jest.fn(), disconnect: jest.fn(),
  })) });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: fetchMock });
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(success({ page: 0, size: 20, items: [], totalElements: '0' }));
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
});

test('the storefront account menu exposes order history for a verified customer', async () => {
  identity();
  app('/');
  fireEvent.click(screen.getByRole('button', { name: 'Tài khoản', exact: true }));
  const menuItem = await screen.findByRole('menuitem', { name: 'Đơn hàng của tôi' });
  expect(menuItem).toHaveAttribute('href', '/order');
  fireEvent.click(menuItem);
  expect(await screen.findByText('Bạn chưa có đơn hàng.')).toBeVisible();
  expect(orderRequests().map(([url]) => requestUrl(url).pathname)).toEqual(['/api/v1/me/orders']);
});

test('applies exact filters, pages on the server and preserves the list context through detail', async () => {
  identity(['ADMIN', 'CUSTOMER']);
  fetchMock.mockImplementation(async (url: string) => {
    const request = requestUrl(url);
    if (request.pathname === '/api/v1/me/orders/detail') return success(detail);
    return success({ page: Number(request.searchParams.get('page')), size: 20, totalElements: '21', items: [summary] });
  });
  app('/order?status=COMPLETED');
  expect(await screen.findByText('Trang 1 · 21 đơn hàng')).toBeVisible();
  expect(screen.queryByRole('columnheader', { name: /mã khách|thanh toán/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
  expect(await screen.findByText('Trang 2 · 21 đơn hàng')).toBeVisible();
  const opener = screen.getByRole('button', { name: 'Xem chi tiết đơn ' + number });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole('dialog', { name: title });
  expect(await within(dialog).findByRole('region', { name: 'Dòng sản phẩm' })).toBeVisible();
  expect(requestUrl(orderRequests()[2][0]).searchParams.get('orderNumber')).toBe(number);
  expect(orderRequests()[2][1].headers.get('Authorization')).toBe('Bearer owner-token');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng', exact: true }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(opener).toHaveFocus());
  expect(screen.getByText('Trang 2 · 21 đơn hàng')).toBeVisible();
  expect(orderRequests()).toHaveLength(3);
  fireEvent.change(screen.getByRole('textbox', { name: 'Mã đơn' }), { target: { value: '  ' + number + '  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Tìm kiếm' }));
  expect(await screen.findByText('Trang 1 · 21 đơn hàng')).toBeVisible();
  const last = requestUrl(orderRequests()[3][0]);
  expect(Object.fromEntries(last.searchParams)).toEqual({ page: '0', size: '20', status: 'COMPLETED', orderNumber: number });
  expect(orderRequests().every(([url]) => requestUrl(url).pathname.startsWith('/api/v1/me/orders'))).toBe(true);
});

test('renders saved detail and opens an owner-scoped invoice without disclosing Admin fields', async () => {
  identity();
  fetchMock.mockImplementation(async (url: string) => {
    if (requestUrl(url).pathname.startsWith('/api/v1/me/invoices/')) return success({
      invoiceId, invoiceNumber: detail.invoice.invoiceNumber, issuedAt: date,
      document: { orderNumber: number, seller: { name: 'Cửa hàng', address: 'Địa chỉ cửa hàng' },
        buyer: { name: 'Khách', address: 'Địa chỉ hóa đơn' }, buyerAddressType: 'BILLING',
        totals: detail.totals, payment: { method: 'COD', paidAmount: amount, paidAt: date }, items: [] },
    });
    return success({ ...detail, customerId: 'private-id', source: 'private-source', statusHistory: ['private-history'] });
  });
  app('/order/detail/' + encodeURIComponent(number));
  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  expect(requestUrl(orderRequests()[0][0]).searchParams.get('orderNumber')).toBe(number);
  const rows = within(screen.getByRole('region', { name: 'Dòng sản phẩm' }));
  expect(rows.getByText('Tên sản phẩm lúc đặt')).toBeVisible();
  expect(rows.getByText('SKU-1')).toBeVisible();
  expect(rows.getByText('Combo lúc đặt')).toBeVisible();
  const image = rows.getByRole('img', { name: 'Tên sản phẩm lúc đặt' });
  expect(image).toHaveAttribute('src', '/uploads/products/sample.png');
  fireEvent.error(image);
  expect(rows.getByRole('img', { name: 'Chưa có ảnh cho Tên sản phẩm lúc đặt' })).toBeVisible();
  expect(rows.getByText(/100,00\s+VND/)).toBeVisible();
  expect(screen.getAllByText(/9\.007\.199\.254\.740\.993,17\s+VND/)).toHaveLength(2);
  expect(screen.getAllByText(/07:00:01/).length).toBeGreaterThan(0);
  expect(screen.getByText(/Địa chỉ lúc đặt, Phường 1/)).toBeVisible();
  expect(screen.getByText('Chờ thanh toán')).toBeVisible();
  expect(screen.getByText('Thanh toán khi nhận hàng (COD)')).toBeVisible();
  expect(screen.getAllByText(/0,00\s+USD/)).toHaveLength(2);
  expect(screen.queryByText(/private-|Lịch sử trạng thái|Nguồn đơn|Mã khách/)).not.toBeInTheDocument();
  const invoice = screen.getByRole('link', { name: 'Xem hóa đơn' });
  expect(invoice).toHaveAttribute('href', '/account/invoices/' + invoiceId);
  fireEvent.click(invoice);
  expect(await screen.findByRole('heading', { name: 'Hóa đơn ' + detail.invoice.invoiceNumber })).toBeVisible();
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/me/invoices/' + invoiceId)).toBe(true);
});

test('distinguishes a filtered empty list and an incomplete historical order', async () => {
  identity();
  fetchMock.mockImplementation(async (url: string) => requestUrl(url).pathname.endsWith('/detail')
    ? success({ ...detail, completedAt: null, items: [], appliedCombos: [], payment: null, shippingAddress: null, invoice: null })
    : success({ page: 0, size: 20, items: [], totalElements: '0' }));
  const rendered = app('/order?status=COMPLETED');
  expect(await screen.findByText('Không có đơn phù hợp.')).toBeVisible();
  rendered.unmount();
  identity();
  app(detailPath);
  await screen.findByRole('heading', { name: title });
  for (const label of ['Chưa có dòng sản phẩm.', 'Chưa có thông tin thanh toán.', 'Chưa có thông tin giao hàng.', 'Chưa có hóa đơn.']) {
    expect(screen.getByText(label)).toBeVisible();
  }
  expect(screen.queryByRole('link', { name: 'Xem hóa đơn' })).not.toBeInTheDocument();
});

test('preserves a legacy deep link during sign-in and starts no unauthenticated order read', async () => {
  jest.spyOn(authSession, 'login').mockImplementation(async () => identity());
  fetchMock.mockResolvedValue(success(detail));
  app('/order/detail/' + encodeURIComponent(number));
  const form = await screen.findByRole('form', { name: 'Đăng nhập' });
  expect(orderRequests()).toHaveLength(0);
  fireEvent.change(within(form).getByLabelText('Tên tài khoản', { exact: false }), { target: { value: 'owner' } });
  fireEvent.change(within(form).getByLabelText('Mật khẩu', { exact: false }), { target: { value: 'test-password' } });
  fireEvent.click(within(form).getByRole('button', { name: 'Đăng nhập' }));
  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  expect(requestUrl(orderRequests()[0][0]).searchParams.get('orderNumber')).toBe(number);
  expect(customerOrderSignInDestination('//example.test/order')).toBeUndefined();
  expect(customerOrderSignInDestination('/admin/order')).toBeUndefined();
  expect(customerOrderSignInDestination('/order?status=COMPLETED&page=2')).toBe('/order?status=COMPLETED&page=2');
});

test('shows denied access and avoids order reads for an Admin-only account', async () => {
  identity(['ADMIN']);
  app(detailPath);
  expect(await screen.findByText('Tài khoản không có quyền xem đơn hàng khách hàng.')).toBeVisible();
  expect(orderRequests()).toHaveLength(0);
});

test('validates an ambiguous detail link before making a request', () => {
  identity();
  app('/order/detail?orderNumber=A&orderNumber=B');
  expect(screen.getByText('Mã đơn hàng trong liên kết không hợp lệ.')).toBeVisible();
  expect(orderRequests()).toHaveLength(0);
});

test('Escape closes the dialog, aborts the pending read and leaves the list visible', async () => {
  identity();
  let pending: AbortSignal | null | undefined;
  let complete: ((response: Response) => void) | undefined;
  fetchMock.mockImplementation(async (url: string, options: RequestInit) => {
    const path = requestUrl(url).pathname;
    if (path === '/api/v1/me/orders') return success({ page: 0, size: 20, totalElements: '1', items: [summary] });
    if (path !== '/api/v1/me/orders/detail') return success([]);
    pending = options.signal;
    return new Promise<Response>(resolve => { complete = resolve; });
  });
  app('/order');
  const button = await screen.findByRole('button', { name: 'Xem chi tiết đơn ' + number });
  expect(orderRequests()).toHaveLength(1);
  button.focus();
  fireEvent.click(button);
  const dialog = await screen.findByRole('dialog', { name: title });
  expect(within(dialog).getByText('Đang tải đơn hàng…')).toBeVisible();
  await waitFor(() => expect(pending).toBeDefined());
  fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(pending?.aborted).toBe(true);
  await act(async () => complete?.(success(detail)));
  expect(screen.getByRole('table', { name: 'Danh sách đơn hàng của tôi' })).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Dòng sản phẩm' })).not.toBeInTheDocument();
});

test('offers retry on network failure and gives the same not-found message for inaccessible orders', async () => {
  identity();
  let attempts = 0;
  fetchMock.mockImplementation(async (url: string) => {
    if (requestUrl(url).pathname !== '/api/v1/me/orders/detail') return success([]);
    if (attempts++ === 0) throw new Error('internal transport details');
    return failure(404, 'RESOURCE_NOT_FOUND');
  });
  app(detailPath);
  expect(await screen.findByText('Không thể kết nối đến dịch vụ đơn hàng.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('Không tìm thấy đơn hàng.')).toBeVisible();
  expect(screen.queryByText('Dữ liệu nội bộ')).not.toBeInTheDocument();
});

test('an expired order session returns to sign-in', async () => {
  authSession.useStore.setState({ status: 'bootstrapping' });
  fetchMock.mockImplementation(async (url: string) => requestUrl(url).pathname === '/api/v1/me/orders/detail'
    ? failure(401, 'AUTHENTICATION_REQUIRED') : success([]));
  app(detailPath);
  expect(orderRequests()).toHaveLength(0);
  act(() => identity());
  expect(await screen.findByRole('form', { name: 'Đăng nhập' })).toBeVisible();
  expect(orderRequests()).toHaveLength(1);
});

test('cancels the previous account request and ignores a late private response', async () => {
  identity();
  let complete: ((response: Response) => void) | undefined;
  let oldSignal: AbortSignal | undefined;
  fetchMock.mockImplementation(async (url: string, options: RequestInit) => {
    if (!requestUrl(url).pathname.endsWith('/orders/detail')) return success([]);
    if ((options.headers as Headers).get('Authorization') === 'Bearer other-token') return failure(404, 'RESOURCE_NOT_FOUND');
    oldSignal = options.signal ?? undefined;
    return new Promise<Response>(resolve => { complete = resolve; });
  });
  app(detailPath);
  await waitFor(() => expect(complete).toBeDefined());
  expect(screen.getByText('Đang tải đơn hàng…')).toBeVisible();
  act(() => identity(['CUSTOMER'], 'other'));
  expect(await screen.findByText('Không tìm thấy đơn hàng.')).toBeVisible();
  expect(oldSignal?.aborted).toBe(true);
  await act(async () => complete?.(success(detail)));
  expect(screen.queryByRole('heading', { name: title })).not.toBeInTheDocument();
});
