import ManagerPath from 'constants/ManagerPath';
import { orderFilters } from 'pages/orders/order-query';

export function orderDetailHref(orderNumber: string) {
  return ManagerPath.ORDER_DETAIL + '?' + new URLSearchParams({ orderNumber }).toString();
}

export function orderListHref(search: unknown) {
  if (typeof search === 'string' && search.startsWith('?')) {
    try {
      const params = new URLSearchParams(search);
      orderFilters(params);
      const query = params.toString();
      if (query) return ManagerPath.ORDER + '?' + query;
    } catch {
      // A direct or outdated link returns to the default list.
    }
  }
  return ManagerPath.ORDER;
}
