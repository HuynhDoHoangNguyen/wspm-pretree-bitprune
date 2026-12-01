import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from 'App';
import { authSession } from 'auth/session';
import { invoiceAmount } from './InvoiceDocumentView';
import { invoiceFilters, invoiceSignInDestination } from './invoiceLocation';

jest.setTimeout(45000);

const date = '2026-11-27T03:00:00Z';
const invoiceId = '9007199254740993';
const summary = { invoiceId, invoiceNumber: 'HD-' + invoiceId, orderNumber: 'DEMO-COMBO-01',
  issuedAt: date, currencyCode: 'VND', grandTotal: '99999999999999999.01' };
const document = {
  orderNumber: summary.orderNumber, seller: { name: 'Cửa hàng', address: 'Địa chỉ cửa hàng' },
  buyer: { name: 'Người mua thử nghiệm', address: 'Địa chỉ riêng của A' }, buyerAddressType: 'BILLING',
  totals: { ...summary, listSubtotal: summary.grandTotal, comboDiscountTotal: '0.00', otherDiscountTotal: '0.00',
    shippingFee: '0.00', taxTotal: '0.00' },
  payment: { method: 'CARD', paidAmount: summary.grandTotal, paidAt: date }, items: [],
};
const detail = { invoiceId, invoiceNumber: summary.invoiceNumber, issuedAt: date, document };
const fetchMock = jest.fn();
const headers = new Headers({ 'Content-Type': 'application/json', 'X-Request-Id': 'fixture-request' });

function response(data: unknown, status = 200): Response {
  return { ok: status < 300, status, headers, text: async () => JSON.stringify({
    code: 'SUCCESS', message: 'Request completed successfully.', requestId: 'fixture-request', data,
  }) } as Response;
}

function rejected(status: number, code: string, details: { field: string; code: string; message: string }[] = []): Response {
  return { ok: false, status, headers, text: async () => JSON.stringify({
    code, status, message: 'Fixture error', path: '/api/v1/invoices', requestId: 'fixture-request', details,
  }) } as Response;
}

function identity(role: 'ADMIN' | 'CUSTOMER' | string[], id: string) {
  authSession.useStore.setState({ status: 'authenticated', accessToken: id + '-token', user: {
    userId: id, username: 'fixture', email: null, displayName: 'Fixture', roles: typeof role === 'string' ? [role] : role,
    status: 'ACTIVE', emailVerified: false,
  } });
}

function app(url: string, state?: unknown) {
  return render(<MemoryRouter initialEntries={[{ pathname: url, state }]}><App/></MemoryRouter>);
}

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
  fetchMock.mockResolvedValue(response([]));
});

afterEach(() => jest.restoreAllMocks());

test('Customer pagination uses the personal endpoint and retains its page through detail and back', async () => {
  identity('CUSTOMER', 'buyer');
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes('/me/invoices/')) return response(detail);
    if (url.includes('/me/invoices?')) {
      const secondPage = url.includes('page=1');
      return response({ page: secondPage ? 1 : 0, size: 20, totalElements: '21', items: secondPage ? [summary] : [] });
    }
    return response([]);
  });
  app('/account/invoices');
  fireEvent.click(await screen.findByRole('button', { name: 'Trang sau' }));
  const link = await screen.findByRole('link', { name: summary.invoiceNumber });
  expect(link).toHaveAttribute('href', '/account/invoices/' + invoiceId + '?page=1');
  fireEvent.click(link);
  expect(await screen.findByRole('heading', { name: 'Hóa đơn ' + summary.invoiceNumber })).toBeVisible();
  expect(screen.getAllByText('99.999.999.999.999.999,01 VND')).toHaveLength(3);
  fireEvent.click(screen.getByRole('link', { name: 'Về danh sách hóa đơn' }));
  expect(await screen.findByText('Trang 2 · 21 hóa đơn')).toBeVisible();
  const [, options] = fetchMock.mock.calls.find(([url]) => url === '/api/v1/me/invoices/' + invoiceId)!;
  expect(options.headers.get('Authorization')).toBe('Bearer buyer-token');
  expect(fetchMock.mock.calls.some(([url]) => url.includes('/admin/invoices'))).toBe(false);
});

test('An old private response is ignored when the Customer identity changes on the same URL', async () => {
  identity('CUSTOMER', 'first');
  let complete!: (result: Response) => void;
  let previous!: AbortSignal;
  fetchMock.mockImplementation(async (url: string, options: RequestInit) => {
    if (!url.includes('/me/invoices/')) return response([]);
    if ((options.headers as Headers).get('Authorization') === 'Bearer second-token') return rejected(404, 'RESOURCE_NOT_FOUND');
    previous = options.signal!;
    return new Promise<Response>(resolve => { complete = resolve; });
  });
  app('/account/invoices/' + invoiceId);
  await waitFor(() => expect(complete).toBeDefined());
  act(() => identity('CUSTOMER', 'second'));
  expect(await screen.findByText('Không tìm thấy hóa đơn.')).toBeVisible();
  expect(previous.aborted).toBe(true);
  await act(async () => complete(response(detail)));
  expect(screen.queryByText('Địa chỉ riêng của A')).not.toBeInTheDocument();
});

test.each([{ roles: ['ADMIN'] }, { roles: ['CUSTOMER', 'ADMIN'] }])(
  'An account with $roles goes to invoice management from a personal deep link', async ({ roles }) => {
    identity(roles, 'admin');
    fetchMock.mockResolvedValue(response({ page: 0, size: 20, totalElements: '0', items: [] }));
    app('/account/invoices/' + invoiceId);
    expect(await screen.findByText('Quản lý hóa đơn', { selector: 'h1' })).toBeVisible();
    expect(fetchMock.mock.calls.some(([url]) => url.startsWith('/api/v1/admin/invoices?'))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/me/invoices'))).toBe(false);
  }
);

test('A 503 or business denial clears the issuance confirmation and requires a fresh lookup', async () => {
  identity('ADMIN', 'admin');
  let posts = 0;
  const version = 'a'.repeat(64);
  fetchMock.mockImplementation(async (url: string, options: RequestInit) => {
    if (url.includes('invoice-preview')) return response({
      orderId: 'inv-order-combo', orderNumber: summary.orderNumber, eligible: true, document,
      previewVersion: version, reasons: [], existingInvoice: null,
    });
    if (options.method === 'POST') {
      posts++;
      expect(url).toBe('/api/v1/admin/orders/inv-order-combo/invoice');
      expect(JSON.parse(options.body as string)).toEqual({ previewVersion: version });
      return posts === 1 ? rejected(503, 'SERVICE_UNAVAILABLE') : rejected(409, 'INVOICE_NOT_ELIGIBLE',
        [{ field: 'order', code: 'PAYMENT_REFUNDED', message: 'Đơn hàng đã hoàn tiền.' }]);
    }
    return response({ page: 0, size: 20, totalElements: '0', items: [] });
  });
  app('/admin/invoices');
  fireEvent.click(screen.getByText('Phát hành từ đơn hàng'));
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.change(dialog.getByRole('textbox', { name: 'Mã đơn hàng' }), { target: { value: summary.orderNumber } });
  fireEvent.click(dialog.getByText('Tra cứu'));
  fireEvent.click(await dialog.findByText('Xác nhận phát hành'));
  expect(await dialog.findByText('Tra cứu lại đơn để kiểm tra trạng thái phát hành.')).toBeVisible();
  expect(dialog.queryByText('Xác nhận phát hành')).not.toBeInTheDocument();
  expect(posts).toBe(1);
  fireEvent.click(dialog.getByText('Tra cứu'));
  fireEvent.click(await dialog.findByText('Xác nhận phát hành'));
  expect(await dialog.findByText('Đơn hàng đã hoàn tiền.')).toBeVisible();
  expect(dialog.queryByText('Xác nhận phát hành')).not.toBeInTheDocument();
  expect(posts).toBe(2);
});

test('Same-day Vietnam filters cross the month boundary and reject impossible dates', () => {
  expect(invoiceFilters(new URLSearchParams('from=2026-12-31&to=2026-12-31&orderNumber=A%2BB&page=2'), true))
    .toEqual({ page: 2, orderNumber: 'A+B', from: '2026-12-31T00:00:00+07:00', to: '2027-01-01T00:00:00+07:00' });
  expect(() => invoiceFilters(new URLSearchParams('from=2026-02-30'), true)).toThrow('Ngày lọc không hợp lệ.');
  expect(invoiceAmount('-9007199254740993.009', 'VND')).toBe('-9.007.199.254.740.993,009\u00a0VND');
});

test.each(['//example.test', '/admin/invoices/1', '/account/invoices/%2e%2e', '/account/invoices/9223372036854775808'])(
  'Invoice sign-in rejects %s as a return destination', value => {
    expect(invoiceSignInDestination(value)).toBeUndefined();
    expect(invoiceSignInDestination('/account/invoices/2?page=3&next=//example.test')).toBe('/account/invoices/2?page=3');
  }
);
