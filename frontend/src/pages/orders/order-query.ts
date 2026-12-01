import type { OrderFilters } from 'api/orders';

export const maxOrderPage = Math.floor(2147483647 / 20);

export const orderStatusLabels = new Map([
  ['PENDING_PAYMENT', 'Chờ thanh toán'], ['PAID', 'Đã thanh toán'], ['PROCESSING', 'Đang xử lý'],
  ['COMPLETED', 'Hoàn tất'], ['CANCELLED', 'Đã hủy'], ['EXPIRED', 'Hết hạn'],
  ['RETURNED', 'Đã trả hàng'], ['REFUNDED', 'Đã hoàn tiền'],
]);

export const paymentStatusLabels = new Map([
  ['PENDING', 'Chờ thanh toán'], ['AUTHORIZED', 'Đã ủy quyền thanh toán'], ['PAID', 'Đã thanh toán'],
  ['PARTIALLY_REFUNDED', 'Đã hoàn tiền một phần'], ['REFUNDED', 'Đã hoàn tiền'],
  ['FAILED', 'Thanh toán thất bại'], ['CANCELLED', 'Thanh toán đã hủy'],
]);

export function normalizedOrderNumber(input: string) {
  const number = input.trim();
  const hasControl = Array.from(input).some(character => {
    const code = character.charCodeAt(0);
    return code < 32 || (code >= 127 && code <= 159);
  });
  if (hasControl || Array.from(number).length > 60) {
    throw new Error('Nhập mã đơn hợp lệ, tối đa 60 ký tự.');
  }
  return number;
}

export function orderFilters(params: URLSearchParams): OrderFilters {
  for (const [name] of Array.from(params.entries())) {
    if (!['orderNumber', 'status', 'page'].includes(name) || params.getAll(name).length > 1) {
      throw new Error('Bộ lọc đơn hàng không hợp lệ.');
    }
  }
  const page = params.get('page') ?? '0';
  if (!/^(0|[1-9]\d{0,8})$/.test(page) || Number(page) > maxOrderPage) {
    throw new Error('Số trang không hợp lệ.');
  }
  const number = params.get('orderNumber');
  const orderNumber = number === null ? undefined : normalizedOrderNumber(number);
  if (orderNumber === '') throw new Error('Nhập mã đơn để tìm kiếm.');
  const status = params.get('status') ?? undefined;
  if (status !== undefined && !orderStatusLabels.has(status)) {
    throw new Error('Trạng thái đơn hàng không hợp lệ.');
  }
  return { page: Number(page), orderNumber, status };
}
