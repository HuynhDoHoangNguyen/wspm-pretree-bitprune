import { normalizedOrderNumber, orderFilters } from './order-query';

export const customerOrdersPath = '/order';
export const customerOrderDetailPath = '/order/detail';
export const customerOrdersLabel = 'Đơn hàng của tôi';

export function customerOrderDetailHref(orderNumber: string) {
  return customerOrderDetailPath + '?' + new URLSearchParams({ orderNumber }).toString();
}

export function customerOrderNumber(pathname: string, search: string) {
  try {
    if (pathname === customerOrderDetailPath || pathname === customerOrderDetailPath + '/') {
      const params = new URLSearchParams(search);
      if (Array.from(params.keys()).length !== 1 || !params.has('orderNumber')) return '';
      return normalizedOrderNumber(params.get('orderNumber') ?? '');
    }
    const prefix = customerOrderDetailPath + '/';
    if (pathname.startsWith(prefix)) {
      const segment = pathname.slice(prefix.length).replace(/\/$/, '');
      if (!segment.includes('/')) return normalizedOrderNumber(decodeURIComponent(segment));
    }
  } catch {
    // Ignore malformed escapes and values that fail the order-number contract.
  }
  return '';
}

export function customerOrderListHref(search: unknown) {
  if (typeof search === 'string' && search.startsWith('?')) {
    try {
      const params = new URLSearchParams(search);
      orderFilters(params);
      const query = params.toString();
      if (query) return customerOrdersPath + '?' + query;
    } catch {
      // Invalid return context falls back to the list.
    }
  }
  return customerOrdersPath;
}

export function customerOrderSignInDestination(value: unknown) {
  if (typeof value !== 'string' || value.includes('#')) return undefined;
  const separator = value.indexOf('?');
  const pathname = separator < 0 ? value : value.slice(0, separator);
  const search = separator < 0 ? '' : value.slice(separator);
  if (pathname === customerOrdersPath || pathname === customerOrdersPath + '/') return customerOrderListHref(search);
  const orderNumber = customerOrderNumber(pathname, search);
  return orderNumber ? customerOrderDetailHref(orderNumber) : undefined;
}
