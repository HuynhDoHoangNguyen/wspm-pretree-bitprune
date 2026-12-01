import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from 'App';
import { authSession } from 'auth/session';

jest.setTimeout(45000);

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
const date = '2026-11-02T00:00:01.123456Z';
const number = 'ORD/+ %&';
const title = 'Đơn hàng ' + number;
const invoiceId = '9007199254740993';
const headers = new Headers({ 'Content-Type': 'application/json', 'X-Request-Id': 'order-test' });
const summary = {
  orderNumber: number, orderedAt: date, customerId: 'C-TEST', status: 'COMPLETED',
  paymentStatus: null, grandTotal: '9007199254740993.17', currencyCode: 'VND',
};
const detail = {
  ...summary, completedAt: date, source: 'TEST', shippingAddress: null, payment: null,
  totals: { currencyCode: 'VND', listSubtotal: summary.grandTotal, grandTotal: summary.grandTotal,
    otherDiscountTotal: '0.00', comboDiscountTotal: '100.00', shippingFee: '0.00', taxTotal: '0.00' },
  items: [{ sku: 'SKU-1', productName: 'Tên sản phẩm lúc đặt', quantity: 2, listUnitPrice: '750.00',
    allocatedDiscountAmount: '100.00', lineTotal: '1400.00', comboName: 'Combo lúc đặt' }],
  appliedCombos: [{ comboName: 'Combo lúc đặt', discountAmount: '100.00', currencyCode: 'VND' }],
  statusHistory: [{ fromStatus: 'PAID', toStatus: 'COMPLETED', changedAt: date, reason: 'Cập nhật thử nghiệm' }],
  invoice: { invoiceId, invoiceNumber: 'HD-' + invoiceId },
};

function success(data: unknown): Response {
  const body = { code: 'SUCCESS', message: 'Request completed successfully.', requestId: 'order-test', data };
  return { ok: true, status: 200, headers, text: async () => JSON.stringify(body) } as Response;
}

function failure(status: number, code: string): Response {
  const body = { status, code, message: 'Dữ liệu lỗi nội bộ', path: '/api/v1/admin/orders/detail',
    requestId: 'order-test', details: [] };
  return { ok: false, status, headers, text: async () => JSON.stringify(body) } as Response;
}

function identity(role: 'ADMIN' | 'CUSTOMER', id = 'tester') {
  authSession.useStore.setState({ status: 'authenticated', accessToken: id + '-token', user: {
    userId: id, username: id, email: null, displayName: 'Test', roles: [role], status: 'ACTIVE', emailVerified: false,
  } });
}

function endpoint(url: string) {
  return new URL(url, 'http://fixture.local');
}

function orderRequests() {
  return fetchMock.mock.calls.filter(([url]) => typeof url === 'string'
    && endpoint(url).pathname.startsWith('/api/v1/admin/orders'));
}

function app(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App/></MemoryRouter>);
}

const detailPath = '/admin/order/detail?' + new URLSearchParams({ orderNumber: number }).toString();
beforeEach(() => {
  authSession.useStore.setState({ status: 'anonymous', user: null, accessToken: null, forbidden: false, error: null });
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
  fetchMock.mockResolvedValue(success([]));
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
});

test('Admin opens a filtered second page, sends the encoded code to the API and returns to that page', async () => {
  identity('ADMIN');
  fetchMock.mockImplementation(async (url: string) => {
    const request = endpoint(url);
    if (request.pathname.endsWith('/orders/detail')) return success(detail);
    if (request.pathname.endsWith('/orders')) {
      const page = Number(request.searchParams.get('page'));
      return success({ page, size: 20, totalElements: '21', items: [summary] });
    }
    return success([]);
  });
  app('/admin/order?status=COMPLETED&page=1');
  expect(await screen.findByText('Trang 2 · 21 đơn hàng')).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: 'Xem chi tiết đơn ' + number }));
  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  const [url, options] = orderRequests()[1];
  expect(endpoint(url).searchParams.get('orderNumber')).toBe(number);
  expect(options.headers.get('Authorization')).toBe('Bearer tester-token');
  expect(screen.getByRole('link', { name: 'Danh sách đơn hàng' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'Về danh sách đơn hàng' })).toHaveAttribute('href', '/admin/order?status=COMPLETED&page=1');
  fireEvent.click(screen.getByRole('link', { name: 'Về danh sách đơn hàng' }));
  expect(await screen.findByText('Trang 2 · 21 đơn hàng')).toBeVisible();
  fireEvent.change(screen.getByRole('textbox', { name: 'Mã đơn' }), { target: { value: '  ' + number + '  ' } });
  fireEvent.click(within(screen.getByRole('form', { name: 'Lọc đơn hàng' })).getByRole('button', { name: 'Tìm kiếm' }));
  expect(await screen.findByText('Trang 1 · 21 đơn hàng')).toBeVisible();
  const query = endpoint(orderRequests()[orderRequests().length - 1][0]).searchParams;
  expect(Object.fromEntries(query)).toEqual({ page: '0', size: '20', status: 'COMPLETED', orderNumber: number });
});

test('renders the saved details, precise money, missing groups and the existing invoice link', async () => {
  identity('ADMIN');
  fetchMock.mockImplementation(async (url: string) => {
    if (endpoint(url).pathname.endsWith('/orders/detail')) return success(detail);
    if (endpoint(url).pathname.endsWith('/invoices/' + invoiceId)) return success({
      ...detail.invoice, issuedAt: date, document: { orderNumber: number,
        seller: { name: 'Cửa hàng', address: 'Địa chỉ bán' }, buyer: { name: 'Người mua', address: 'Địa chỉ mua' },
        buyerAddressType: 'BILLING', totals: detail.totals,
        payment: { method: 'COD', paidAmount: summary.grandTotal, paidAt: date }, items: [] },
    });
    return success([]);
  });
  app(detailPath);
  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  expect(screen.getByText('Tên sản phẩm lúc đặt')).toBeVisible();
  expect(screen.getAllByText('9.007.199.254.740.993,17 VND', { exact: true })).toHaveLength(2);
  expect(screen.getByText('Chưa có thông tin giao hàng.')).toBeVisible();
  expect(screen.getByText('Chưa có thông tin thanh toán.')).toBeVisible();
  expect(screen.getByText('Cập nhật thử nghiệm')).toBeVisible();
  const invoiceLink = screen.getByRole('link', { name: 'Xem hóa đơn' });
  expect(invoiceLink).toHaveAttribute('href', '/admin/invoices/' + invoiceId);
  fireEvent.click(invoiceLink);
  expect(await screen.findByRole('heading', { name: 'Hóa đơn HD-' + invoiceId })).toBeVisible();
});

test('distinguishes empty lists from no filter match and clears invalid query parameters', async () => {
  identity('ADMIN');
  fetchMock.mockResolvedValue(success({ page: 0, size: 20, totalElements: '0', items: [] }));
  app('/admin/order?status=BAD');
  expect(screen.getByText('Trạng thái đơn hàng không hợp lệ.')).toBeVisible();
  expect(orderRequests()).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
  expect(await screen.findByText('Chưa có đơn hàng.')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Trạng thái đơn'), { target: { value: 'COMPLETED' } });
  fireEvent.click(within(screen.getByRole('form', { name: 'Lọc đơn hàng' })).getByRole('button', { name: 'Tìm kiếm' }));
  expect(await screen.findByText('Không tìm thấy đơn hàng theo bộ lọc.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
});

test('retries a network error, then displays a 404 without exposing the upstream message', async () => {
  identity('ADMIN');
  let attempts = 0;
  fetchMock.mockImplementation(async (url: string) => {
    if (!endpoint(url).pathname.endsWith('/orders/detail')) return success([]);
    if (attempts++ === 0) throw new Error('private transport detail');
    return failure(404, 'RESOURCE_NOT_FOUND');
  });
  app(detailPath);
  expect(await screen.findByText('Không thể kết nối đến dịch vụ đơn hàng.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('Không tìm thấy đơn hàng.')).toBeVisible();
  expect(screen.getByText('Mã yêu cầu order-test')).toBeVisible();
  expect(screen.queryByText('Dữ liệu lỗi nội bộ')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Về danh sách đơn hàng' })).toHaveAttribute('href', '/admin/order');
});

test('blocks customers and unauthenticated visitors before starting an order read', async () => {
  const view = app(detailPath);
  expect(await screen.findByRole('button', { name: 'Đăng nhập' })).toBeVisible();
  expect(orderRequests()).toHaveLength(0);
  act(() => identity('CUSTOMER'));
  expect(await screen.findByRole('alert')).toHaveTextContent('không có quyền ADMIN');
  expect(orderRequests()).toHaveLength(0);
  view.unmount();
});

test('aborts a pending order read and clears private content when the admin identity changes', async () => {
  identity('ADMIN', 'first');
  let complete: ((response: Response) => void) | undefined;
  let signal: AbortSignal | undefined;
  fetchMock.mockImplementation(async (url: string, options: RequestInit) => {
    if (!endpoint(url).pathname.endsWith('/orders/detail')) return success([]);
    if ((options.headers as Headers).get('Authorization') === 'Bearer second-token') {
      return failure(404, 'RESOURCE_NOT_FOUND');
    }
    signal = options.signal ?? undefined;
    return new Promise<Response>(resolve => { complete = resolve; });
  });
  app(detailPath);
  await waitFor(() => expect(complete).toBeDefined());
  act(() => identity('ADMIN', 'second'));
  expect(await screen.findByText('Không tìm thấy đơn hàng.')).toBeVisible();
  expect(signal?.aborted).toBe(true);
  await act(async () => complete?.(success(detail)));
  expect(screen.queryByRole('heading', { name: title })).not.toBeInTheDocument();
});

test('rejects an invalid direct order URL before any network request', () => {
  identity('ADMIN');
  app('/admin/order/detail?orderNumber=A&orderNumber=B');
  expect(screen.getByRole('alert')).toHaveTextContent('Mã đơn hàng trong liên kết không hợp lệ.');
  expect(orderRequests()).toHaveLength(0);
});
