import { z } from 'zod';
import { wdmApi } from './admin/data-mining';

const id = z.string().regex(/^[1-9]\d*$/);
const orderId = z.string().min(1).max(40);
const amount = z.string().regex(/^-?\d+(\.\d+)?$/);
const instant = z.string().refine(value => Number.isFinite(Date.parse(value)));
const party = z.object({ name: z.string(), address: z.string() });
const summary = z.object({
  invoiceId: id, invoiceNumber: z.string(), orderNumber: z.string(), issuedAt: instant,
  currencyCode: z.string(), grandTotal: amount,
});
const document = z.object({
  orderNumber: z.string(), seller: z.object({ name: z.string().nullable(), address: z.string().nullable() }).nullable(),
  buyer: party.nullable(),
  buyerAddressType: z.enum(['BILLING', 'SHIPPING']).nullable(),
  totals: z.object({
    currencyCode: z.string(), listSubtotal: amount, comboDiscountTotal: amount, otherDiscountTotal: amount,
    shippingFee: amount, taxTotal: amount, grandTotal: amount,
  }).nullable(),
  payment: z.object({ method: z.string(), paidAmount: amount, paidAt: instant.nullable() }).nullable(),
  items: z.array(z.object({
    position: z.number().int(), sku: z.string(), productName: z.string(), comboName: z.string().nullable(),
    quantity: z.number().int(), listUnitPrice: amount, allocatedDiscountAmount: amount, lineTotal: amount,
  })),
});
const completeDocument = document.extend({
  seller: party, buyer: party, buyerAddressType: z.enum(['BILLING', 'SHIPPING']),
  totals: document.shape.totals.unwrap(), payment: document.shape.payment.unwrap().extend({ paidAt: instant }),
});
const detail = z.object({ invoiceId: id, invoiceNumber: z.string(), issuedAt: instant, document: completeDocument });
const preview = z.object({
  orderId, orderNumber: z.string(), eligible: z.boolean(),
  previewVersion: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  reasons: z.array(z.object({ code: z.string(), message: z.string() })),
  document: document.nullable(), existingInvoice: summary.nullable(),
}).refine(value => !value.eligible || (
  !!value.previewVersion && !value.existingInvoice && value.reasons.length === 0
    && completeDocument.safeParse(value.document).success
));
const page = z.object({
  page: z.number().int().nonnegative(), size: z.number().int().positive(),
  totalElements: z.string().regex(/^\d+$/), items: z.array(summary),
});

export type InvoiceDocument = z.infer<typeof document>;
export type InvoiceDetail = z.infer<typeof detail>;
export type InvoicePreview = z.infer<typeof preview>;
export type InvoicePage = z.infer<typeof page>;
export type InvoiceAudience = 'admin' | 'customer';
export interface InvoiceFilters {
  page: number;
  invoiceNumber?: string;
  orderNumber?: string;
  from?: string;
  to?: string;
}

const pathFor = (audience: InvoiceAudience) => audience === 'admin' ? '/v1/admin/invoices' : '/v1/me/invoices';

export const invoicesApi = {
  list(audience: InvoiceAudience, filters: InvoiceFilters, signal: AbortSignal) {
    const query = audience === 'admin' ? { ...filters, size: 20 } : { page: filters.page, size: 20 };
    return wdmApi.get<InvoicePage>(pathFor(audience), { query, signal, expectedStatus: 200, decodeResponse: page.parse });
  },
  detail(audience: InvoiceAudience, invoiceId: string, signal: AbortSignal) {
    return wdmApi.get<InvoiceDetail>(pathFor(audience) + '/' + id.parse(invoiceId),
      { signal, expectedStatus: 200, decodeResponse: detail.parse });
  },
  preview(orderNumber: string, signal: AbortSignal) {
    return wdmApi.get<InvoicePreview>('/v1/admin/orders/invoice-preview',
      { query: { orderNumber }, signal, expectedStatus: 200, decodeResponse: preview.parse });
  },
  issue(sourceId: string, previewVersion: string, signal: AbortSignal) {
    return wdmApi.post<InvoiceDetail>('/v1/admin/orders/' + encodeURIComponent(orderId.parse(sourceId)) + '/invoice', { previewVersion },
      { signal, expectedStatus: [200, 201], decodeResponse: detail.parse });
  },
};
