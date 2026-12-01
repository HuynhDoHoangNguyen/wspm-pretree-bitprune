import { z } from 'zod';
import { wdmApi } from './admin/data-mining';

const money = z.string().regex(/^\d+\.\d{2}$/);
const currency = z.string().length(3);
const instant = z.string().refine(value => value.endsWith('Z') && Number.isFinite(Date.parse(value)));
const invoiceId = z.string().regex(/^[1-9]\d*$/);
const header = z.object({
  orderNumber: z.string().min(1),
  orderedAt: instant,
  status: z.string(),
});
const summary = header.extend({
  grandTotal: money,
  currencyCode: currency,
});
const adminSummary = summary.extend({
  customerId: z.string(),
  paymentStatus: z.string().nullable(),
});
const pageHeader = z.object({
  page: z.number().int().nonnegative(),
  size: z.number().int().min(1).max(100),
  totalElements: z.string().regex(/^\d+$/),
});
const customerPage = pageHeader.extend({ items: z.array(summary) });
const adminPage = pageHeader.extend({ items: z.array(adminSummary) });
const totals = z.object({
  currencyCode: currency,
  listSubtotal: money,
  comboDiscountTotal: money,
  otherDiscountTotal: money,
  shippingFee: money,
  taxTotal: money,
  grandTotal: money,
});
const orderItem = z.object({
  sku: z.string(), productName: z.string(), quantity: z.number().int().positive(),
  listUnitPrice: money, allocatedDiscountAmount: money, lineTotal: money, comboName: z.string().nullable(),
});
const detail = header.extend({
  completedAt: instant.nullable(),
  items: z.array(orderItem),
  appliedCombos: z.array(z.object({ comboName: z.string(), discountAmount: money, currencyCode: currency })),
  totals,
  shippingAddress: z.object({
    recipientName: z.string(), phone: z.string(), addressLine: z.string(), wardName: z.string(),
    districtName: z.string(), provinceName: z.string(), postalCode: z.string().nullable(), countryCode: z.string(),
  }).nullable(),
  payment: z.object({
    method: z.string(), status: z.string(), currencyCode: currency, paidAmount: money,
    refundedAmount: money, paidAt: instant.nullable(),
  }).nullable(),
  invoice: z.object({ invoiceId, invoiceNumber: z.string() }).nullable(),
});
const customerDetail = detail.extend({
  items: z.array(orderItem.extend({ imageUrl: z.string().nullable().optional() })),
});
const adminDetail = detail.extend({
  source: z.string(),
  customerId: z.string(),
  statusHistory: z.array(z.object({
    fromStatus: z.string().nullable(), toStatus: z.string(), changedAt: instant, reason: z.string().nullable(),
  })),
});

export type AdminOrderPage = z.infer<typeof adminPage>;
export type AdminOrderDetail = z.infer<typeof adminDetail>;
export type CustomerOrderPage = z.infer<typeof customerPage>;
export type CustomerOrderDetail = z.infer<typeof customerDetail>;

export interface OrderFilters {
  page: number;
  orderNumber?: string;
  status?: string;
}

const adminPath = '/v1/admin/orders';
const customerPath = '/v1/me/orders';
export const adminOrdersApi = {
  list(filters: OrderFilters, signal: AbortSignal) {
    return wdmApi.get<AdminOrderPage>(adminPath, {
      query: { ...filters, size: 20 }, signal, expectedStatus: 200, decodeResponse: adminPage.parse,
    });
  },
  detail(orderNumber: string, signal: AbortSignal) {
    return wdmApi.get<AdminOrderDetail>(adminPath + '/detail', {
      query: { orderNumber }, signal, expectedStatus: 200, decodeResponse: adminDetail.parse,
    });
  },
};

export const customerOrdersApi = {
  list(filters: OrderFilters, signal: AbortSignal) {
    return wdmApi.get<CustomerOrderPage>(customerPath, {
      query: { ...filters, size: 20 }, signal, expectedStatus: 200, decodeResponse: customerPage.parse,
    });
  },
  detail(orderNumber: string, signal: AbortSignal) {
    return wdmApi.get<CustomerOrderDetail>(customerPath + '/detail', {
      query: { orderNumber }, signal, expectedStatus: 200, decodeResponse: customerDetail.parse,
    });
  },
};
