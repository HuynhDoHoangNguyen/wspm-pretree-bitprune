import type { InvoiceFilters } from 'api/invoices';

export const adminInvoicePath = '/admin/invoices';
export const customerInvoicePath = '/account/invoices';
export const adminInvoiceLabel = 'Quản lý hóa đơn';
export const customerInvoiceLabel = 'Hóa đơn của tôi';
export const maxInvoicePage = Math.floor(2147483647 / 20);

export function invoiceNavigation(roles: readonly string[]) {
  if (roles.includes('ADMIN')) return { path: adminInvoicePath, label: adminInvoiceLabel };
  if (roles.includes('CUSTOMER')) return { path: customerInvoicePath, label: customerInvoiceLabel };
}

export function validInvoiceId(value: string) {
  return /^[1-9]\d{0,18}$/.test(value) && (value.length < 19 || value <= '9223372036854775807');
}

export function invoiceSignInDestination(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const [path, search = ''] = value.split('?');
  const id = path.slice(customerInvoicePath.length + 1);
  if (path !== customerInvoicePath && (path !== customerInvoicePath + '/' + id || !validInvoiceId(id))) return;
  const page = invoicePage(new URLSearchParams(search));
  return path + (page ? '?page=' + page : '');
}

function invoicePage(params: URLSearchParams) {
  const number = params.get('page') || '';
  return /^\d{1,9}$/.test(number) && Number(number) <= maxInvoicePage ? Number(number) : 0;
}

export function filterFields(params: URLSearchParams) {
  return {
    invoiceNumber: params.get('invoiceNumber') || '',
    orderNumber: params.get('orderNumber') || '',
    from: params.get('from') || '',
    to: params.get('to') || '',
  };
}

function vietnamDay(value: string, nextDay = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1000-01-02') throw new Error('Ngày lọc không hợp lệ.');
  const midnight = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== value) {
    throw new Error('Ngày lọc không hợp lệ.');
  }
  const date = new Date(midnight + (nextDay ? 86400000 : 0)).toISOString().slice(0, 10);
  if (date.length !== 10 || !/^\d{4}-/.test(date)) throw new Error('Ngày lọc không hợp lệ.');
  return date + 'T00:00:00+07:00';
}

export function invoiceFilters(params: URLSearchParams, admin: boolean): InvoiceFilters {
  const page = invoicePage(params);
  if (!admin) return { page };
  const fields = filterFields(params);
  const invoiceNumber = fields.invoiceNumber.trim();
  const orderNumber = fields.orderNumber.trim();
  if (invoiceNumber && (!/^HD-(\d{8}|[1-9]\d{8,18})$/.test(invoiceNumber)
    || !validInvoiceId(invoiceNumber.slice(3).replace(/^0+/, '')))) {
    throw new Error('Nhập đúng số hóa đơn, ví dụ HD-00000001.');
  }
  const characters = Array.from(orderNumber);
  if (characters.length > 60 || characters.some(character => {
    const code = character.charCodeAt(0);
    return code < 32 || (code >= 127 && code <= 159);
  })) {
    throw new Error('Mã đơn hàng không hợp lệ.');
  }
  const from = fields.from ? vietnamDay(fields.from) : undefined;
  const to = fields.to ? vietnamDay(fields.to, true) : undefined;
  if (from && to && from >= to) throw new Error('Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.');
  return { page, invoiceNumber: invoiceNumber || undefined, orderNumber: orderNumber || undefined, from, to };
}
