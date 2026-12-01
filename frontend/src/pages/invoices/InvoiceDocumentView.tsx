import React from 'react';
import { Box, Group, Paper, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import type { InvoiceDocument } from 'api/invoices';

const vietnamTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });

export function invoiceTime(iso: string | null) {
  return iso ? vietnamTime.format(new Date(iso)) : 'Chưa ghi nhận';
}

export function invoiceAmount(amount: string, currency?: string) {
  const [integer, fraction] = amount.split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return grouped + (fraction ? ',' + fraction : '') + (currency ? '\u00a0' + currency : '');
}

const methods: Record<string, string> = {
  COD: 'Thanh toán khi nhận hàng', BANK_TRANSFER: 'Chuyển khoản', E_WALLET: 'Ví điện tử', CARD: 'Thẻ',
};

export default function InvoiceDocumentView({ document }: { document: InvoiceDocument }) {
  const { seller, buyer, buyerAddressType, totals, payment, items, orderNumber } = document;
  const currency = totals?.currencyCode;
  const moneyRows = totals && [
    ['Tạm tính', totals.listSubtotal], ['Giảm giá combo', totals.comboDiscountTotal],
    ['Giảm giá khác', totals.otherDiscountTotal], ['Phí giao hàng', totals.shippingFee], ['Thuế', totals.taxTotal],
    ['Tổng thanh toán', totals.grandTotal],
  ];
  return <Stack spacing="lg">
    <Text>Mã đơn hàng <strong>{orderNumber}</strong></Text>
    <SimpleGrid cols={2} breakpoints={[{ maxWidth: 'sm', cols: 1 }]}>
      <Paper withBorder p="md" radius="md" sx={{ overflowWrap: 'anywhere' }}>
        <Title order={3} style={{ fontSize: 18 }}>Người bán</Title>
        <Text weight={600}>{seller?.name || 'Chưa có thông tin'}</Text>
        {seller?.address && <Text style={{ whiteSpace: 'pre-line' }}>{seller.address}</Text>}
      </Paper>
      <Paper withBorder p="md" radius="md" sx={{ overflowWrap: 'anywhere' }}>
        <Title order={3} style={{ fontSize: 18 }}>Người mua</Title>
        <Text weight={600}>{buyer?.name || 'Chưa có thông tin'}</Text>
        {buyer && <Text>{buyer.address}</Text>}
        {buyerAddressType && buyer && <Text size="sm" color="dimmed">
          {buyerAddressType === 'BILLING' ? 'Địa chỉ thanh toán' : 'Địa chỉ giao hàng'}
        </Text>}
      </Paper>
    </SimpleGrid>
    <Title order={3} style={{ fontSize: 18 }}>Sản phẩm</Title>
    {!!items.length && <Text size="xs" color="dimmed" sx={theme => ({
      display: 'none', [`@media (max-width: ${theme.breakpoints.sm}px)`]: { display: 'block' },
    })}>Cuộn ngang để xem đơn giá và thành tiền.</Text>}
    {items.length ? <Box role="region" aria-label="Chi tiết sản phẩm" tabIndex={0} sx={{ overflowX: 'auto', maxWidth: '100%' }}>
      <Table striped sx={{ minWidth: 650, '& .invoice-number': { textAlign: 'right', whiteSpace: 'nowrap' } }}>
        <thead><tr>
          <th scope="col">Sản phẩm</th>
          <th scope="col" className="invoice-number">Số lượng</th>
          <th scope="col" className="invoice-number">Đơn giá{currency ? ' (' + currency + ')' : ''}</th>
          <th scope="col" className="invoice-number">Giảm giá dòng</th>
          <th scope="col" className="invoice-number">Thành tiền</th>
        </tr></thead>
        <tbody>{items.map(line => <tr key={line.position}>
          <td><Text weight={600}>{line.productName}</Text><Text size="xs" color="dimmed">{line.sku}</Text>
            {line.comboName && <Text size="sm">Combo · {line.comboName}</Text>}</td>
          <td className="invoice-number">{line.quantity}</td>
          <td className="invoice-number">{invoiceAmount(line.listUnitPrice)}</td>
          <td className="invoice-number">{invoiceAmount(line.allocatedDiscountAmount)}</td>
          <td className="invoice-number">{invoiceAmount(line.lineTotal)}</td>
        </tr>)}</tbody>
      </Table>
    </Box> : <Text color="dimmed">Chưa có dòng sản phẩm.</Text>}
    <SimpleGrid cols={2} breakpoints={[{ maxWidth: 'sm', cols: 1 }]}>
      <Paper withBorder p="md" radius="md">
        <Title order={3} style={{ fontSize: 18 }}>Thanh toán</Title>
        {payment ? <Stack spacing={4} mt="xs">
          <Text>{methods[payment.method] || payment.method}</Text>
          <Text>Số tiền đã thu <strong>{invoiceAmount(payment.paidAmount, currency)}</strong></Text>
          <Text>Thời điểm thu {invoiceTime(payment.paidAt)}</Text>
        </Stack> : <Text color="dimmed">Chưa có thông tin thanh toán.</Text>}
      </Paper>
      {moneyRows && <Paper withBorder p="md" radius="md"><Stack spacing={8}>
        {moneyRows.map(([label, amount], index) => <Group position="apart" key={label}
          sx={index === moneyRows.length - 1 ? { borderTop: '1px solid currentColor', paddingTop: 10, fontWeight: 700 } : undefined}>
          <Text>{label}</Text><Text>{invoiceAmount(amount, currency)}</Text>
        </Group>)}
      </Stack></Paper>}
    </SimpleGrid>
  </Stack>;
}
