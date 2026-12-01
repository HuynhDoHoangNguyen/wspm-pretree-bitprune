import React from 'react';
import { Anchor, Box, Button, Group, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';
import type { CustomerOrderDetail } from 'api/orders';
import { formatDecimalAmount, formatVietnamTime } from 'utils/commerce-format';
import { OrderTable } from './OrderControls';
import { orderStatusLabels, paymentStatusLabels } from './order-query';

const paymentMethods = new Map([
  ['COD', 'Thanh toán khi nhận hàng (COD)'], ['BANK_TRANSFER', 'Chuyển khoản'],
  ['E_WALLET', 'Ví điện tử'], ['CARD', 'Thẻ'],
]);

export function OrderSection({ title, children }: React.PropsWithChildren<{ title: string }>) {
  return <Paper withBorder radius="md" p="md" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
    <Stack spacing="sm"><Title order={2} sx={{ fontSize: '1.125rem' }}>{title}</Title>{children}</Stack>
  </Paper>;
}

function Fields({ rows }: { rows: ReadonlyArray<readonly [string, React.ReactNode]> }) {
  return <Box component="dl" sx={{ margin: 0 }}>
    {rows.map(([label, value]) => <Group key={label} position="apart" spacing="xs" align="baseline" mb={6}>
      <Text component="dt" size="sm" color="dimmed">{label}</Text>
      <Text component="dd" size="sm" sx={{ margin: 0, minWidth: 0 }}>{value}</Text>
    </Group>)}
  </Box>;
}

export default function OrderDetailView({ order, invoicePath, overviewExtra = [], customer, children }: React.PropsWithChildren<{
  order: CustomerOrderDetail;
  invoicePath: string;
  overviewExtra?: ReadonlyArray<readonly [string, string]>;
  customer?: { products: React.ReactNode; status: React.ReactNode; inDialog: boolean };
}>) {
  const { totals, shippingAddress, payment, invoice } = order;
  const money = (amount: string) => formatDecimalAmount(amount, totals.currencyCode);
  return <Stack spacing="lg">
    {!customer?.inDialog && <Title order={1} sx={{ overflowWrap: 'anywhere' }}>Đơn hàng {order.orderNumber}</Title>}
    <OrderSection title="Tổng quan">
      <Fields rows={[
        ['Trạng thái đơn', customer?.status ?? orderStatusLabels.get(order.status) ?? order.status],
        ['Ngày đặt (giờ Việt Nam)', formatVietnamTime(order.orderedAt)],
        ...(order.completedAt ? [['Hoàn tất (giờ Việt Nam)', formatVietnamTime(order.completedAt)] as const] : []),
        ...overviewExtra,
      ]}/>
    </OrderSection>
    <OrderSection title="Sản phẩm">
      {customer ? customer.products : order.items.length ? <OrderTable label="Dòng sản phẩm">
        <thead><tr>
          <th scope="col">SKU</th><th scope="col">Sản phẩm</th><th scope="col">Số lượng</th>
          <th scope="col">Đơn giá</th><th scope="col">Giảm phân bổ</th><th scope="col">Thành tiền</th>
        </tr></thead>
        <tbody>{order.items.map((item, index) => <tr key={index}>
          <td>{item.sku || 'Chưa có dữ liệu'}</td>
          <td>{item.productName || 'Chưa có dữ liệu'}
            {item.comboName && <Text size="xs" color="dimmed">{item.comboName}</Text>}</td>
          <td>{item.quantity}</td><td>{money(item.listUnitPrice)}</td>
          <td>{money(item.allocatedDiscountAmount)}</td><td>{money(item.lineTotal)}</td>
        </tr>)}</tbody>
      </OrderTable> : <Text>Chưa có dòng sản phẩm.</Text>}
    </OrderSection>
    {order.appliedCombos.length > 0 && <OrderSection title="Combo đã áp dụng">
      <Stack spacing="xs">{order.appliedCombos.map((combo, index) => <Group position="apart" key={index}>
        <Text size="sm">{combo.comboName}</Text>
        <Text size="sm">Giảm {formatDecimalAmount(combo.discountAmount, combo.currencyCode)}</Text>
      </Group>)}</Stack>
    </OrderSection>}
    <SimpleGrid cols={2} breakpoints={[{ maxWidth: 'sm', cols: 1 }]}>
      <OrderSection title="Tổng tiền">
        <Fields rows={[
          ['Tiền hàng', money(totals.listSubtotal)],
          ['Giảm combo', money(totals.comboDiscountTotal)],
          ['Giảm khác', money(totals.otherDiscountTotal)],
          ['Phí giao hàng', money(totals.shippingFee)],
          ['Thuế', money(totals.taxTotal)],
        ]}/>
        <Group position="apart" sx={customer ? theme => ({
          padding: theme.spacing.sm, borderRadius: theme.radius.md,
          backgroundColor: theme.colorScheme === 'dark' ? theme.colors.dark[6] : theme.colors[theme.primaryColor][0],
        }) : undefined}>
          <Text weight={700}>Tổng phải trả</Text>
          <Text weight={700} size={customer ? 'lg' : undefined}>{money(totals.grandTotal)}</Text>
        </Group>
      </OrderSection>
      <OrderSection title="Thanh toán">
        {payment ? <Fields rows={[
          ['Trạng thái', paymentStatusLabels.get(payment.status) ?? payment.status],
          ['Phương thức', paymentMethods.get(payment.method) ?? payment.method],
          ['Đã thu', formatDecimalAmount(payment.paidAmount, payment.currencyCode)],
          ['Đã hoàn', formatDecimalAmount(payment.refundedAmount, payment.currencyCode)],
          ['Thời điểm thu (giờ Việt Nam)', formatVietnamTime(payment.paidAt)],
        ]}/> : <Text>Chưa có thông tin thanh toán.</Text>}
      </OrderSection>
      <OrderSection title="Giao hàng">
        {shippingAddress ? <Fields rows={[
          ['Người nhận', shippingAddress.recipientName],
          ['Số điện thoại', shippingAddress.phone],
          ['Địa chỉ', [shippingAddress.addressLine, shippingAddress.wardName, shippingAddress.districtName,
            shippingAddress.provinceName, shippingAddress.postalCode, shippingAddress.countryCode].filter(Boolean).join(', ')],
        ]}/> : <Text>Chưa có thông tin giao hàng.</Text>}
      </OrderSection>
      <OrderSection title="Hóa đơn">
        {invoice ? <>
          <Text>{invoice.invoiceNumber}</Text>
          {customer
            ? <Button component={Link} to={invoicePath + '/' + invoice.invoiceId} variant="light" sx={{ alignSelf: 'flex-start' }}>
              Xem hóa đơn
            </Button>
            : <Anchor component={Link} to={invoicePath + '/' + invoice.invoiceId} sx={{ alignSelf: 'flex-start' }}>
              Xem hóa đơn
            </Anchor>}
        </> : <Text>Chưa có hóa đơn.</Text>}
      </OrderSection>
    </SimpleGrid>
    {children}
  </Stack>;
}
