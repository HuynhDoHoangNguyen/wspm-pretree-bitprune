import React from 'react';
import { Box, Stack, Text } from '@mantine/core';
import type { AdminOrderDetail } from 'api/orders';
import { adminInvoicePath } from 'pages/invoices/invoiceLocation';
import OrderDetailView, { OrderSection } from 'pages/orders/OrderDetailView';
import { orderStatusLabels } from 'pages/orders/order-query';
import { formatVietnamTime } from 'utils/commerce-format';

export default function AdminOrderDetailView({ order }: { order: AdminOrderDetail }) {
  return <OrderDetailView order={order} invoicePath={adminInvoicePath} overviewExtra={[
    ['Mã khách', order.customerId], ['Nguồn đơn', order.source],
  ]}>
    {order.statusHistory.length > 0 && <OrderSection title="Lịch sử trạng thái">
      <Stack spacing="sm">{order.statusHistory.map((change, index) => <Box key={index}>
        <Text size="sm" weight={600}>
          {change.fromStatus && (orderStatusLabels.get(change.fromStatus) ?? change.fromStatus) + ' → '}
          {orderStatusLabels.get(change.toStatus) ?? change.toStatus}
        </Text>
        <Text size="xs" color="dimmed">{formatVietnamTime(change.changedAt)}</Text>
        {change.reason && <Text size="sm">{change.reason}</Text>}
      </Box>)}</Stack>
    </OrderSection>}
  </OrderDetailView>;
}
